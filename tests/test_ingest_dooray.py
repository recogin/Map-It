"""
tests/test_ingest_dooray.py
Map-It — scripts/ingest_dooray.py 단위 테스트

IMAP 접속 없이 본문 정리(clean_subject/clean_body/parse_message)와
추출·저장(ingest_mail_candidates)만 검증한다.
"""

from email.message import EmailMessage

import pytest

import core.telemetry
import scripts.ingest_dooray
from scripts.ingest_dooray import (
    clean_body,
    clean_subject,
    ingest_mail_candidates,
    parse_message,
    process_mailbox,
)


@pytest.fixture(autouse=True)
def _isolated_pipeline_log(monkeypatch, tmp_path):
    # record_extraction()의 기본 경로는 실제 logs/pipeline.jsonl — 테스트가 그걸
    # 오염시키지 않도록 매 테스트마다 임시 경로로 리다이렉트한다
    # (tests/test_telemetry.py처럼 명시적 path= 전달 대신, ingest_mail_candidates()가
    # record_extraction()을 내부에서 호출해 path를 노출하지 않으므로 모듈 상수를 바꾼다).
    monkeypatch.setattr(core.telemetry, "PIPELINE_LOG", tmp_path / "pipeline.jsonl")
    # .env의 MAPIT_WORKER_URL로 실제 D1을 조회하지 않게 막음(2026-11-11, core.dedup으로 이동 —
    # scripts.ingest_dooray가 import한 이름을 패치해야 함, core.dedup 쪽을 패치하면 이미
    # 바인딩된 참조엔 반영 안 됨).
    monkeypatch.setattr(scripts.ingest_dooray, "load_existing_markers", lambda: [])


_WORKSHOP_BODY = "□ 기간 : 2026.10.07 16:00:00\n□ 장소 : E11 1층 로비\n"


def test_followup_mail_for_same_event_is_skipped_as_duplicate():
    """같은 날 같은 행사 후속 메일(Q&A 사전 접수 안내)은 새 마커 안 만듦 (2026-10-02)."""
    existing = [{"title": "[바이오및뇌공학과 동문초청워크숍 안내]: 10월 7일(수)", "date_start": "2026-10-07"}]
    candidates = [{"subject": "10/7 동문초청워크숍 Q&A 질문 사전 접수 안내", "body": _WORKSHOP_BODY}]
    summary = ingest_mail_candidates(candidates, existing)
    assert summary["saved"] == 0
    assert summary["duplicates"] == [(candidates[0]["subject"], existing[0]["title"])]


def test_different_event_same_day_is_not_duplicate():
    existing = [{"title": "PIM반도체설계연구센터 특별기획 세미나", "date_start": "2026-10-07"}]
    candidates = [{"subject": "동문초청워크숍 안내", "body": _WORKSHOP_BODY}]
    assert ingest_mail_candidates(candidates, existing)["saved"] == 1


def test_duplicate_within_same_run_is_skipped():
    candidates = [
        {"subject": "동문초청워크숍 안내", "body": _WORKSHOP_BODY},
        {"subject": "동문초청워크숍 Q&A 질문 접수 안내", "body": _WORKSHOP_BODY},
    ]
    summary = ingest_mail_candidates(candidates)
    assert summary["saved"] == 1 and len(summary["duplicates"]) == 1


def test_clean_subject_strips_repeated_prefixes():
    assert clean_subject("Fwd: 회신: [Dooray] 세미나 안내") == "세미나 안내"


def test_clean_subject_leaves_plain_subject_untouched():
    assert clean_subject("세미나 안내") == "세미나 안내"


def test_clean_body_removes_quote_lines_and_collapses_blank_lines():
    body = "안녕하세요.\n\n\n\n> 이전 메일 내용\n본문입니다."
    assert clean_body(body) == "안녕하세요.\n\n본문입니다."


def test_clean_body_removes_forwarded_message_header():
    body = "---------- Forwarded message ----------\nFrom: a@b.com\n\n실제 본문."
    assert "Forwarded message" not in clean_body(body)
    assert "실제 본문." in clean_body(body)


