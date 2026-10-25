"""
tests/test_regex_utils.py
Map-It — core/regex_utils.py 날짜/건물/제목 추출 유닛 테스트

이번 스프린트(Day 8, 9) 동안 실제 KAIST 공지로 재현·수정한 버그들을 회귀
테스트로 박아둔다. 각 케이스의 배경은 core/regex_utils.py 안의 관련 주석을 참고.
"""

from datetime import date

from core.regex_utils import (
    extract_building_code,
    extract_event_dates,
    extract_event_time,
    extract_food,
    extract_title,
    truncate_title,
)

THIS_YEAR = date.today().year


# ──────────────────────────────────────────────────────────────
# 날짜 추출
# ──────────────────────────────────────────────────────────────

def test_date_range_with_year_carries_year_to_second_date():
    """'2025.5.26(월)~5.27(화)' — 뒤쪽 날짜가 앞쪽 연도를 이어받아야 함."""
    dates = extract_event_dates("일시: 2025.5.26(월)~5.27(화)")
    assert dates == [date(2025, 5, 26), date(2025, 5, 27)]


def test_day_only_range_uses_current_year():
    dates = extract_event_dates("행사 기간 5.26-27")
    assert dates == [date(THIS_YEAR, 5, 26), date(THIS_YEAR, 5, 27)]


def test_korean_month_day_with_and_without_space():
    assert extract_event_dates("5월 27일에 진행") == [date(THIS_YEAR, 5, 27)]
    assert extract_event_dates("5월27일에 진행") == [date(THIS_YEAR, 5, 27)]


def test_korean_month_day_with_space_between_number_and_month():
    """'8 월 11일' — Day 9에서 고친 버그, 숫자-월 사이 공백이 있어도 인식돼야 함."""
    assert extract_event_dates("8 월 11일 오후 2시") == [date(THIS_YEAR, 8, 11)]


def test_english_month_range_with_year():
    dates = extract_event_dates("◎ Date: August 24~28, 2026")
    assert dates == [date(2026, 8, 24), date(2026, 8, 28)]


def test_english_month_single_with_year():
    dates = extract_event_dates("◎ Date: August 24, 2026")
    assert dates == [date(2026, 8, 24)]


def test_english_month_range_without_year():
    """2026-10-16, 사용자 제보 — 실제 Dooray 메일(자연과학대학 "토크 콘서트"
    안내)이 "November 2-5 (Mon.-Thu.)"처럼 연도 없이 영문 월 이름 범위를 써서
    날짜 추출이 아예 실패하고 mapit-failed로 걸러짐. 숫자 day-only 범위
    (5.26-27)와 같은 이유로 오늘 연도를 채워야 함."""
    dates = extract_event_dates("Date and Venue - November 2-5 (Mon.-Thu.), 12:00-12:50")
    assert dates == [date(THIS_YEAR, 11, 2), date(THIS_YEAR, 11, 5)]


def test_english_month_single_without_year():
    dates = extract_event_dates("November 6 (Fri.), 16:00-19:30")
    assert dates == [date(THIS_YEAR, 11, 6)]


def test_reg_date_label_is_not_mistaken_for_event_date():
    """
    '작성일: 2026.08.03'과 진짜 행사 날짜(2026.08.11)가 같이 있을 때
    작성일을 행사 날짜로 잘못 줍지 않아야 함 (Day 8 피드백, 회귀 방지 필수).
    """
    text = "작성일: 2026.08.03\n일시: 2026.08.11 10:00"
    dates = extract_event_dates(text)
    assert dates == [date(2026, 8, 11)]


def test_registration_deadline_is_not_mistaken_for_event_date():
    """
    2026-10-17, 사용자 제보 — '유현준 교수 특강' 공지. 신청 마감일(10월
    16일)과 진짜 강의일(11월 13일)이 같은 메일에 한글/영문 두 번 다
    나와서 [10월16일, 11월13일] 날짜 범위로 잘못 합쳐짐. 신청기한에는
    작성일과 달리 연도가 안 붙어 0단계-a(작성일 strip)가 못 걸러냄.
    """
    text = (
        "■ 강의일시: 11월 13일(금), 오후 4시 ~ 5시 30분\n"
        "■ 사전 참가 신청 링크: https://forms.gle/xxx (신청기한: 10월 16일(금) 까지))\n"
        "■ Date & Time: Friday, November 13, 4:00-5:30 PM\n"
        "■ Registration: https://forms.gle/xxx *Registration Deadline: Friday, October 16"
    )
    dates = extract_event_dates(text)
    assert dates == [date(THIS_YEAR, 11, 13)]


# ──────────────────────────────────────────────────────────────
# 시간 추출
# ──────────────────────────────────────────────────────────────

