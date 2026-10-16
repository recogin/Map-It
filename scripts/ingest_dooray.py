"""
scripts/ingest_dooray.py
Map-It — Dooray 메일 → Gmail 프리페치 (이슈 #14)

Dooray 계정 단위 "메일전달"(설정 > 메일 > 메일전달, 조건 없이 전체 전달)로
Map-It 전용 Gmail 계정에 모든 Dooray 메일이 쌓인다. Gmail 필터가 행사성
메일만 걸러 라벨 `dooray`를 붙이고 받은편지함을 건너뛰게 해두면(설계는
docs/IMPLEMENTATION.md §4-9-1), 이 스크립트는 그 라벨이 붙고 아직 처리 안 된
메일만 가져와 기존 core.extractor.extract_events() 파이프라인에 태운다.

ingest_public_boards.py와 같은 패턴 — 본문 정리·추출·저장(ingest_mail_candidates)을
IMAP 접속에서 분리해서 IMAP 없이 단위 테스트할 수 있게 한다.

환경변수 (.env):
  GMAIL_USER          Map-It 전용 Gmail 주소
  GMAIL_APP_PASSWORD  Gmail 앱 비밀번호 (2단계 인증 켠 뒤 발급)

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.ingest_dooray
"""

import email
import html
import imaplib
import os
import re
from email.header import decode_header
from email.message import Message

import requests
from bs4 import BeautifulSoup
from dotenv import load_dotenv

from core.extractor import extract_events
from core.notify import notify_slack
from core.r2_upload import upload_poster_image
from core.regex_utils import is_map_worthy
from core.telemetry import record_extraction
from core.ttl_manager import get_active_markers, save_event

load_dotenv()

IMAP_HOST = "imap.gmail.com"
IMAP_PORT = 993
# X-GM-RAW는 Gmail 확장 검색 문법 — 라벨 mapit이 붙었고 아직 mapit-done도
# mapit-failed도 안 붙은 메일만 찾는다. 상태를 따로 저장하지 않고 라벨 자체를
# 처리 여부 마커로 쓴다(ingest_public_boards.py의 DB 기반 중복 방지와 다른
# 지점). mapit-failed만 빼먹으면 추출 실패한 메일을 매번 재시도하게 된다
# (2026-09-30, 실행 후 라벨 카운트 확인하다 발견·수정).
SEARCH_QUERY = 'X-GM-RAW "label:mapit -label:mapit-done -label:mapit-failed -label:mapit-dup"'
# Gmail 필터의 "받은편지함 건너뛰기"가 매칭 메일을 INBOX 밖(전체보관함)으로
# 옮기므로 INBOX가 아니라 전체보관함을 선택해야 한다. 폴더명이 한국어 등
# 로케일별로 Modified UTF-7로 인코딩돼 있어(예: "전체보관함") 고정 문자열로
# 못 쓰고, IMAP 표준 \\All 특수 플래그로 찾는다(RFC 6154, 로케일 무관).

_SUBJECT_PREFIX_RE = re.compile(r"^(fwd?:|회신:|답장:|\[dooray\])\s*", re.IGNORECASE)
_QUOTE_LINE_RE = re.compile(r"^>.*$", re.MULTILINE)
# Gmail 자체 수동 전달은 "Forwarded message", Dooray 웹메일 "전달" 버튼은
# "Original Message" 스타일(From/Sent/To/Subject 헤더가 줄바꿈 없이 한 줄로
# 뭉쳐 나옴, HTML→텍스트 변환 과정에서 그렇게 됨)을 씀 — 2026-09-30, 이 헤더의
# Sent: 날짜가 실제 행사 날짜로 잘못 추출되는 버그를 보고 추가.
_FORWARD_HEADER_RE = re.compile(
    r"-{2,}\s*(forwarded message|original message|전달된 메시지|원본 메시지|원본 메일)\s*-{2,}.*?(?=\n\n|\Z)",
    re.IGNORECASE | re.DOTALL,
)


def _decode_header_value(value: str) -> str:
    parts = decode_header(value or "")
    return "".join(
        part.decode(enc or "utf-8", errors="replace") if isinstance(part, bytes) else part
        for part, enc in parts
    )


