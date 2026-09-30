"""
tests/test_ingest_dooray.py
Map-It — scripts/ingest_dooray.py 단위 테스트

IMAP 접속 없이 본문 정리(clean_subject/clean_body/parse_message)와
추출·저장(ingest_mail_candidates)만 검증한다.
"""

from email.message import EmailMessage

import pytest

import core.telemetry
from scripts.ingest_dooray import (
    clean_body,
    clean_subject,
    ingest_mail_candidates,
    parse_message,
)


@pytest.fixture(autouse=True)
def _isolated_pipeline_log(monkeypatch, tmp_path):
    # record_extraction()의 기본 경로는 실제 logs/pipeline.jsonl — 테스트가 그걸
    # 오염시키지 않도록 매 테스트마다 임시 경로로 리다이렉트한다
    # (tests/test_telemetry.py처럼 명시적 path= 전달 대신, ingest_mail_candidates()가
    # record_extraction()을 내부에서 호출해 path를 노출하지 않으므로 모듈 상수를 바꾼다).
    monkeypatch.setattr(core.telemetry, "PIPELINE_LOG", tmp_path / "pipeline.jsonl")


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


def test_parse_message_extracts_plain_text_body():
    msg = EmailMessage()
    msg["Subject"] = "Fwd: 세미나 안내"
    msg.set_content("본문 내용입니다.")

    result = parse_message(msg.as_bytes())
    assert result["subject"] == "세미나 안내"
    assert result["body"] == "본문 내용입니다."


def test_parse_message_falls_back_to_html_when_no_plain_text():
    msg = EmailMessage()
    msg["Subject"] = "행사 안내"
    msg.set_content("<html><body><p>HTML 본문</p></body></html>", subtype="html")

    result = parse_message(msg.as_bytes())
    assert "HTML 본문" in result["body"]


def test_ingest_mail_candidates_saves_extractable_mail():
    candidates = [
        {
            "subject": "KAIST 캠퍼스 세미나",
            "body": "□ 기간 : 2026.09.10 14:00:00 ~ 2026.09.10 16:00:00\n□ 장소 : E11 1층 로비\n",
        }
    ]
    summary = ingest_mail_candidates(candidates)
    assert summary == {"total": 1, "saved": 1, "failed": []}


def test_ingest_mail_candidates_reports_failure_when_no_date_found():
    candidates = [{"subject": "안내", "body": "날짜 정보가 전혀 없는 본문입니다."}]
    summary = ingest_mail_candidates(candidates)
    assert summary["saved"] == 0
    assert summary["failed"] == ["안내"]