def test_clean_body_removes_dooray_original_message_header_with_embedded_date():
    # Dooray 웹메일 "전달"은 From/Sent/To/Subject가 줄바꿈 없이 한 줄로 뭉쳐서
    # 나온다 — 그 안의 Sent: 날짜가 실제 행사 날짜로 오인되던 버그(2026-09-30).
    body = (
        "-----Original Message-----From: a@kaist.ac.kr"
        "Sent: 2026-09-28 (월) 17:34:35Subject: 심포지엄 안내\n\n"
        "○ Date: 2026. 10. 29 (Thu) - 10. 30 (Fri)\n실제 본문."
    )
    cleaned = clean_body(body)
    assert "Sent:" not in cleaned
    assert "2026-09-28" not in cleaned
    assert "2026. 10. 29" in cleaned


def test_parse_message_extracts_plain_text_body():
    msg = EmailMessage()
    msg["Subject"] = "Fwd: 세미나 안내"
    msg.set_content("본문 내용입니다.")

    result = parse_message(msg.as_bytes())
    assert result["subject"] == "세미나 안내"
    assert result["body"] == "본문 내용입니다."


def test_parse_message_unescapes_html_entities_left_in_plain_text():
    # HTML에서 기계적으로 만든 text/plain 파트가 "&nbsp;"를 실제 공백으로 안
    # 바꾸고 그대로 남겨서 "2026년&nbsp;10월&nbsp;16일"처럼 날짜 정규식이 숫자
    # 사이 공백을 못 찾던 버그(2026-09-30, PIM반도체설계연구센터 세미나 메일).
    msg = EmailMessage()
    msg["Subject"] = "세미나 안내"
    msg.set_content("2026년&nbsp;10월&nbsp;16일(금) 14:00 ~ 16:00")

    result = parse_message(msg.as_bytes())
    assert "&nbsp;" not in result["body"]
    assert "2026년" in result["body"] and "10월" in result["body"]


def test_parse_message_falls_back_to_html_when_no_plain_text():
    msg = EmailMessage()
    msg["Subject"] = "행사 안내"
    msg.set_content("<html><body><p>HTML 본문</p></body></html>", subtype="html")

    result = parse_message(msg.as_bytes())
    assert "HTML 본문" in result["body"]


def test_parse_message_picks_largest_image_as_poster():
    """2026-10-16, 사용자 요청 — 서명 로고 같은 작은 이미지가 포스터랑 같이
    첨부되는 실제 사례가 있어서(Merck Chemistry Innovation Day 메일), 크기로
    가려냄."""
    msg = EmailMessage()
    msg["Subject"] = "포스터 있는 공지"
    msg.set_content("본문")
    msg.add_attachment(b"x" * 100, maintype="image", subtype="png", filename="signature.png")
    msg.add_attachment(b"y" * 50_000, maintype="image", subtype="jpeg", filename="poster.jpg")

    result = parse_message(msg.as_bytes())
    assert result["poster"] is not None
    data, content_type = result["poster"]
    assert len(data) == 50_000
    assert content_type == "image/jpeg"


def test_parse_message_poster_is_none_when_images_too_small():
    """추적 픽셀·작은 아이콘만 있으면 포스터로 안 봄(5KB 미만 제외)."""
    msg = EmailMessage()
    msg["Subject"] = "포스터 없는 공지"
    msg.set_content("본문")
    msg.add_attachment(b"x" * 100, maintype="image", subtype="png", filename="tracker.png")

    result = parse_message(msg.as_bytes())
    assert result["poster"] is None


def test_parse_message_keeps_all_qualifying_images_not_just_largest():
    """2026-11-11, 사용자 제보 — #740 건강달리기 대회 메일이 코스 지도(큰 이미지)
    와 일시·장소 정보 카드(작은 이미지) 둘 다 첨부했는데, 대표 포스터 한 장만
    보던 기존 로직이 정보 카드 쪽을 통째로 버렸음. "images"는 작은 서명 로고만
    빼고 둘 다 담아야 함."""
    msg = EmailMessage()
    msg["Subject"] = "건강달리기 대회"
    msg.set_content("본문")
    msg.add_attachment(b"x" * 100, maintype="image", subtype="png", filename="signature.png")
    msg.add_attachment(b"y" * 10_000, maintype="image", subtype="jpeg", filename="info_card.jpg")
    msg.add_attachment(b"z" * 50_000, maintype="image", subtype="jpeg", filename="course_map.jpg")

    result = parse_message(msg.as_bytes())
    sizes = sorted(len(data) for data, _ in result["images"])
    assert sizes == [10_000, 50_000]
    assert len(result["poster"][0]) == 50_000  # 대표 포스터는 여전히 제일 큰 것


