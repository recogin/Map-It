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
    extract_location_raw,
    extract_room,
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


def test_korean_colon_time_range_pm():
    """2026-12-02, production id=797 재현 — '오후 4:00-5:00'("시" 단어 없음)이
    "오후"를 못 읽는 bare 범위에 먼저 걸려 04:00~05:00으로 저장되던 버그."""
    assert extract_event_time("일시: 12월 9일(수), 오후 4:00-5:00") == ("16:00", "17:00")


def test_korean_colon_time_range_trailing_ampm_omitted():
    assert extract_event_time("오후 2:00~4:00 진행") == ("14:00", "16:00")


def test_korean_colon_time_single():
    assert extract_event_time("오후 4:00에 시작") == ("16:00", None)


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


def test_is_map_worthy_recognizes_colloquium_alt_spelling():
    """2026-12-02, 인문사회융합과학대학 12월 행사 안내 포스터 재현 — "콜로키움"만
    있던 _EVENT_RE에 흔히 쓰는 표기 "콜로퀴움"이 없어서 콜로키움류 공지가 통째로
    걸러질 뻔함(이 포스터는 라벨에 "행사" 단어가 따로 있어서 실제로는 안 걸렸지만,
    "콜로퀴움" 제목 한 줄만 있는 공지라면 걸러졌을 조합)."""
    from core.regex_utils import is_map_worthy

    assert is_map_worthy("콜로퀴움: 좋은 삶을 위한 기술\n장소: N4동 1433호")


def test_is_map_worthy_rejects_newsletter_even_with_real_event_mentioned_inside():
    """2026-10-30 실사례 — "KAIST 우주연구원 뉴스레터 2026-10월호": 본문에 실제
    세미나 소개(건물명 포함)가 섞여 있어서 기존 로직이 통과시켰고, 흩어진 날짜들의
    최소~최대로 9/14~12/2 거의 3개월짜리 "행사"가 잘못 저장됨
    (logs/pipeline.jsonl 2026-10-16T06:58:15 항목, 사용자가 사이트에서 직접 삭제).
    제목에 "뉴스레터"가 있으면 본문에 실제 행사 신호가 있어도 무조건 제외해야 함."""
    from core.regex_utils import is_map_worthy

    text = (
        "KAIST 우주연구원 뉴스레터 2026-10월호 (1)\n"
        "이번 호에서는 다가오는 세미나를 소개합니다.\n"
        "장소: 항공우주공학동(N7-2)\n"
        "일시: 2026.09.14 ~ 2026.12.02"
    )
    assert not is_map_worthy(text)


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


# ──────────────────────────────────────────────────────────────
# 날짜/시간 정확도 회귀 — 2026-10-25, 사용자 제보 "최근 정확도 떨어진다"
# (KAIST Dooray 메일 10건 실사례로 재현, 9건 수정 — 나머지 1건은 한 메일에
# 서로 다른 두 행사가 같이 있는 구조적 문제라 규칙만으로는 못 고침)
# ──────────────────────────────────────────────────────────────

def test_english_weekday_abbrev_in_range_paren_is_recognized():
    """#377 KAIST 줄기세포연구센터 심포지엄 — "2026. 10. 29 (Thu) - 10. 30
    (Fri)"처럼 요일이 한글이 아니라 영문 약어면 범위 패턴이 안 걸려서 뒤쪽
    날짜(10/30)가 통째로 누락되던 문제."""
    dates = extract_event_dates("Date: 2026. 10. 29 (Thu) - 10. 30 (Fri)")
    assert dates == [date(2026, 10, 29), date(2026, 10, 30)]


def test_english_numeric_deadline_is_stripped():
    """#377 — "Registration deadline:  2026. 10. 25 (Sun)"처럼 Deadline 뒤
    날짜가 영문 월 이름이 아니라 숫자(Y.M.D)면 기존 strip이 안 걸려서 진짜
    행사일과 같이 섞여 가짜 범위가 되던 문제."""
    text = (
        "Date: 2026. 10. 29 (Thu) - 10. 30 (Fri)\n"
        "Registration deadline:  2026. 10. 25 (Sun)\n"
        "Abstract submission deadline:  2026. 10. 22 (Thu)"
    )
    assert extract_event_dates(text) == [date(2026, 10, 29), date(2026, 10, 30)]


def test_dotted_day_before_weekday_paren_in_full_range():
    """#505 메타버스대학원 윈터스쿨 — "2026. 11. 21.(토) ~ 11. 22.(일)"처럼
    날짜 뒤에 마침표가 붙으면(격식체 관례) 범위 패턴이 안 걸려서 뒤쪽 날짜가
    누락되던 문제."""
    dates = extract_event_dates("일시: 2026. 11. 21.(토) ~ 11. 22.(일)")
    assert dates == [date(2026, 11, 21), date(2026, 11, 22)]


