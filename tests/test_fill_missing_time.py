"""
tests/test_fill_missing_time.py
Map-It — scripts/fill_missing_time.py의 대상 선별(find_targets)과 LLM 결과 →
PATCH/스킵 분기(decide_fill) 테스트. LLM은 가짜로 바꿔서 네트워크 없이 검증.
"""

from core.llm_ts import LlmTsError
from scripts.fill_missing_time import decide_fill, find_targets


def _marker(**overrides):
    base = {
        "id": 1,
        "title": "원래 제목",
        "raw_text": "본문",
        "date_start": "2026-11-11",
        "time_start": None,
        "time_end": None,
        "ended": False,
        "hand_edited_fields": [],
    }
    base.update(overrides)
    return base


def test_marker_with_no_time_is_a_target():
    assert find_targets([_marker()]) == [_marker()]


def test_marker_with_time_start_is_not_a_target():
    assert find_targets([_marker(time_start="16:00")]) == []


def test_ended_marker_is_not_a_target():
    assert find_targets([_marker(ended=True)]) == []


def test_hand_edited_time_is_not_a_target():
    assert find_targets([_marker(hand_edited_fields=["time_start"])]) == []


def test_llm_finds_single_time_becomes_patch():
    decision = decide_fill(_marker(), fill_fn=lambda *a: {"time_start": "12:00", "time_end": None})
    assert decision == {"action": "patch", "body": {"time_start": "12:00"}}


def test_llm_finds_range_becomes_patch_with_both():
    decision = decide_fill(_marker(), fill_fn=lambda *a: {"time_start": "16:00", "time_end": "18:00"})
    assert decision == {"action": "patch", "body": {"time_start": "16:00", "time_end": "18:00"}}


def test_llm_null_time_start_is_skipped():
    """원문에 구체적 시각이 없으면 LLM이 null을 돌려줘야 하고, 그러면 아무것도 안 씀(안전장치)."""
    decision = decide_fill(_marker(), fill_fn=lambda *a: {"time_start": None, "time_end": None})
    assert decision["action"] == "skip"


def test_llm_malformed_time_is_skipped():
    """지어낸 값이 HH:MM 형식이 아니면(모델 오류) 라이브로 내보내지 않음."""
    decision = decide_fill(_marker(), fill_fn=lambda *a: {"time_start": "오후 4시", "time_end": None})
    assert decision["action"] == "skip"


def test_llm_call_failure_is_skipped():
    def _always_fail(*a):
        raise LlmTsError("연결 실패")

    decision = decide_fill(_marker(), fill_fn=_always_fail)
    assert decision["action"] == "skip"
