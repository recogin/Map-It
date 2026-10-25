"""
tests/test_verify_event_datetime.py
Map-It — scripts/verify_event_datetime.py의 판정 → 행동(flag/ok/스킵) 분기
로직 테스트. TS 서버는 가짜로 바꿔서 네트워크 없이 검증한다.
"""

from datetime import datetime, timezone

from core.llm_ts import LlmTsError
from scripts.verify_event_datetime import _created_at, decide_action


def _marker(raw_text="어떤 공지 본문", date_start="2026-11-13", date_end=None,
            time_start=None, time_end=None, hand_edited_fields=None):
    marker = {
        "id": 1, "title": "원래 제목", "raw_text": raw_text,
        "date_start": date_start, "date_end": date_end,
        "time_start": time_start, "time_end": time_end,
    }
    if hand_edited_fields is not None:
        marker["hand_edited_fields"] = hand_edited_fields
    return marker


def test_ok_result_is_not_flagged():
    decision = decide_action(_marker(), verify_fn=lambda *a: {"ok": True})
    assert decision == {"action": "ok"}


def test_not_ok_result_becomes_flag_with_reason():
    decision = decide_action(_marker(), verify_fn=lambda *a: {
        "ok": False, "reason": "신청 마감일이 행사일로 잘못 들어감",
    })
    assert decision == {"action": "flag", "reason": "신청 마감일이 행사일로 잘못 들어감"}


def test_hand_edited_date_is_skipped_without_calling_llm():
    """사람이 admin에서 이미 날짜를 고친 마커는 LLM 호출 자체를 안 해야 함."""
    called = []

    def spy(*args):
        called.append(args)
        return {"ok": True}

    decision = decide_action(_marker(hand_edited_fields=["date_start"]), verify_fn=spy)
    assert decision["action"] == "skip"
    assert called == []


def test_llm_error_is_skipped_not_raised():
    def always_fail(*args):
        raise LlmTsError("timeout")

    decision = decide_action(_marker(), verify_fn=always_fail)
    assert decision["action"] == "skip"


def test_missing_ok_key_is_skipped():
    decision = decide_action(_marker(), verify_fn=lambda *a: {"something_else": True})
    assert decision["action"] == "skip"


def test_not_ok_without_reason_gets_default_text():
    decision = decide_action(_marker(), verify_fn=lambda *a: {"ok": False})
    assert decision == {"action": "flag", "reason": "사유 없음"}


def test_created_at_parses_z_suffix_iso():
    assert _created_at({"created_at": "2026-10-25T03:00:00Z"}) == datetime(
        2026, 10, 25, 3, 0, 0, tzinfo=timezone.utc
    )


def test_created_at_missing_returns_none():
    assert _created_at({}) is None


def test_created_at_invalid_returns_none():
    assert _created_at({"created_at": "garbage"}) is None