def test_ingest_mail_candidates_ocrs_every_image_not_just_poster(monkeypatch):
    """본문엔 날짜만 있고, 시간은 두 번째(대표 아닌) 이미지의 OCR 텍스트에만
    있는 경우 — 그 이미지도 OCR 안 하면 time_start를 못 찾는다."""
    def fake_ocr(payload):
        return {b"map-image": "", b"info-card": "일시: 2026.11.20 15:00"}.get(payload, "")

    monkeypatch.setattr(scripts.ingest_dooray, "ocr_image_bytes", fake_ocr)

    candidates = [{
        "subject": "건강달리기 대회",
        "body": "□ 기간 : 2026.11.20\n□ 장소 : E11 1층 로비\n",
        "poster": (b"map-image", "image/jpeg"),
        "images": [(b"map-image", "image/jpeg"), (b"info-card", "image/jpeg")],
    }]
    saved_events = []
    monkeypatch.setattr(scripts.ingest_dooray, "save_event", lambda e: saved_events.append(e) or 1)
    monkeypatch.setattr(scripts.ingest_dooray, "upload_poster_image", lambda *a: "https://posters.example.com/x.jpg")

    summary = ingest_mail_candidates(candidates)

    assert summary["saved"] == 1
    assert saved_events[0].time_start == "15:00"


def test_ingest_mail_candidates_saves_extractable_mail():
    candidates = [
        {
            "subject": "KAIST 캠퍼스 세미나",
            "body": "□ 기간 : 2026.09.10 14:00:00 ~ 2026.09.10 16:00:00\n□ 장소 : E11 1층 로비\n",
        }
    ]
    summary = ingest_mail_candidates(candidates)
    assert summary == {"total": 1, "saved": 1, "failed": [], "duplicates": []}


def test_ingest_mail_candidates_uploads_poster_and_sets_image_url(monkeypatch):
    """2026-10-16, 사용자 요청 — poster가 있으면 R2에 올리고 그 URL을
    Event.image_url로 넘긴다. 실제 R2 호출은 안 하고 업로드 함수만 가짜로."""
    uploaded = {}

    def fake_upload(data, content_type, subject):
        uploaded["args"] = (data, content_type, subject)
        return "https://posters.example.com/abc123.jpg"

    monkeypatch.setattr(scripts.ingest_dooray, "upload_poster_image", fake_upload)

    saved_events = []
    monkeypatch.setattr(scripts.ingest_dooray, "save_event", lambda e: (saved_events.append(e), 1)[1])

    candidates = [
        {
            "subject": "포스터 있는 세미나",
            "body": "□ 기간 : 2026.09.10 14:00:00 ~ 2026.09.10 16:00:00\n□ 장소 : E11 1층 로비\n",
            "poster": (b"fake-image-bytes", "image/jpeg"),
        }
    ]
    summary = ingest_mail_candidates(candidates)

    assert summary["saved"] == 1
    assert uploaded["args"] == (b"fake-image-bytes", "image/jpeg", "포스터 있는 세미나")
    assert saved_events[0].image_url == "https://posters.example.com/abc123.jpg"


def test_ingest_mail_candidates_continues_when_poster_upload_fails(monkeypatch):
    """R2 업로드가 실패해도(자격증명 미설정 등) 그 메일만 image_url 없이
    저장되고, 배치 전체는 안 죽어야 함."""
    def failing_upload(data, content_type, subject):
        raise RuntimeError("R2 자격증명 없음")

    monkeypatch.setattr(scripts.ingest_dooray, "upload_poster_image", failing_upload)

    candidates = [
        {
            "subject": "포스터 있는 세미나",
            "body": "□ 기간 : 2026.09.10 14:00:00 ~ 2026.09.10 16:00:00\n□ 장소 : E11 1층 로비\n",
            "poster": (b"fake-image-bytes", "image/jpeg"),
        }
    ]
    summary = ingest_mail_candidates(candidates)
    assert summary["saved"] == 1  # 포스터 업로드 실패해도 마커 자체는 저장됨


