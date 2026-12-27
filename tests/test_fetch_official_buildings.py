from scripts.fetch_official_buildings import parse_official


def row(locat, coord, category="학과", title="T"):
    return {"locat": locat, "coordinate": coord, "category": category, "title": title}


def test_normalizes_code_and_parses_coordinate():
    out = parse_official({"data": [row(" n5 ", "36.37,127.36")]})
    assert out == {"N5": {"name": "T", "lat": 36.37, "lng": 127.36}}


def test_same_code_prefers_building_category():
    out = parse_official({"data": [
        row("E3", "36.1,127.1", "식당", "식당"),
        row("E3", "36.2,127.2", "건물", "정보전자공학동"),
    ]})
    assert out["E3"] == {"name": "정보전자공학동", "lat": 36.2, "lng": 127.2}


def test_skips_blank_code_and_bad_coordinate():
    out = parse_official({"data": [row("", "36.1,127.1"), row("W2", "abc"), row("W3", None)]})
    assert out == {}
