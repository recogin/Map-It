"""
tests/test_purge_non_daejeon.py
Map-It — scripts/purge_non_daejeon.py 테스트. LLM은 가짜로 바꿔서 네트워크
없이 검증한다.
"""

from core.llm_ts import LlmTsError
from scripts.purge_non_daejeon import decide_delete, find_candidates


def _marker(**overrides):
    base = {"id": 1, "title": "t", "building_code": None, "location_raw": None, "raw_text": None}
    base.update(overrides)
    return base


def test_non_daejeon_keyword_in_location_raw_is_a_candidate():
    markers = [_marker(location_raw="킨스타워 18층 (경기도 성남시 분당구 성남대로331번길 8)")]
    assert find_candidates(markers) == markers


def test_building_code_present_is_still_a_candidate():
    """2026-11-14 정책 변경 — building_code가 있어도 더 이상 자동 면제하지
    않음(범용 명칭이 다른 캠퍼스에도 있을 수 있어서 위험하다는 사용자 지적).
    최종 판단은 LLM이 하므로 1차 후보 선별에서는 걸러도 됨."""
    markers = [_marker(building_code="E9", location_raw="학술문화관(E9) 2F 양승택 오디토리움, 서울예술의전당 사장 강연")]
    assert find_candidates(markers) == markers


def test_no_location_raw_is_not_a_candidate():
    """장소를 아예 못 찾은 건 이 스크립트 대상이 아님(fill_missing_location.py 몫)."""
    assert find_candidates([_marker()]) == []


def test_daejeon_location_is_not_a_candidate():
    assert find_candidates([_marker(location_raw="N1 체육관")]) == []


def test_llm_confirms_not_daejeon_deletes():
    marker = _marker(raw_text="서울캠퍼스 대강당에서 열립니다")
    assert decide_delete(marker, verify_fn=lambda t: {"in_daejeon": False}) is True


def test_llm_confirms_daejeon_despite_keyword_keeps():
    """#646류 — building_code는 E9인데 bio에 "서울"이 섞여서 키워드 매칭은
    걸렸지만, LLM이 원문 전체 보고 실제로는 대전이라고 판정하면 유지."""
    marker = _marker(building_code="E9", raw_text="학술문화관(E9), 서울예술의전당 사장 강연")
    assert decide_delete(marker, verify_fn=lambda t: {"in_daejeon": True}) is False


def test_llm_failure_is_conservative_keeps():
    def _always_fail(t):
        raise LlmTsError("호출 실패")

    marker = _marker(raw_text="애매한 공지")
    assert decide_delete(marker, verify_fn=_always_fail) is False
