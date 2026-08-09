"""
core/schema.py
Map-It — 마커/이벤트 공통 데이터 스키마

extractor_regex.py, extractor_claude.py 둘 다 이 Event 모델로 결과를 반환한다.
(PRD 3-1 "렌더링 엔진 역산 설계" — 렌더링 엔진이 필요한 필드를 먼저 정의하고,
파서는 그 계약을 채우기만 하면 되도록 설계)
"""

from typing import Optional
from pydantic import BaseModel


class Event(BaseModel):
    title: str
    date_start: str                    # YYYY-MM-DD
    date_end: Optional[str] = None     # None이면 date_start와 동일한 것으로 취급
    time_start: Optional[str] = None   # HH:MM (24h)
    time_end: Optional[str] = None     # HH:MM (24h)
    is_multiday: bool = False

    building_code: Optional[str] = None   # 예: E3-2, N4, W8
    building_name: Optional[str] = None   # 예: 정보전자공학동
    room: Optional[str] = None            # 예: "2201호 (우리별세미나실)", "#1501", "4층 1433호"
    location_raw: Optional[str] = None    # 원문 그대로

    location_changed: bool = False        # ★장소변경★ 류 플래그 감지 시 True
    summary: Optional[str] = None

    # geocoder.py가 채워 넣는 필드 (추출 단계에서는 비어 있음)
    lat: Optional[float] = None
    lng: Optional[float] = None
    geocode_source: Optional[str] = None  # "osm_entrance" | "osm_centroid" | "manual" 등


class EventList(BaseModel):
    events: list[Event]
