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
    # DB에 저장된 후에만 채워짐 (ttl_manager.save_event가 반환하는 markers.id).
    # 추출 단계에서 막 만들어진 Event에는 없음 — API 응답에서 프론트가 마커를
    # 구분/클릭할 때 쓰는 키로 필요해서 Day 5에 추가.
    id: Optional[int] = None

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

    # 크롤러가 채워 넣는 필드 — 원본 공지 링크. ttl_manager가 중복 저장 방지용
    # 유니크 키로 씀 (같은 공지를 여러 번 크롤링해도 마커가 중복 생성되지 않게).
    source_url: Optional[str] = None

    # 행사 사진/포스터 URL (프론트 요청 2026-09-23 — 없으면 사진 없는 레이아웃으로
    # fallback). 2026-10-02 계약에만 먼저 추가: 채우는 소스가 아직 없고, 로컬
    # MarkerRecord(core/db.py)·D1(deploy/schema.sql)·Worker 응답엔 아직 컬럼이
    # 없음 — save_event()의 setattr 복사는 이 필드를 조용히 버린다.
    image_url: Optional[str] = None

    # 추출기에 입력으로 들어간 원본 공지 본문(합성 텍스트 포함) 그대로.
    # source_url이 없는 소스(포털 세미나 — 상세 패널이 URL 없는 SPA, Dooray 메일)는
    # 나중에 원문을 다시 못 가져오므로, 추출 시점에 본문을 같이 저장해둬야
    # scripts/enrich_categories.py(LLM 분류/요약, 2026-10-12)가 쓸 수 있음.
    raw_text: Optional[str] = None


class EventList(BaseModel):
    events: list[Event]