def _extract_body(msg: Message) -> str:
    """text/plain을 우선 쓰고, 없으면 text/html을 텍스트로 변환한다."""
    plain, html_body = None, None
    parts = msg.walk() if msg.is_multipart() else [msg]

    for part in parts:
        if part.is_multipart() or part.get_content_disposition() == "attachment":
            continue
        charset = part.get_content_charset() or "utf-8"
        payload = part.get_payload(decode=True)
        if payload is None:
            continue
        text = payload.decode(charset, errors="replace")
        if part.get_content_type() == "text/plain" and plain is None:
            plain = text
        elif part.get_content_type() == "text/html" and html_body is None:
            html_body = text

    # text/plain 파트를 HTML에서 기계적으로 만든 메일은 "&nbsp;"같은 엔티티를
    # 디코딩 안 하고 그대로 남겨두는 경우가 있다 — 그러면 "2026년&nbsp;10월"
    # 처럼 숫자 사이에 실제 공백이 아니라 6글자 리터럴이 끼어서 날짜 정규식이
    # 못 잡는다(2026-09-30, PIM반도체설계연구센터 세미나 메일에서 발견 — 시각/
    # 건물코드는 콜론·괄호로 안 끊겨서 정상 추출됐는데 날짜만 실패했음). html
    # 파트는 BeautifulSoup이 이미 엔티티를 풀어주지만, 순수 텍스트에 unescape를
    # 걸어도 원래 엔티티가 없으면 그대로라 안전하다.
    if plain:
        return html.unescape(plain)
    if html_body:
        return BeautifulSoup(html_body, "html.parser").get_text("\n")
    return ""


def clean_body(body: str) -> str:
    """포워딩 헤더·인용 답장을 걷어내고 빈 줄을 정리한다."""
    body = _FORWARD_HEADER_RE.sub("", body)
    body = _QUOTE_LINE_RE.sub("", body)

    cleaned_lines = []
    prev_blank = False
    for line in body.splitlines():
        line = line.rstrip()
        if line == "":
            if prev_blank:
                continue
            prev_blank = True
        else:
            prev_blank = False
        cleaned_lines.append(line)
    return "\n".join(cleaned_lines).strip()


def clean_subject(subject: str) -> str:
    """Fwd:/회신: 같은 제목 접두어를 반복 제거한다."""
    prev = None
    while prev != subject:
        prev = subject
        subject = _SUBJECT_PREFIX_RE.sub("", subject).strip()
    return subject


_MIN_POSTER_BYTES = 5_000  # 서명 로고·추적 픽셀 같은 작은 이미지 제외(2026-10-16)


def _extract_poster_attachment(msg: Message) -> tuple[bytes, str] | None:
    """
    메일에 실린 이미지 중 가장 큰 것을 포스터로 간주한다 — 서명 로고 같은 작은
    이미지가 같이 첨부되는 경우가 많아서, 크기로 가려낸다(2026-10-16, 사용자
    요청). 인라인/일반 첨부 둘 다 봄(Gmail이 같은 이미지를 양쪽에 중복으로
    넣는 경우가 있어서 한쪽만 보면 놓칠 수 있음 — 실제 메일로 확인됨).
    """
    best = None
    for part in msg.walk():
        if part.is_multipart() or not part.get_content_type().startswith("image/"):
            continue
        payload = part.get_payload(decode=True)
        if not payload or len(payload) < _MIN_POSTER_BYTES:
            continue
        if best is None or len(payload) > len(best[0]):
            best = (payload, part.get_content_type())
    return best


def parse_message(raw: bytes) -> dict:
    """RFC822 원본 바이트를 {"subject", "body", "poster"}로 파싱한다.
    "poster"는 (bytes, content_type) 또는 None. IMAP 없이 테스트 가능."""
    msg = email.message_from_bytes(raw)
    subject = clean_subject(_decode_header_value(msg.get("Subject", "")))
    body = clean_body(_extract_body(msg))
    return {"subject": subject, "body": body, "poster": _extract_poster_attachment(msg)}


# 같은 행사의 후속 메일("동문초청워크숍 Q&A 질문 사전 접수 안내")이 별도 마커로
# 생기던 문제(2026-10-02). 날짜가 같고 제목이 특징적인 단어를 공유하면 중복.
# 안내/세미나 같은 흔한 단어만 겹치는 건 다른 행사일 수 있어서 제외.
_TITLE_TOKEN_RE = re.compile(r"[가-힣A-Za-z]{4,}")
_GENERIC_TOKENS = {
    "KAIST", "SEMINAR", "WORKSHOP", "LECTURE", "SPECIAL", "SYMPOSIUM",
    "카이스트", "심포지엄", "오리엔테이션", "컨퍼런스", "콜로키움",
}


