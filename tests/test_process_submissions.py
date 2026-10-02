"""
tests/test_process_submissions.py
Map-It — scripts/process_submissions.py 단위 테스트

Worker 호출(requests)·메일 발송(smtplib) 없이 process_pending_submissions()
추출·저장 로직만 검증한다. ingest_dooray.py 테스트와 같은 패턴.
"""

import pytest

import core.telemetry
from scripts.process_submissions import process_pending_submissions


@pytest.fixture(autouse=True)
def _isolated_pipeline_log(monkeypatch, tmp_path):
    monkeypatch.setattr(core.telemetry, "PIPELINE_LOG", tmp_path / "pipeline.jsonl")


def test_process_pending_submissions_marks_successful_extraction_as_done():
    text = "제목: 학술 컨퍼런스\n기간: 2026.10.01(목)~10.03(토)\n장소: E11"
    submissions = [{"id": 1, "text": text, "url": None, "email": "a@example.com"}]

    outcomes = process_pending_submissions(submissions)

    assert outcomes == [
        {"id": 1, "status": "done", "result": "학술 컨퍼런스", "email": "a@example.com"}
    ]


def test_process_pending_submissions_marks_failed_extraction_as_failed():
    submissions = [{"id": 2, "text": "안녕하세요 아무 정보도 없는 글입니다", "url": None, "email": None}]

    outcomes = process_pending_submissions(submissions)

    assert outcomes[0]["id"] == 2
    assert outcomes[0]["status"] == "failed"
    assert outcomes[0]["email"] is None


def test_process_pending_submissions_fetches_url_when_text_missing(monkeypatch):
    import scripts.process_submissions as mod

    monkeypatch.setattr(mod, "fetch_notice_text", lambda url, timeout=10: "제목: 웹 공지 세미나\n기간: 2026.11.05\n장소: N1")

    submissions = [{"id": 3, "text": None, "url": "https://example.com/notice", "email": None}]
    outcomes = process_pending_submissions(submissions)

    assert outcomes[0]["status"] == "done"
    assert outcomes[0]["result"] == "웹 공지 세미나"


def test_process_pending_submissions_handles_fetch_failure(monkeypatch):
    import scripts.process_submissions as mod
    from core.crawler import NoticeFetchError

    def _raise(url, timeout=10):
        raise NoticeFetchError("요청 실패")

    monkeypatch.setattr(mod, "fetch_notice_text", _raise)

    submissions = [{"id": 4, "text": None, "url": "https://example.com/dead", "email": None}]
    outcomes = process_pending_submissions(submissions)

    assert outcomes == [{"id": 4, "status": "failed", "result": "요청 실패", "email": None}]


def test_process_pending_submissions_rejects_non_map_worthy_text():
    text = "복학 안내\n복학 기간: 2026.09.10\n문의: 학사팀(E3)"
    outcomes = process_pending_submissions([{"id": 5, "text": text, "url": None, "email": None}])
    assert outcomes[0]["status"] == "failed"
    assert "지도에 올리지 않았습니다" in outcomes[0]["result"]
