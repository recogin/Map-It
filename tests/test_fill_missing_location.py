"""
tests/test_fill_missing_location.py
Map-It — scripts/fill_missing_location.py의 대상 선별·OCR 결과 분기 테스트.
OCR은 가짜로 바꿔서 네트워크/Tesseract 없이 검증한다.
"""

from scripts.fill_missing_location import decide_fill, find_targets


def _marker(**overrides):
    base = {
        "id": 1,
        "title": "t",
        "raw_text": "본문",
        "building_code": None,
        "location_raw": None,
        "room": None,
        "image_url": "https://example.com/poster.png",
        "ended": False,
    }
    base.update(overrides)
    return base


def test_marker_with_poster_and_no_location_is_a_target():
    assert find_targets([_marker()]) == [_marker()]


def test_marker_without_image_url_is_not_a_target():
    assert find_targets([_marker(image_url=None)]) == []


def test_marker_with_existing_location_raw_is_not_a_target():
    assert find_targets([_marker(location_raw="N1")]) == []


def test_ended_marker_is_not_a_target():
    assert find_targets([_marker(ended=True)]) == []


def test_ocr_finds_building_code_becomes_patch():
    marker = _marker(raw_text="일시: 11월 1일\n장소: E6-2 1234호")
    decision = decide_fill(marker, ocr_fn=lambda url: "")
    assert decision["action"] == "patch"
    assert decision["via"] == "ocr"
    assert decision["body"]["building_code"] == "E6-2"
    assert decision["body"]["room"] == "1234호"


def test_ocr_text_supplies_missing_location():
    """본문 자체엔 장소가 없어도 OCR로 읽은 포스터 텍스트에 장소가 있으면 채움."""
    marker = _marker(raw_text="자세한 내용은 포스터 참고")
    decision = decide_fill(marker, ocr_fn=lambda url: "장소: E6-2 1234호")
    assert decision["action"] == "patch"
    assert decision["body"]["building_code"] == "E6-2"


def test_no_location_anywhere_falls_back_to_start_point():
    """건강달리기 대회류 — OCR도 본문도 구체적 장소는 없지만 집결 문구만 있음."""
    marker = _marker(raw_text="오전 9시 정문 앞에서 집결하여 출발합니다")
    decision = decide_fill(marker, ocr_fn=lambda url: "")
    assert decision == {"action": "patch", "body": {"location_raw": "정문 앞에서 집결"}, "via": "start_point"}


def test_nothing_found_anywhere_is_skipped():
    marker = _marker(raw_text="외부 사이트에서 신청해주세요")
    decision = decide_fill(marker, ocr_fn=lambda url: "")
    assert decision["action"] == "skip"
