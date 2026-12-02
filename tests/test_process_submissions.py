"""
tests/test_process_submissions.py
Map-It — scripts/process_submissions.py 단위 테스트

Worker 호출(requests)·메일 발송(smtplib) 없이 process_pending_submissions()
추출·저장 로직만 검증한다. ingest_dooray.py 테스트와 같은 패턴.
"""

import pytest

import core.telemetry
from core.schema import Event
from core.ttl_manager import save_event
from scripts.process_submissions import _resolve_d1_ids, process_pending_submissions


@pytest.fixture(autouse=True)
def _isolated_pipeline_log(monkeypatch, tmp_path):
    monkeypatch.setattr(core.telemetry, "PIPELINE_LOG", tmp_path / "pipeline.jsonl")


def test_process_pending_submissions_marks_successful_extraction_as_done():
    text = "제목: 학술 컨퍼런스\n기간: 2026.10.01(목)~10.03(토)\n장소: E11"
    submissions = [{"id": 1, "text": text, "url": None, "email": "a@example.com"}]

    outcomes = process_pending_submissions(submissions)

    assert outcomes[0]["id"] == 1
    assert outcomes[0]["status"] == "done"
    assert outcomes[0]["result"] == "학술 컨퍼런스"
    assert outcomes[0]["email"] == "a@example.com"
    assert len(outcomes[0]["marker_ids"]) == 1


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


def test_process_once_claims_and_pushes_only_markers_created_from_submissions(monkeypatch):
    import scripts.process_submissions as mod
    import scripts.push_to_d1 as push_to_d1

    calls = []
    sequence = []

    class Response:
        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return self.payload

        def raise_for_status(self):
            pass

    def post(url, **kwargs):
        calls.append((url, kwargs))
        if "/claim?" in url:
            sequence.append("claim")
            return Response({
                "claim_token": "claim-123",
                "submissions": [{"id": 12, "text": "event", "url": None, "email": None}],
            })
        sequence.append("result")
        return Response({"ok": True})

    pushed = []
    monkeypatch.setattr(mod.requests, "post", post)
    monkeypatch.setattr(mod, "load_existing_markers", lambda: [])
    monkeypatch.setattr(
        mod,
        "process_pending_submissions",
        lambda submissions, existing: [{
            "id": 12,
            "status": "done",
            "result": "행사",
            "email": None,
            "marker_ids": [71, 72],
        }],
    )
    def push(marker_ids):
        sequence.append("push")
        pushed.extend(marker_ids)

    monkeypatch.setattr(push_to_d1, "main", push)
    monkeypatch.setattr(
        mod,
        "_resolve_d1_ids",
        lambda worker_url, secret, local_marker_ids: (
            sequence.append(("resolve", local_marker_ids)) or [910, 920]
        ),
    )
    monkeypatch.setattr(
        mod,
        "enrich_submission_markers",
        lambda worker_url, secret, marker_ids: sequence.append(("enrich", marker_ids)),
    )

    assert mod.process_once("https://worker.example", "secret", claim_limit=1, enrich=True) == 1
    assert pushed == [71, 72]
    assert calls[0][0] == "https://worker.example/admin/submissions/claim?limit=1"
    assert calls[1][1]["json"]["claim_token"] == "claim-123"
    assert sequence == ["claim", "push", "result", ("resolve", [71, 72]), ("enrich", [910, 920])]


def test_resolve_d1_ids_matches_local_rows_to_real_d1_ids(monkeypatch):
    """로컬 markers.db의 id는 D1 id와 다른 시퀀스라, source_url(있으면)
    또는 (title, date_start)로 실제 D1 id를 되찾아야 한다(2026-12-02 발견 —
    로컬 id를 그대로 enrich_submission_markers에 넘기면 D1에 거의 못 찾음)."""
    import scripts.process_submissions as mod

    with_url_id = save_event(Event(title="URL 있는 행사", date_start="2026-12-02", source_url="https://x.test/a"))
    no_url_id = save_event(Event(title="URL 없는 행사", date_start="2026-12-03"))

    class Response:
        def json(self):
            return [
                {"id": 9001, "title": "URL 있는 행사", "date_start": "2026-12-02", "source_url": "https://x.test/a"},
                {"id": 9002, "title": "URL 없는 행사", "date_start": "2026-12-03", "source_url": None},
            ]

        def raise_for_status(self):
            pass

    monkeypatch.setattr(mod.requests, "get", lambda *a, **k: Response())

    resolved = _resolve_d1_ids("https://worker.example", "secret", [with_url_id, no_url_id])

    assert sorted(resolved) == [9001, 9002]


