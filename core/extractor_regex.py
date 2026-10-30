"""
core/extractor_regex.py
Map-It — 정규식 기반 엔티티 추출기 (Claude API 미사용)

Day 3에서 채운 것: 날짜(연도 이어받기 포함 범위 파싱), 시간(time_start/time_end),
room/호실(다양한 표기 패턴), location_raw("장소:" 라벨 값), building_code를
buildings.json과 대조해 정식 코드+건물명으로 정규화(resolve_building)까지.
parsed_weekly_events.json 골든 데이터 9건 + 실제 공지로 검증함.

Day 4에서 채운 것: building_code를 geocode_building_code()에 넘겨서 lat/lng/
geocode_source까지 한 번에 채움 (entrance 우선, centroid fallback — Day 2에서
이미 구현된 우선순위 그대로 재사용). source_url 파라미터로 크롤러가 원본 공지
링크를 넘기면 Event.source_url에 실어서 ttl_manager의 중복 저장 방지 키로 씀.

아직 안 한 것 (다음에 필요하면):
  - 여러 건물/여러 행사가 한 텍스트에 섞여 있을 때 분리 (지금은 텍스트당 이벤트 1개로 취급)
  - location_changed 감지 시 old_room → new_room 매핑까지 (regex_utils에 플래그
    감지는 있고 이 값 자체는 Event.location_changed로 채워지지만, 변경 전/후
    room을 각각 분리해서 추출하는 건 아직 안 함 — 실제 "★장소변경★" 예시 문구를
    아직 못 구해서 패턴을 추측으로 짜지 않기로 함)

정규식이라 Claude 파서보다 정확도는 떨어짐 — NFR 목표치(90%대)는 못 채울 수 있음.
정규식 실패 건만 Claude로 재시도하는 fallback이 계획돼 있음(docs/IMPLEMENTATION.md §4-3).
"""

from .geocoder import geocode_building_code, resolve_building
from .regex_utils import (
    extract_building_code,
    extract_event_dates,
    extract_event_time,
    extract_location_raw,
    extract_period_raw,
    extract_room,
    extract_title,
    has_location_changed_flag,
    strip_affected_space_fields,
    strip_contact_fields,
)
from .schema import Event


def extract_events_regex(text: str, source_url: str | None = None, image_url: str | None = None) -> list[Event]:
    if not text or not text.strip():
        return []

    # "기간:" 라벨이 있으면 그 필드 안에서만 날짜를 찾는다. 텍스트 전체에서 찾으면
    # 본문에 언급된 "다른 관련 행사의 날짜"(예: "이 세미나 안내문 안에 또 다른
    # 5월 6일 행사도 같이 소개" 하는 경우)까지 같이 주워서 실제론 하루짜리 행사인데
    # 몇 주짜리 범위로 잘못 합쳐지는 문제가 실제 공지에서 발견됨. "기간:" 라벨이
    # 없는 글(예: 알림사항 게시판처럼 구조화 필드가 없는 공지)에 한해서만 텍스트
    # 전체를 훑는 기존 방식으로 폴백한다.
    period_raw = extract_period_raw(text)
    dates = extract_event_dates(period_raw) if period_raw else extract_event_dates(text)
    if not dates:
        # 날짜를 못 찾으면 지도에 올릴 수 없음 (렌더링 엔진 필수 필드: date_start)
        return []

    # _BUILDING_RE는 "E3-2" 같은 정식 코드뿐 아니라 "KI 빌딩"/"창의학습관"처럼
    # 코드가 아닌 이름도 그대로 뽑아낼 때가 있어서, buildings.json과 대조해서
    # 정식 코드로 정규화하고 표시용 이름도 같이 얻는다 (resolve_building).
    # "장소:" 라벨 값에서 먼저 찾고, 없으면 문의처 필드를 뺀 본문에서 찾는다 —
    # 코드가 이름보다 우선이라, "장소: 창의학습관 / 문의: 전산학부(E3-1)"이면
    # 본문 전체 검색은 문의처의 E3-1을 집어버림.
    location_raw = extract_location_raw(text)
    raw_building = (location_raw and extract_building_code(location_raw)) or extract_building_code(
        strip_contact_fields(text)
    )
    building_code, building_name = resolve_building(raw_building) if raw_building else (None, None)

    # building_code가 있으면 Building Dictionary(buildings.json)에서 좌표를 바로
    # 붙인다. entrance 노드가 있으면 그걸 우선, 없으면 centroid로 fallback —
    # geocode_building_code()가 이미 그 순서로 되어 있음 (Day 2). Kakao API 키
    # 없이도 여기까지 좌표가 채워진다.
    geo = geocode_building_code(building_code) if building_code else None
    lat = geo["lat"] if geo else None
    lng = geo["lng"] if geo else None
    geocode_source = geo["source"] if geo else None

    location_changed = has_location_changed_flag(text)
    time_start, time_end = extract_event_time(text)

    # "장소:" 라벨이 있으면 그 값 안에서, 없으면 텍스트 전체에서 room을 찾는다.
    # (라벨 값 안에서 찾는 게 더 좁고 정확한 검색 범위라 우선함)
    room = extract_room(location_raw) or extract_room(strip_affected_space_fields(text))

    if not building_code and not location_raw and not room:
        # 장소 정보를 하나도 못 찾으면 지도에 올릴 이유가 없음 — 본 공지의
        # 후속 메일(설문/Q&A 사전접수/리마인드 등)은 날짜는 있어도 장소를
        # 다시 안 적는 경우가 많아서, 그런 메일이 빈 마커로 올라가던 문제를
        # 여기서 막는다(2026-10-02, Dooray 수집에서 id=293으로 발견 — "10/7
        # 동문초청워크숍 Q&A 질문 사전 접수 안내"). 온라인 전용 행사는
        # location_raw에 "온라인 zoom" 같은 값이 남아있어서 안 걸림.
        return []

    title = extract_title(text)

    return [
        Event(
            title=title,
            date_start=str(dates[0]),
            date_end=str(dates[-1]) if len(dates) > 1 else None,
            is_multiday=len(dates) > 1,
            time_start=time_start,
            time_end=time_end,
            building_code=building_code,
            building_name=building_name,
            room=room,
            location_raw=location_raw,
            location_changed=location_changed,
            raw_text=text,
            lat=lat,
            lng=lng,
            geocode_source=geocode_source,
            source_url=source_url,
            image_url=image_url,
        )
    ]