def test_upcoming_events_trailer_is_excluded_from_date_scan():
    """#515 KAIST 공연관 리사이틀 — 공지 맨 아래 "Upcoming Events" 란에 적힌
    전혀 다른 공연 두 건의 날짜가 이번 공연 날짜와 같이 섞여 가짜 범위가
    되던 문제."""
    text = (
        "일시 (Date/Time) : 10월 29일 (Thu), 19:30\n"
        "Upcoming Events\n"
        "11/12 (Thu)\n발레 갈라\n11/17 (Tue)\n문지영 피아노 리사이틀"
    )
    assert extract_event_dates(text) == [date(THIS_YEAR, 10, 29)]


def test_parenthetical_until_shorthand_is_stripped():
    """#519 NAVER D2SF 선배 창업가 토크 — 같은 메일에 섞인 "다른 공모전"
    소개 문단의 "(~11/8)"이 날짜로 주워져 진짜 행사일(11/2)과 가짜 범위가
    되던 문제. "(~M/D)"는 거의 항상 마감 표시 관례."""
    text = "일시: 11월 2일(월) 18:00 ~ 20:30\n기술창업 공모전 (~11/8)"
    assert extract_event_dates(text) == [date(THIS_YEAR, 11, 2)]


def test_english_registration_by_sentence_is_stripped():
    """#405 KAIST 심포지엄 — "Deadline" 단어 없이 "complete their
    registration by Friday, October 23, 2026"처럼 평서문에 녹아있는 마감일
    표기도 있음. 앞의 Deadline 라벨 strip만으론 못 잡아서 진짜 행사일
    (10/30)과 가짜 범위가 되던 문제."""
    text = (
        "Date: Friday, October 30, 2026\n"
        "Lunch will be provided exclusively to participants who complete "
        "their registration by Friday, October 23, 2026."
    )
    assert extract_event_dates(text) == [date(2026, 10, 30)]


def test_bare_single_time_with_no_label_or_separator():
    """#402 KAIST 포용성위원회 영화 상영 — "10월 28일 (수요일) 16:00장소:..."
    처럼 라벨·범위·오전오후·AM/PM 전부 없는 단일 시각은 끝까지 못 찾고
    버려지던 문제."""
    assert extract_event_time("날짜: 10월 28일 (수요일) 16:00장소: 학술문화관") == ("16:00", None)


def test_bare_korean_hour_range_without_ampm():
    """#408 경영공학부 URP 설명회 — "16~18시"처럼 오전/오후 표시 없는 bare
    "시" 범위는 못 찾던 문제. 끝쪽 "시"가 필수라 날짜 범위("11~13일")와
    안 헷갈림."""
    assert extract_event_time("일시 및 장소 : 11월 10일(화) 16~18시, 창의학습관 101호") == ("16:00", "18:00")


def test_bare_single_hour_with_buteo_no_colon():
    """#729 창업원 연말 보물찾기 이벤트 — "12시부터 시작!"처럼 콜론·오전오후
    둘 다 없는 단일 시각은 못 찾던 문제. "부터"를 요구해서 "3시간 소요" 같은
    무관한 "시" 언급과는 안 걸림."""
    assert extract_event_time("일시: 11월 11일(화) 12시부터 시작! (경품 소진 시 마감)") == ("12:00", None)
    assert extract_event_time("3시간 소요 예정입니다") == (None, None)


def test_korean_time_range_with_buteo_kkaji_connector():
    """#405 KAIST 심포지엄 — "오전 10시 30분부터 오후 2시 30분까지"처럼
    "~"/"-" 없이 "부터"/"까지"로 잇는 범위는 종료 시각을 못 찾던 문제."""
    assert extract_event_time("오전 10시 30분부터 오후 2시 30분까지 심포지엄을 개최합니다.") == ("10:30", "14:30")


def test_en_dash_time_range_is_recognized():
    """#512 KAIST 실패세미나 — "15:00–17:00"처럼 en-dash(–)로 이은 시간
    범위는 날짜 쪽만 지원하고 시간 쪽엔 없어서 못 찾던 문제."""
    assert extract_event_time("일시: 2026년 11월 6일(금) 15:00–17:00") == ("15:00", "17:00")


# ──────────────────────────────────────────────────────────────
# 장소 — 세부 장소(room) 누락 회귀 (2026-10-29, 사용자 제보 "건물만 있고
# 세부 장소가 없는 행사들")
# ──────────────────────────────────────────────────────────────

def test_location_raw_survives_run_on_label_with_next_label_cutoff():
    """#402 KAIST 포용성위원회 — "장소: 학술문화관(E9) 2층 양승택
    오디토리움영화 제목: 딸에 대하여..."처럼 라벨이 줄바꿈 없이 바로
    이어지면 "다음 라벨까지 통째로" 잡혀 80자 제한에 걸려 location_raw
    전체가 None으로 버려지던 문제. 다음 라벨("제목:") 앞까지만 잘라야 함."""
    text = (
        "장소: 학술문화관(E9) 2층 양승택 오디토리움영화 제목: 딸에 대하여 "
        "(Concerning My Daughter) (2024년, 105분) 영화 상영 후 감독과의 대화 (이미랑 감독)"
    )
    loc = extract_location_raw(text)
    assert loc is not None
    assert "학술문화관(E9) 2층 양승택 오디토리움" in loc
    assert "딸에 대하여" not in loc


