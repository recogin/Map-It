"""
tests/test_extractor_regex.py
Map-It — core/extractor_regex.py extract_events_regex() 통합 테스트

regex_utils/geocoder 각 함수의 조합 결과가 최종 Event로 올바르게 합쳐지는지 확인한다.
"""

from core.extractor_regex import extract_events_regex


def test_no_date_found_returns_empty_list():
    """date_start는 렌더링 엔진 필수 필드라 날짜를 못 찾으면 아예 이벤트를 안 만들어야 함."""
    assert extract_events_regex("날짜 정보가 전혀 없는 텍스트입니다.") == []


def test_empty_text_returns_empty_list():
    assert extract_events_regex("") == []
    assert extract_events_regex("   ") == []


def test_no_location_found_returns_empty_list():
    """장소 정보(building_code/location_raw/room)가 하나도 없으면 날짜가 있어도
    마커를 안 만들어야 함 — 본 공지의 후속 메일(설문/Q&A 사전접수 등)이 날짜만
    반복하고 장소는 다시 안 적는 패턴(2026-10-02, Dooray 수집 id=293 "10/7
    동문초청워크숍 Q&A 질문 사전 접수 안내", 장소·시간 전부 null로 생성됐었음)."""
    text = (
        "10/7 동문초청워크숍 Q&A 질문 사전 접수 안내\n"
        "질문 접수 기간: 2026.10.05 ~ 2026.10.07\n"
        "아래 링크로 제출해주세요."
    )
    assert extract_events_regex(text) == []


def test_overlong_location_field_is_rejected():
    """2026-10-12, map-it-c8 보고 — id=332 "몰입캠프 겨울학기 모집": 개행·"□"
    없이 이어진 HTML이라 "장소:" 뒤에 참가비·노트북 사양 안내 문단이 그대로
    캡처돼서(실제 장소 아님), building_code/room이 둘 다 없어도 location_raw가
    비어있지 않다는 이유로 가드를 통과해 좌표 없는 빈 마커가 생성됐었음."""
    text = (
        "몰입캠프 겨울학기 모집\n"
        "모집 기간: 2026.10.01 ~ 2026.10.15\n"
        "장소 : 참가비는 전액 무료이며 참가자는 개인 노트북(8GB 이상 RAM, "
        "SSD 256GB 이상 권장)을 반드시 준비해야 합니다 자세한 사항은 아래 "
        "신청서를 참고하세요\n"
    )
    assert extract_events_regex(text) == []


def test_structured_notice_fills_all_fields():
    text = (
        "Event Title: KAIST 캠퍼스 세미나\n"
        "□ 기간 : 2026.09.10 14:00:00 ~ 2026.09.10 16:00:00\n"
        "□ 장소 : E11 1층 로비\n"
    )
    events = extract_events_regex(text, source_url="https://example.com/notice/1")
    assert len(events) == 1

    event = events[0]
    assert event.title == "KAIST 캠퍼스 세미나"
    assert event.date_start == "2026-09-10"
    assert event.date_end is None
    assert event.is_multiday is False
    assert event.time_start == "14:00"
    assert event.time_end == "16:00"
    assert event.building_code == "E11"
    assert event.building_name is not None
    assert event.lat is not None and event.lng is not None
    assert event.geocode_source == "osm_entrance"
    assert event.source_url == "https://example.com/notice/1"
    assert event.raw_text == text  # 2026-10-12, LLM 분류/요약(enrich_categories.py)용 원문 보존


def test_affected_space_list_is_not_mistaken_for_room():
    """2026-10-30 포탈 시설 공사 공지 OCR 검증 — "국제교류관(영빈관) 빗물저류조
    설치 공사": "장소:" 라벨 없이, 공사로 냉방이 중단되는 사무실 목록("대상공간:")만
    있는 글에서 그 목록 속 "제1회의실"이 room으로 잘못 뽑혔었음."""
    text = (
        "[공사안내] 국제교류관(영빈관) 빗물저류조 설치 공사\n"
        "일 정 : 2026년 10월 3일(토) ~ 10월 5일(월)\n"
        "실외기 이전 작업에 따른 행정동 1-25 일부 공간 냉방 일시 중단\n"
        "대상공간 : 홍보실, 제1회의실 및 조정실, 기자실, 로비, 연구부총장실\n"
    )
    events = extract_events_regex(text)
    assert events == []


def test_multiday_range_sets_date_end_and_is_multiday():
    text = "제목: 학술 컨퍼런스\n기간: 2026.10.01(목)~10.03(토)\n장소: E11"
    events = extract_events_regex(text)
    assert len(events) == 1
    event = events[0]
    assert event.date_start == "2026-10-01"
    assert event.date_end == "2026-10-03"
    assert event.is_multiday is True


def test_period_label_scopes_date_search_to_that_field():
    """
    '기간:' 라벨이 있으면 그 필드 안에서만 날짜를 찾아야 함 — 본문에 등장하는
    다른 행사의 날짜(예: 5월 6일)까지 같이 주워서 범위가 잘못 넓어지면 안 됨.
    """
    text = (
        "제목: 세미나 안내\n"
        "기간: 2026.09.10\n"
        "본문: 지난 5월 6일 열렸던 행사와 이어지는 후속 세미나입니다.\n"
        "장소: E11"
    )
    events = extract_events_regex(text)
    assert len(events) == 1
    event = events[0]
    assert event.date_start == "2026-09-10"
    assert event.date_end is None
    assert event.is_multiday is False


def test_location_changed_flag_detected():
    text = "제목: 세미나\n기간: 2026.09.10\n★장소변경★ E11로 변경되었습니다."
    events = extract_events_regex(text)
    assert events[0].location_changed is True


def test_no_building_mentioned_leaves_location_fields_empty():
    """건물 코드/이름 패턴에 전혀 안 걸리는 텍스트는 좌표 없이 이벤트만 생성돼야 함."""
    text = "제목: 동아리 행사\n기간: 2026.09.10\n장소: 온라인으로 진행"
    events = extract_events_regex(text)
    event = events[0]
    assert event.building_code is None
    assert event.lat is None and event.lng is None


def test_contact_field_building_does_not_create_event():
    """문의처 주소의 건물코드("문의: 학사팀(E3)")를 행사 장소로 집으면 안 되고,
    장소 정보가 아예 없으면 마커 자체를 안 만들어야 함 — 2026-09-02에 발견된
    "복학 안내" 오탐(이슈 #9)이 2026-10-02 장소-필수 가드로 완전히 막힘."""
    text = (
        "2026학년도 가을학기 복학 안내\n"
        "복학 신청 기간: 2026.09.10\n"
        "문의: 학사팀(E3) 042-350-0000\n"
    )
    assert extract_events_regex(text) == []


def test_location_field_wins_over_contact_code():
    """코드가 이름보다 우선이라, 장소 필드를 먼저 보지 않으면 문의처 코드가 이김."""
    text = (
        "Event Title: 특강\n"
        "□ 기간 : 2026.09.10 14:00:00 ~ 2026.09.10 16:00:00\n"
        "□ 장소 : 창의학습관 1층\n"
        "□ 문의 : 전산학부(E3-1)\n"
    )
    events = extract_events_regex(text)
    assert events[0].building_code == "E11"