def _title_tokens(title: str | None) -> set[str]:
    return {t.upper() for t in _TITLE_TOKEN_RE.findall(title or "")} - _GENERIC_TOKENS


def find_duplicate(event, existing: list[dict]) -> dict | None:
    """event와 date_start가 같고 제목 토큰(4글자+)이 겹치는 기존 마커. 없으면 None.
    ponytail: 같은 날 같은 시리즈의 다른 회차("[양자대학원 세미나] A"/"B")도 걸림 —
    그래서 건너뛸 때 mapit-dup 라벨 + Slack으로 사람이 확인하게 함."""
    tokens = _title_tokens(event.title)
    for m in existing:
        if m.get("date_start") == event.date_start and tokens & _title_tokens(m.get("title")):
            return m
    return None


def _load_existing_markers() -> list[dict]:
    """로컬 DB + 배포 D1(GET /markers). CI 러너는 markers.db가 매번 새로 생겨서
    D1을 같이 봐야 실제 중복을 잡는다. D1 조회 실패는 수집을 막지 않음."""
    existing = [e.model_dump() for e in get_active_markers()]
    worker_url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    if worker_url:
        try:
            resp = requests.get(f"{worker_url}/markers", timeout=10)
            resp.raise_for_status()
            existing += resp.json()
        except Exception as e:
            print(f"[ingest_dooray] D1 마커 조회 실패, 로컬 DB만 비교: {e}")
    return existing


def ingest_mail_candidates(candidates: list[dict], existing: list[dict] | None = None) -> dict:
    """
    parse_message()가 만든 결과 리스트를 받아 추출 → 저장까지 실행하고,
    {"total": N, "saved": N, "failed": [subject, ...]} 요약을 반환한다.

    IMAP 없이 이 함수만 따로 단위 테스트할 수 있게 main()에서 분리함
    (ingest_public_boards.ingest_board_candidates()와 같은 패턴).
    """
    saved_ids = []
    failed = []  # [(메일 제목, 사유)]
    duplicates = []  # [(메일 제목, 기존 마커 제목)]
    existing = list(existing or [])

    for item in candidates:
        subject = item.get("subject") or "제목 미상"
        text = f"{subject}\n{item.get('body', '')}"
        # 공개 게시판 크롤러와 같은 1차 필터 — Gmail 필터를 통과한 뉴스레터·행정 공지 거름.
        if not is_map_worthy(text):
            failed.append((subject, "행사 공지로 안 보임(행정 공지/뉴스레터 필터)"))
            record_extraction("ingest_dooray", text, [], error="not map-worthy")
            continue

        image_url = None
        if item.get("poster"):
            try:
                data, content_type = item["poster"]
                image_url = upload_poster_image(data, content_type, subject)
            except Exception as e:  # noqa: BLE001 — 포스터 업로드 실패로 전체를 죽이지 않는다
                print(f"[ingest_dooray] 포스터 업로드 실패({subject}): {e}")

        events = extract_events(text, image_url=image_url)

        if not events:
            # 날짜/장소 둘 다, 또는 둘 중 하나가 아예 없어서 extract_events_regex()가
            # 빈 리스트를 반환한 경우 — 둘 다 같은 반환값이라 여기서 더 세분화는 안
            # 함(2026-10-02, 장소-필수 가드 추가 당시 결정, docs/PROJECT_LOG.md §10).
            failed.append((subject, "날짜 또는 장소 정보를 추출 못 함"))
            record_extraction("ingest_dooray", text, [], error="no events extracted")
            continue

        dup = next((d for e in events if (d := find_duplicate(e, existing))), None)
        if dup:
            duplicates.append((subject, dup.get("title")))
            record_extraction("ingest_dooray", text, events, error=f"duplicate of: {dup.get('title')}")
            continue

        item_ids = []
        for event in events:
            event.id = save_event(event)
            item_ids.append(event.id)
            existing.append(event.model_dump())
        saved_ids.extend(item_ids)
        record_extraction("ingest_dooray", text, events, saved_ids=item_ids)

    return {"total": len(candidates), "saved": len(saved_ids), "failed": failed, "duplicates": duplicates}


