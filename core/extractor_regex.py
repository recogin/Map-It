"""
core/extractor_regex.py
Map-It — 정규식 기반 엔티티 추출기 (Claude API 미사용)

⚠ 1차 버전 — 지금은 mapit-test/fetch_notices.py에 있던 날짜/건물코드 정규식만
재사용해서 "제목 1줄 + 날짜 1개 + 건물코드"까지만 채운다.

TODO (Day 3):
  - room/호실 추출: "#1501", "2201호", "4층 1433호" 같은 다양한 표기 패턴 추가
    (참고: mapit-test/parsed_weekly_events.json 에 실제 사례 있음)
  - date_start/date_end 범위 파싱 ("5.11-15", "5/12~5/13" 등 → is_multiday=True)
  - 여러 건물/여러 행사가 한 텍스트에 섞여 있을 때 분리
  - location_changed 감지 시 old_room → new_room 매핑까지 (regex_utils에 플래그
    감지는 이미 있음, 여기서는 아직 안 씀)

정규식이라 Claude 파서보다 정확도는 떨어짐 — NFR 목표치(90%대)는 못 채울 수 있음.
그래도 파이프라인 전체가 실제로 동작하게 하는 게 이번 스프린트의 목표.
"""

from .regex_utils import extract_building_code, extract_event_dates, has_location_changed_flag
from .schema import Event


def extract_events_regex(text: str) -> list[Event]:
    if not text or not text.strip():
        return []

    dates = extract_event_dates(text)
    if not dates:
        # 날짜를 못 찾으면 지도에 올릴 수 없음 (렌더링 엔진 필수 필드: date_start)
        return []

    building_code = extract_building_code(text)
    location_changed = has_location_changed_flag(text)

    # 아주 단순한 제목 추출: 첫 줄(또는 첫 문장) 앞부분을 title로 사용.
    # Day 3에서 "제목 파싱 필수" 케이스(PRD 3-4 검증 결과) 반영해서 다듬을 예정.
    first_line = text.strip().splitlines()[0].strip()
    title = first_line[:80] if first_line else "제목 미상"

    return [
        Event(
            title=title,
            date_start=str(dates[0]),
            date_end=str(dates[-1]) if len(dates) > 1 else None,
            is_multiday=len(dates) > 1,
            building_code=building_code,
            location_raw=None,   # Day 3에서 room 추출과 함께 채움
            location_changed=location_changed,
        )
    ]