def test_extract_room_ignores_building_number_and_subway_line():
    # 2026-12-07 골드셋(public-infosession-001): "서울캠퍼스 1호관 대강당"에서 '1호'를 호실로 잡던 버그
    assert extract_room("KAIST 서울캠퍼스 1호관 대강당") == "대강당"
    assert extract_room("지하철 1호선 역에서 도보 5분, 201호") == "201호"


def test_extract_room_english_rm_label():
    """#523 KAI-X Chemistry — "Rm 3130"처럼 영문 "Rm" 라벨은 "Room #103"
    패턴만 지원하던 기존 정규식이 못 찾던 문제."""
    assert extract_room("Natural Science Bldg (E6-4), Rm 3130, KAIST") == "Rm 3130"


def test_extract_room_auditorium_with_floor():
    """#512 KAIST 실패세미나 — "2층 양승택오디토리움"처럼 "오디토리움"으로
    끝나는 이름 있는 방은 기존 (공간|복도|홀|실) 접미사 목록에 없어서
    못 찾던 문제."""
    assert extract_room("KAIST 대전 본원 학술문화관(E9) 2층 양승택오디토리움") == "2층 양승택오디토리움"


def test_extract_room_named_hall_with_hyphenated_name():
    """#377 KAIST 줄기세포연구센터 — "Jeong Geun-mo Conference Hall"처럼
    이름에 하이픈이 있는 named Hall은 "Matrix Hall" 하나만 하드코딩돼 있던
    기존 패턴이 못 찾았고, 일반화한 뒤에도 하이픈이 허용 문자 집합에 없어서
    "Geun-mo" 중간에서 끊겨 "mo Conference Hall"처럼 앞부분이 잘리던 문제."""
    assert extract_room("KAIST Jeong Geun-mo Conference Hall (E9, 5F)") == "KAIST Jeong Geun-mo Conference Hall"


def test_extract_room_named_hall_generic():
    """#421 Merck Chemistry Innovation Day — "서남표 Fusion Hall"처럼
    "Matrix Hall" 외의 이름 있는 Hall은 못 찾던 문제."""
    assert extract_room("KAIST, KI Building 서남표 Fusion Hall (대전)") == "KI Building 서남표 Fusion Hall"


def test_strip_affected_space_fields_removes_unrelated_room_list():
    """2026-10-30 포탈 시설 공사 공지 OCR 검증 — "대상공간:" 목록(공사로 냉방이
    중단되는 사무실들)이 실제 행사 장소로 오인되던 문제. 라벨 자체를 지우면
    extract_room()이 거기서 "회의실"을 못 집어야 함."""
    from core.regex_utils import strip_affected_space_fields

    text = "대상공간 : 홍보실, 제1회의실 및 조정실, 기자실, 로비, 연구부총장실"
    stripped = strip_affected_space_fields(text)
    assert extract_room(stripped) is None


def test_extract_room_named_hall_without_floor_prefix():
    """2026-11-01 학과설명회 데이터 — "터만홀"/"퓨전홀"처럼 층 표기 없이 단독으로
    쓰인 한글 "홀" 이름은 못 찾던 문제(기존엔 "N층 OO홀" 패턴이거나 영문
    "Hall"만 지원함). 실사례 8건 중 7건이 이 패턴으로 room이 빈 채 올라갔었음."""
    assert extract_room("창의학습관(E11) 터만홀") == "터만홀"
    assert extract_room("KI빌딩(E4) 퓨전홀, 동측식당(E5) 2층") == "퓨전홀"


def test_extract_room_conference_room_and_av_room_literals():
    """2026-11-01 — "컨퍼런스룸"/"시청각실"도 같은 데이터에서 못 찾던 문제."""
    assert extract_room("메타융합관(W13) 컨퍼런스룸") == "컨퍼런스룸"
    assert extract_room("디지털인문사회과학부동(N4) 시청각실") == "시청각실"


def test_korean_registration_deadline_without_label_is_stripped_from_dates():
    """2026-11-01 — "KAI-MUN 모의유엔" 공지 실사례. 한글은 "신청기한:" 같은 라벨 없이도
    "2026년 11월 3일(화)까지 ... 사전등록해 주시기 바랍니다"처럼 날짜가 동사보다 먼저
    나오는 문장으로 마감일을 표현함 — 기존 마감일 제거 패턴(라벨 전제)을 다 피해서
    진짜 행사일(11/4 하루)과 섞여 11/3~11/4 가짜 범위가 됐었음."""
    text = (
        "일시: 2026년 11월 4일(수), 16:00–19:00\n"
        "관람을 희망하시는 분은 2026년 11월 3일(화)까지 아래 링크를 통해 "
        "사전등록해 주시기 바랍니다."
    )
    assert extract_event_dates(text) == [date(2026, 11, 4)]
