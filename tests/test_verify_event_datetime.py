"""
tests/test_verify_event_datetime.py
Map-It — scripts/verify_event_datetime.py의 판정 → 행동(flag/ok/스킵) 분기
로직 테스트. TS 서버는 가짜로 바꿔서 네트워크 없이 검증한다. 날짜/시간
자체 오류와 daily_recurring(연속 vs 매일반복) 오류는 서로 독립이라 각각
따로 검증한다.
"""

from datetime import datetime, timezone

from core.llm_ts import LlmTsError
from scripts.verify_event_datetime import _created_at, decide_datetime_action, decide_location_action

_BOTH_OK = {"ok": True, "daily_recurring_ok": True}


def _marker(raw_text="어떤 공지 본문", date_start="2026-11-13", date_end=None,
            time_start=None, time_end=None, is_multiday=False, daily_recurring=False,
            hand_edited_fields=None):
    marker = {
        "id": 1, "title": "원래 제목", "raw_text": raw_text,
        "date_start": date_start, "date_end": date_end,
        "time_start": time_start, "time_end": time_end,
        "is_multiday": is_multiday, "daily_recurring": daily_recurring,
    }
    if hand_edited_fields is not None:
        marker["hand_edited_fields"] = hand_edited_fields
    return marker


def test_both_ok_is_not_flagged():
    decision = decide_datetime_action(_marker(), verify_fn=lambda *a: _BOTH_OK)
    assert decision == {"action": "ok"}


def test_datetime_not_ok_becomes_flag_with_reason_only_on_that_side():
    decision = decide_datetime_action(_marker(), verify_fn=lambda *a: {
        "ok": False, "reason": "신청 마감일이 행사일로 잘못 들어감", "daily_recurring_ok": True,
    })
    assert decision == {"action": "flag", "datetime_reason": "신청 마감일이 행사일로 잘못 들어감", "recurring_reason": None}


def test_recurring_not_ok_becomes_flag_with_reason_only_on_that_side():
    """'창업인 동반성장 Fair'처럼 매일 반복인데 daily_recurring=false인 경우."""
    decision = decide_datetime_action(_marker(is_multiday=True), verify_fn=lambda *a: {
        "ok": True, "daily_recurring_ok": False, "daily_recurring_reason": "매일 13:00~16:00 반복인데 연속 행사로 처리됨",
    })
    assert decision == {"action": "flag", "datetime_reason": None, "recurring_reason": "매일 13:00~16:00 반복인데 연속 행사로 처리됨"}


def test_both_wrong_are_flagged_independently():
    decision = decide_datetime_action(_marker(), verify_fn=lambda *a: {
        "ok": False, "reason": "날짜 틀림", "daily_recurring_ok": False, "daily_recurring_reason": "반복 틀림",
    })
    assert decision == {"action": "flag", "datetime_reason": "날짜 틀림", "recurring_reason": "반복 틀림"}


def test_hand_edited_date_skips_only_datetime_check_but_still_checks_recurring():
    """날짜만 손으로 고쳤으면 LLM은 여전히 불러서 recurring은 검증해야 함
    (날짜 오류와 매일반복 오류는 독립이라 한쪽 보호가 다른 쪽까지 가리면 안 됨)."""
    decision = decide_datetime_action(
        _marker(hand_edited_fields=["date_start"]),
        verify_fn=lambda *a: {"ok": False, "reason": "무시돼야 함", "daily_recurring_ok": False, "daily_recurring_reason": "반복 틀림"},
    )
    assert decision == {"action": "flag", "datetime_reason": None, "recurring_reason": "반복 틀림"}


def test_both_hand_edited_skips_without_calling_llm():
    called = []

    def spy(*args):
        called.append(args)
        return _BOTH_OK

    decision = decide_datetime_action(
        _marker(hand_edited_fields=["date_start", "daily_recurring"]), verify_fn=spy,
    )
    assert decision["action"] == "skip"
    assert called == []


def test_llm_error_is_skipped_not_raised():
    def always_fail(*args):
        raise LlmTsError("timeout")

    decision = decide_datetime_action(_marker(), verify_fn=always_fail)
    assert decision["action"] == "skip"


def test_missing_daily_recurring_ok_key_is_skipped():
    decision = decide_datetime_action(_marker(), verify_fn=lambda *a: {"ok": True})
    assert decision["action"] == "skip"


def test_not_ok_without_reason_gets_default_text():
    decision = decide_datetime_action(_marker(), verify_fn=lambda *a: {"ok": False, "daily_recurring_ok": True})
    assert decision == {"action": "flag", "datetime_reason": "사유 없음", "recurring_reason": None}


def test_created_at_parses_z_suffix_iso():
    assert _created_at({"created_at": "2026-10-25T03:00:00Z"}) == datetime(
        2026, 10, 25, 3, 0, 0, tzinfo=timezone.utc
    )


def test_created_at_missing_returns_none():
    assert _created_at({}) is None


def test_created_at_invalid_returns_none():
    assert _created_at({"created_at": "garbage"}) is None


def test_created_at_naive_iso_treated_as_utc():
    """2026-11-01 — Python 자동 수집(core.ttl_manager)이 쓴 created_at엔 tz 정보가
    없음(예: push_to_d1.py의 _iso()가 naive datetime.isoformat() 그대로 보냄).
    Worker가 쓰는 "Z" 붙은 값과 그냥 비교하면 "offset-naive and offset-aware"
    TypeError가 났었음 — naive는 UTC로 간주해서 비교 가능해야 함."""
    result = _created_at({"created_at": "2026-10-21T11:00:44.753296"})
    assert result == datetime(2026, 10, 21, 11, 0, 44, 753296, tzinfo=timezone.utc)
    assert result.tzinfo is not None


# ──────────────────────────────────────────────────────────────
# 장소 상세정보 검증 (2026-10-29, 사용자 제보 "건물만 있고 세부 장소가 없는
# 행사들")
# ──────────────────────────────────────────────────────────────

def _location_marker(raw_text="어떤 공지 본문", building_name="학술문화관 (E9)",
                      room=None, location_raw=None, hand_edited_fields=None):
    marker = {
        "id": 1, "title": "원래 제목", "raw_text": raw_text,
        "building_name": building_name, "room": room, "location_raw": location_raw,
    }
    if hand_edited_fields is not None:
        marker["hand_edited_fields"] = hand_edited_fields
    return marker


def test_location_ok_is_not_flagged():
    decision = decide_location_action(_location_marker(), verify_fn=lambda *a: {"ok": True})
    assert decision == {"action": "ok"}


def test_location_not_ok_becomes_flag_with_reason():
    decision = decide_location_action(_location_marker(), verify_fn=lambda *a: {
        "ok": False, "reason": "원문에 '3층 세미나실'이 있는데 room이 비어있음",
    })
    assert decision == {"action": "flag", "reason": "원문에 '3층 세미나실'이 있는데 room이 비어있음"}


def test_location_hand_edited_room_skips_without_calling_llm():
    called = []

    def spy(*args):
        called.append(args)
        return {"ok": True}

    decision = decide_location_action(_location_marker(hand_edited_fields=["room"]), verify_fn=spy)
    assert decision["action"] == "skip"
    assert called == []


def test_location_llm_error_is_skipped_not_raised():
    def always_fail(*args):
        raise LlmTsError("timeout")

    decision = decide_location_action(_location_marker(), verify_fn=always_fail)
    assert decision["action"] == "skip"


def test_location_missing_ok_key_is_skipped():
    decision = decide_location_action(_location_marker(), verify_fn=lambda *a: {"something_else": True})
    assert decision["action"] == "skip"
