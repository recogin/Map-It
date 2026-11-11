from scripts.purge_non_daejeon import find_non_daejeon


def _marker(**overrides):
    base = {"id": 1, "title": "t", "building_code": None, "location_raw": None}
    base.update(overrides)
    return base


def test_non_daejeon_location_without_building_code_is_flagged():
    markers = [_marker(location_raw="킨스타워 18층 (경기도 성남시 분당구 성남대로331번길 8)")]
    assert find_non_daejeon(markers) == markers


def test_building_code_present_is_never_flagged_even_if_location_mentions_seoul():
    """#646 실사례 — 본문에 "서울예술의전당"이 섞여있어도 building_code(E9)가
    있으면 대전 행사로 확정, 절대 지우지 않음."""
    markers = [_marker(building_code="E9", location_raw="학술문화관(E9) 2F 양승택 오디토리움, 서울예술의전당 사장 강연")]
    assert find_non_daejeon(markers) == []


def test_no_location_raw_is_not_flagged():
    """장소를 아예 못 찾은 건 이 스크립트 대상이 아님(fill_missing_location.py 몫)."""
    assert find_non_daejeon([_marker()]) == []


def test_daejeon_location_is_not_flagged():
    assert find_non_daejeon([_marker(location_raw="N1 체육관")]) == []