def _select_all_mail(imap: imaplib.IMAP4_SSL) -> None:
    """RFC 6154 \\All 플래그로 전체보관함을 찾아 선택한다(로케일 무관)."""
    _, folders = imap.list()
    for entry in folders:
        if rb"\All" in entry:
            folder = entry.split(b' "/" ')[-1].strip()
            imap.select(folder)
            return
    raise RuntimeError("전체보관함(All Mail) 폴더를 못 찾았습니다.")


def process_mailbox(imap: imaplib.IMAP4_SSL) -> dict:
    """
    이미 로그인된 imap 연결로 라벨 mapit 메일을 찾아 처리하고 완료 라벨을 붙인다.
    ingest_mail_candidates()의 반환값을 그대로 돌려준다.

    imap 접속(login/select)을 main()에서 분리해서, 가짜 imap 객체로도 테스트할
    수 있게 함 — search()/fetch()는 시퀀스 번호를 쓰지만 라벨을 붙이는 STORE는
    UID 커맨드라, 뒤에서 그 시퀀스 번호를 UID인 것처럼 넘기면 라벨이 아무 데도
    안 붙는 버그가 있었다(2026-09-30, mapit-done이 전혀 안 쌓여서 발견). 그래서
    처음부터 uid 커맨드로 통일해서 같은 값을 끝까지 쓴다.
    """
    _select_all_mail(imap)
    _, data = imap.uid("search", None, SEARCH_QUERY)
    uids = data[0].split()

    candidates = []
    for uid in uids:
        _, msg_data = imap.uid("fetch", uid, "(RFC822)")
        candidates.append(parse_message(msg_data[0][1]))

    print(f"신규 메일 {len(candidates)}건을 찾았습니다. 마커로 변환 중...")
    summary = ingest_mail_candidates(candidates, _load_existing_markers() if candidates else [])

    failed_subjects = {s for s, _ in summary["failed"]}
    dup_subjects = {s for s, _ in summary["duplicates"]}
    for uid, item in zip(uids, candidates):
        if item["subject"] in dup_subjects:
            label = "mapit-dup"
        else:
            label = "mapit-failed" if item["subject"] in failed_subjects else "mapit-done"
        imap.uid("STORE", uid, "+X-GM-LABELS", f"({label})")

    return summary


def main() -> None:
    user = os.environ["GMAIL_USER"]
    password = os.environ["GMAIL_APP_PASSWORD"]

    print("Dooray 포워딩 메일(Gmail 라벨 mapit)을 수집합니다...")
    with imaplib.IMAP4_SSL(IMAP_HOST, IMAP_PORT) as imap:
        imap.login(user, password)
        summary = process_mailbox(imap)

    print(f"\n완료: {summary['saved']}/{summary['total']}건 저장됨.")
    if summary["failed"]:
        print(f"추출 실패 ({len(summary['failed'])}건, 마커가 만들어지지 않음):")
        for subject, reason in summary["failed"]:
            print(f"  - {subject} ({reason})")
        # CI 러너 콘솔은 사람이 실시간으로 안 보니, 마커가 왜 안 만들어졌는지
        # Slack으로도 보냄 — 2026-10-02, 사용자 요청(id=293처럼 조용히 빠지는
        # 메일이 있는지 알고 싶다고 함). duplicates 알림(아래)과 같은 관례.
        lines = [f"• {s}\n   ↳ {r}" for s, r in summary["failed"]]
        msg = f"Map-It Dooray: 마커 미생성 {len(summary['failed'])}건\n" + "\n".join(lines)
        notify_slack(msg)
    if summary["duplicates"]:
        # 확인 요청 — 실제로 다른 행사면 admin에서 수동 추가하거나 find_duplicate() 조정.
        lines = [f"• {s}\n   ↳ 기존: {t}" for s, t in summary["duplicates"]]
        msg = "Map-It Dooray: 중복 의심으로 건너뜀(Gmail 라벨 mapit-dup). 다른 행사면 확인 필요\n" + "\n".join(lines)
        print(msg)
        notify_slack(msg)


if __name__ == "__main__":
    main()