def test_ingest_mail_candidates_reports_failure_when_not_map_worthy():
    candidates = [{"subject": "안내", "body": "날짜 정보가 전혀 없는 본문입니다."}]
    summary = ingest_mail_candidates(candidates)
    assert summary["saved"] == 0
    assert summary["failed"] == [("안내", "행사 공지로 안 보임(행정 공지/뉴스레터 필터)")]


def test_ingest_mail_candidates_reports_failure_when_no_date_found():
    """is_map_worthy()는 통과하지만(건물명 있음) 날짜가 없어서 extract_events()가
    빈 리스트를 반환하는 경우 — 위 테스트와 다른 경로(§4-9-1, 2026-10-02)."""
    candidates = [{"subject": "안내", "body": "E3 세미나실에서 진행합니다. 날짜는 추후 공지합니다."}]
    summary = ingest_mail_candidates(candidates)
    assert summary["saved"] == 0
    assert summary["failed"] == [("안내", "날짜 또는 장소 정보를 추출 못 함")]


def test_ingest_mail_candidates_skips_admin_notice_with_contact_building():
    """날짜가 있어도 문의처에만 건물이 있는 행정 공지는 마커로 안 만듦 (2026-09-02 복학 안내 오탐)."""
    candidates = [{"subject": "복학 안내", "body": "복학 기간: 2026.09.10\n문의: 학사팀(E3)"}]
    summary = ingest_mail_candidates(candidates)
    assert summary == {
        "total": 1,
        "saved": 0,
        "failed": [("복학 안내", "행사 공지로 안 보임(행정 공지/뉴스레터 필터)")],
        "duplicates": [],
    }

class _FakeImap:
    """search/fetch/store가 전부 같은(진짜) UID를 쓰는지 검증하는 가짜 IMAP.

    2026-09-30에 search()/fetch()(시퀀스 번호)와 uid STORE(UID)를 섞어 써서
    라벨이 한 건도 안 붙던 버그가 있었다 — 실제 Gmail 서버 없이 그 회귀를
    잡기 위한 최소 스텁.
    """

    def __init__(self, messages: dict[bytes, bytes]):
        self._messages = messages  # {uid: raw_bytes}
        self.stored: list[tuple[bytes, str]] = []

    def list(self):
        return "OK", [rb'(\All \HasNoChildren) "/" "[Gmail]/All Mail"']

    def select(self, folder):
        return "OK", [b"1"]

    def uid(self, command, *args):
        command = command.lower()
        if command == "search":
            return "OK", [b" ".join(self._messages.keys())]
        if command == "fetch":
            (target_uid, _spec) = args
            if target_uid not in self._messages:
                raise AssertionError(f"fetch()에 search()가 준 적 없는 UID: {target_uid!r}")
            return "OK", [(b"1 (RFC822 {n})", self._messages[target_uid])]
        if command == "store":
            target_uid, _flag_cmd, label = args
            if target_uid not in self._messages:
                raise AssertionError(f"STORE에 search()가 준 적 없는 UID: {target_uid!r}")
            self.stored.append((target_uid, label))
            return "OK", [b"1"]
        raise ValueError(f"unexpected uid command: {command}")


def _raw_mail(subject: str, body: str) -> bytes:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg.set_content(body)
    return msg.as_bytes()


def test_process_mailbox_labels_the_same_uid_it_fetched():
    imap = _FakeImap({
        b"101": _raw_mail(
            "KAIST 캠퍼스 세미나",
            "□ 기간 : 2026.09.10 14:00:00 ~ 2026.09.10 16:00:00\n□ 장소 : E11 1층 로비\n",
        ),
        b"202": _raw_mail("안내", "날짜 정보가 전혀 없는 본문입니다."),
    })

    summary = process_mailbox(imap)

    assert summary == {
        "total": 2,
        "saved": 1,
        "failed": [("안내", "행사 공지로 안 보임(행정 공지/뉴스레터 필터)")],
        "duplicates": [],
    }
    labeled = dict(imap.stored)
    assert labeled[b"101"] == "(mapit-done)"
    assert labeled[b"202"] == "(mapit-failed)"
