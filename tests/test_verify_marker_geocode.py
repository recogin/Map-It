from scripts.verify_marker_geocode import find_missing_geocode


def _marker(**overrides):
    base = {"id": 1, "title": "t", "building_code": None, "lat": None, "lng": None, "ended": False}
    base.update(overrides)
    return base


def test_building_code_without_coords_is_flagged():
    markers = [_marker(building_code="E3-1")]
    assert find_missing_geocode(markers) == markers


def test_no_building_code_is_not_flagged():
    markers = [_marker(building_code=None)]
    assert find_missing_geocode(markers) == []


def test_building_code_with_coords_is_not_flagged():
    markers = [_marker(building_code="E3", lat=36.1, lng=127.1)]
    assert find_missing_geocode(markers) == []


def test_ended_marker_is_not_flagged():
    markers = [_marker(building_code="E3-1", ended=True)]
    assert find_missing_geocode(markers) == []