def test_enrich_submission_markers_patches_only_allowed_unedited_fields(monkeypatch):
    import scripts.process_submissions as mod

    marker = {
        "id": 71,
        "title": "정규식 제목",
        "date_start": "2026-10-01",
        "time_start": "15:00",
        "raw_text": "공개 행사 공지",
        "category": None,
        "hand_edited_fields": ["title"],
    }

    class Response:
        def __init__(self, payload=None):
            self.payload = payload

        def json(self):
            return self.payload

        def raise_for_status(self):
            pass

    get_calls = []
    patch_calls = []

    def get(url, **kwargs):
        get_calls.append(url)
        return Response([marker])

    def patch(url, **kwargs):
        patch_calls.append((url, kwargs))
        return Response()

    monkeypatch.setattr(mod.requests, "get", get)
    monkeypatch.setattr(
        mod,
        "decide_action",
        lambda actual: {
            "action": "patch",
            "body": {"title": "다듬은 제목", "category": "공연", "summary": "행사 설명"},
        },
    )
    monkeypatch.setattr(mod.requests, "patch", patch)

    mod.enrich_submission_markers("https://worker.example", "secret", [71])

    assert get_calls == ["https://worker.example/admin/markers"]
    assert patch_calls == [(
        "https://worker.example/admin/markers/71",
        {
            "json": {"category": "공연", "summary": "행사 설명"},
            "headers": {"Authorization": "Bearer secret"},
            "timeout": 20,
        },
    )]


def test_enrich_submission_markers_keeps_regex_result_when_llm_skips(monkeypatch, capsys):
    import scripts.process_submissions as mod

    class Response:
        def json(self):
            return [{
                "id": 71,
                "title": "정규식 제목",
                "raw_text": "공개 행사 공지",
                "category": None,
            }]

        def raise_for_status(self):
            pass

    monkeypatch.setattr(mod.requests, "get", lambda *args, **kwargs: Response())
    monkeypatch.setattr(
        mod,
        "decide_action",
        lambda marker: {"action": "skip", "reason": "LLM timeout"},
    )
    monkeypatch.setattr(
        mod.requests,
        "patch",
        lambda *args, **kwargs: pytest.fail("LLM skip must not overwrite extracted data"),
    )

    mod.enrich_submission_markers("https://worker.example", "secret", [71])

    assert "정규식 추출값 유지" in capsys.readouterr().out


def test_enrich_submission_markers_defers_llm_deletion_to_hourly_job(monkeypatch, capsys):
    import scripts.process_submissions as mod

    class Response:
        def json(self):
            return [{
                "id": 71,
                "title": "정규식 제목",
                "raw_text": "공개 행사 공지",
                "category": None,
            }]

        def raise_for_status(self):
            pass

    monkeypatch.setattr(mod.requests, "get", lambda *args, **kwargs: Response())
    monkeypatch.setattr(
        mod,
        "decide_action",
        lambda marker: {"action": "delete"},
    )
    monkeypatch.setattr(
        mod.requests,
        "delete",
        lambda *args, **kwargs: pytest.fail("Immediate enrichment must not delete user reports"),
    )
    monkeypatch.setattr(
        mod.requests,
        "patch",
        lambda *args, **kwargs: pytest.fail("A delete decision must not patch the marker"),
    )

    mod.enrich_submission_markers("https://worker.example", "secret", [71])

    assert "비행사 판정 보류" in capsys.readouterr().out
