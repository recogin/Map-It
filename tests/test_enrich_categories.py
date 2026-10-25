"""
tests/test_enrich_categories.py
Map-It — scripts/enrich_categories.py의 분류 결과 → 행동(PATCH/DELETE/스킵)
분기 로직 테스트. TS 서버는 가짜로 바꿔서 네트워크 없이 검증한다.
"""

from core.llm_ts import LlmTsError
from scripts.enrich_categories import decide_action


def _marker(raw_text="어떤 공지 본문"):
    return {"id": 1, "title": "원래 제목", "raw_text": raw_text}


def test_is_event_false_means_delete():
    """category="비행사"는 PATCH 허용 목록에 없음 — is_event:false일 때 DELETE로 가야 함."""
    decision = decide_action(_marker(), classify_fn=lambda _: {
        "title": "수강신청 안내", "category": "비행사", "summary": None, "is_event": False,
    })
    assert decision == {"action": "delete"}


def test_valid_seminar_result_becomes_patch():
    decision = decide_action(_marker(), classify_fn=lambda _: {
        "title": "AI 세미나",
        "category": "학술",
        "summary": "주제 : AI\n연사 : 홍길동 (전산학부)",
        "is_event": True,
    })
    assert decision == {
        "action": "patch",
        "body": {"title": "AI 세미나", "category": "학술", "summary": "주제 : AI\n연사 : 홍길동 (전산학부)"},
    }


def test_club_event_allows_null_summary():
    """동아리 행사는 2026-10-25 재설계로 "행사"에 흡수됨(별도 범주 없음)."""
    decision = decide_action(_marker(), classify_fn=lambda _: {
        "title": "동아리 공연", "category": "행사", "summary": None, "is_event": True,
    })
    assert decision["action"] == "patch"
    assert decision["body"]["summary"] is None


def test_unknown_category_is_skipped_not_sent_as_patch():
    """백엔드 MARKER_CATEGORIES와 다른 값(모델이 옛 체계로 답하는 등)을 그대로
    PATCH하면 400으로 거부됨 — 보내기 전에 걸러낸다."""
    decision = decide_action(_marker(), classify_fn=lambda _: {
        "title": "뭔가", "category": "세미나/강연", "summary": None, "is_event": True,
    })
    assert decision["action"] == "skip"


def test_blank_title_is_skipped():
    decision = decide_action(_marker(), classify_fn=lambda _: {
        "title": "   ", "category": "학술", "summary": None, "is_event": True,
    })
    assert decision["action"] == "skip"


def test_non_string_summary_is_skipped():
    decision = decide_action(_marker(), classify_fn=lambda _: {
        "title": "제목", "category": "학술", "summary": 123, "is_event": True,
    })
    assert decision["action"] == "skip"


def test_llm_error_is_skipped_not_raised():
    """LLM 호출 실패(타임아웃 등)가 전체 배치를 죽이면 안 됨 — 그 건만 건너뛰고 계속."""
    def always_fail(_text):
        raise LlmTsError("timeout")

    decision = decide_action(_marker(), classify_fn=always_fail)
    assert decision["action"] == "skip"


def test_non_dict_response_is_skipped():
    decision = decide_action(_marker(), classify_fn=lambda _: "그냥 문자열 응답")
    assert decision["action"] == "skip"


def test_summary_blank_lines_are_cleaned():
    """E3: 앞뒤 빈 줄 제거, 연속 빈 줄은 하나로. 표기는 그대로 둠."""
    decision = decide_action(_marker(), classify_fn=lambda _: {
        "title": "AI 세미나",
        "category": "학술",
        "summary": "\n\n**홍길동** 교수\n주제\n\n\n\n==사전등록==\n\n",
        "is_event": True,
    })
    assert decision["body"]["summary"] == "**홍길동** 교수\n주제\n\n==사전등록=="