def test_labeled_time_range():
    text = "**기간**: 2026.08.11 10:00:00 ~ 2026.08.11 12:00:00"
    assert extract_event_time(text) == ("10:00", "12:00")


def test_korean_time_range_with_trailing_ampm_omitted():
    """'오후 2시~4시' — 뒤쪽에 오전/오후 생략되면 앞쪽 걸 이어받아야 함."""
    assert extract_event_time("오후 2시~4시 진행") == ("14:00", "16:00")


def test_korean_time_range_pm_to_pm():
    assert extract_event_time("오후 2시~오후 4시") == ("14:00", "16:00")


def test_bare_time_range():
    assert extract_event_time("16:00~18:00") == ("16:00", "18:00")


def test_english_ampm_range_trailing_pm_applies_to_both():
    """'4:00~8:00 PM' — 실제 Dooray 메일(2026-09-30)에서 AM/PM 인식 없이
    라벨 없는 24시간제 범위로 잘못 매치돼 4~8시로 저장되던 버그."""
    assert extract_event_time("일시: 2026년 10월 7일(수) 4:00~8:00 PM") == ("16:00", "20:00")


def test_english_ampm_range_both_sides_labeled():
    assert extract_event_time("10:00 AM~2:00 PM") == ("10:00", "14:00")


def test_english_ampm_range_lowercase():
    assert extract_event_time("4:00~8:00 pm") == ("16:00", "20:00")


def test_english_ampm_single_time():
    assert extract_event_time("행사는 4:00 PM에 시작합니다.") == ("16:00", None)


def test_bare_time_range_without_ampm_is_unaffected():
    """AM/PM 텍스트가 전혀 없으면 여전히 순수 24시간제로 취급해야 함(회귀 방지)."""
    assert extract_event_time("13:00~15:00") == ("13:00", "15:00")


def test_no_time_found_returns_none_none():
    assert extract_event_time("장소만 있고 시간 정보 없음") == (None, None)


# ──────────────────────────────────────────────────────────────
# 건물 코드 추출 — 코드 우선순위
# ──────────────────────────────────────────────────────────────

def test_building_code_wins_over_name_when_both_present():
    """
    '중앙분석센터(W8-2)'처럼 이름과 코드가 같이 있으면 코드(W8-2)를 반환해야 함
    — 이름이 buildings.json에서 다른 코드(W8-1)로 등록돼 있어도 본문에 명시된
    코드를 그대로 신뢰한다 (Day 9에서 발견한 버그, 회귀 방지 필수).
    """
    assert extract_building_code("중앙분석센터(W8-2)에서 진행") == "W8-2"


def test_building_code_plain():
    assert extract_building_code("E11 1층 로비에서 진행") == "E11"


def test_building_code_with_suffix_before_korean_particle():
    """'-2' 뒤에 공백 없이 한글 조사가 바로 붙어도 코드가 안 잘려야 함."""
    assert extract_building_code("E3-2에서 개최") == "E3-2"


# ──────────────────────────────────────────────────────────────
# 제목 추출
# ──────────────────────────────────────────────────────────────

def test_title_label_takes_priority():
    text = "◎ WEBSITE: https://example.com\nEvent Title: Quantum Computing Workshop\n본문..."
    assert extract_title(text) == "Quantum Computing Workshop"


def test_title_skips_website_line_when_no_label():
    text = "◎ WEBSITE: https://example.com\n실제 행사 제목입니다\n본문..."
    assert extract_title(text) == "실제 행사 제목입니다"


def test_truncate_title_cuts_at_word_boundary():
    long_title = "[KAI-X Graduate School of Quantum] " + "word " * 30
    result = truncate_title(long_title)
    assert result.endswith("…")
    assert not result[:-1].endswith(" ")  # 잘린 끝이 단어 중간이 아님
    assert len(result) <= 121  # 120자 + '…'


def test_is_map_worthy_ignores_contact_field_building():
    from core.regex_utils import is_map_worthy

    assert not is_map_worthy("복학 안내 문의: 학사팀(E3)")
    assert is_map_worthy("특강 장소: E11 문의: 학사팀(E3)")


def test_is_map_worthy_recognizes_english_venue_label():
    """2026-10-16, 사용자 지적 — 영어 공지 전수 점검. 실제 메일(KAI-X & GSMSE
    Distinguished Lecture Series)이 "◎ Venue: L104, KAIST Munji Campus"라는
    장소 신호가 있었는데도 한글 라벨("장소"/"위치")만 보던 _LOCATION_RE에
    안 걸려서 is_map_worthy가 False였음."""
    from core.regex_utils import is_map_worthy

    assert is_map_worthy("Distinguished Lecture Series\nVenue: L104, KAIST Munji Campus")
    assert is_map_worthy("Seminar\nLocation: E11")


def test_extract_location_raw_recognizes_english_labels():
    """is_map_worthy 판정만 영문을 알고 실제 값 추출(_LOCATION_FIELD_RE)은
    몰라서 location_raw가 None으로 남는 반쪽 수정이 될 뻔했던 지점(위 테스트와
    같은 날 발견) — 둘 다 고쳤는지 확인."""
    from core.regex_utils import extract_location_raw

    assert extract_location_raw("Venue: L104, KAIST Munji Campus") == "L104, KAIST Munji Campus"
    assert extract_location_raw("Location: E11 Auditorium") == "E11 Auditorium"


def test_extract_title_skips_greeting_line():
    from core.regex_utils import extract_title

    assert extract_title("안녕하세요, KAMF입니다.\n나태주 시인 초청 강연\n") == "나태주 시인 초청 강연"


def test_is_map_worthy_rejects_admin_notices_seen_on_public_boards():
    """2026-10-02 공개 게시판 실측: "온라인 신청" + 2글자 약칭("전자"금융/"신학"기) 부분 매치로 행정 공지가 통과했음."""
    from core.regex_utils import is_map_worthy

    assert not is_map_worthy("2026학년도 가을학기 복학 안내 학사시스템에서 온라인 신청 요함 전자금융 서비스 이용")
    assert not is_map_worthy("신학기 등록금 납부 안내 thkim@kaist.ac.kr")
    assert not is_map_worthy("장영신학생회관 증축공사 공사감독자 배치기준(안) 공고")
    assert is_map_worthy("2025 상반기 KAIST 창업인 동반성장 Fair 개최 (5.26-27, KI빌딩 1층)")


def test_is_map_worthy_recognizes_session_keyword():
    """2026-10-16, 사용자 제보 — 실제 Dooray 메일 "Chemistry Innovation Day 2026"
    (Merck 주최)이 mapit-failed로 걸러짐. "Keynote 세션"·"KAIST 세션"처럼 "세션"
    으로만 행사를 설명해서 _EVENT_RE에 걸리는 키워드가 하나도 없었음(장소
    신호 "KI Building"·"장소:"는 있었는데 _EVENT_RE가 먼저 막음)."""
    from core.regex_utils import is_map_worthy

    assert is_map_worthy(
        "Chemistry Innovation Day 2026\n장소: KAIST, KI Building 서남표 Fusion Hall\n"
        "ㅇ 프로그램\n  - Keynote 세션\n  - KAIST 세션"
    )


def test_dotted_date_without_year_allows_space_after_dot():
    """2026-10-17, 한밭대 3차 검증 준비 중 실제 공지 샘플("참여일자 : 11. 3.(화)")
    로 재현 — 점 뒤에 공백이 있으면 아예 안 걸려서 날짜를 못 찾고 메일 전체가
    버려졌었음. "11.3."처럼 공백 없는 표기(기존 동작)도 그대로 돼야 함."""
    assert extract_event_dates("참여일자 : 11. 3.(화) 오후 2시") == [date(THIS_YEAR, 11, 3)]
    assert extract_event_dates("11.3. 오후 2시") == [date(THIS_YEAR, 11, 3)]


# ──────────────────────────────────────────────────────────────
# 식사·간식 제공 (F21 자동화 몫, 2026-10-25)
# ──────────────────────────────────────────────────────────────

def test_extract_food_meal_keyword():
    food, note = extract_food("도시락이 제공됩니다. 선착순 30명 사전 신청.")
    assert food == "식사"
    assert "선착순 30명 사전 신청" in note


def test_extract_food_snack_keyword_without_note():
    assert extract_food("간식(음료)이 준비되어 있습니다.") == ("간식", None)


def test_extract_food_meal_takes_priority_over_snack():
    assert extract_food("점심 제공되며 커피도 준비됩니다.")[0] == "식사"


def test_extract_food_place_or_after_is_not_provision():
    """'식사 장소'/'식사 후'처럼 제공이 아닌 말은 bare '식사'가 키워드에 없어서
    걸리지 않아야 함."""
    assert extract_food("식사 장소는 본관 식당입니다. 식사 후 세미나 시작.") == (None, None)


def test_extract_food_note_stays_within_max_len():
    """키워드 앞뒤 고정 폭만 떼어오므로 라벨이 줄바꿈 없이 쭉 이어진 공지에서도
    80자를 넘지 않아야 함(2026-10-25, 백필 중 STAR-MOOC 공지로 발견한 문제의
    회귀 방지 — 수정 전엔 다음 줄바꿈/마침표까지 통째로 잡혀 상관없는 라벨까지
    같이 묶여 나왔음)."""
    long_note = "사전 신청" + "가" * 100
    food, note = extract_food(f"떡과 커피가 준비됩니다. {long_note}")
    assert food == "간식"
    assert len(note) <= 80
