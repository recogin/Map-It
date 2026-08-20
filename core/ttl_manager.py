"""
core/ttl_manager.py
Map-It — TTL(Time-To-Live) 마커 관리

Day 4에서 구현:
  - save_event(): SQLite(core.db)에 Event upsert. source_url이 있으면 그걸로,
    없으면 (title, date_start) 조합으로 기존 마커를 찾아서 있으면 갱신, 없으면
    새로 만든다 (같은 공지를 여러 번 크롤링해도 마커가 중복 생성되지 않게).
  - get_active_markers(): date_end + time_end 지난 마커는 자동 제외하고 반환 (FR-08).
    만료 판단은 저장 시점에 계산해 둔 expires_at 컬럼으로 SQL WHERE절에서 바로 거름
    (조회할 때마다 문자열 파싱 안 해도 되게).
  - PRD 3-3의 차등 재확인 주기(7일+: 1일, 3~7일: 12h, 24h 이내: 6h, 당일: 1h)는
    Should-have로 남겨두고, MVP는 조회 시점 필터링으로 단순화함.
"""

from datetime import datetime

from .db import MarkerRecord, SessionLocal, init_db
from .schema import Event


def _compute_expiry(event: Event) -> datetime:
    """date_end(없으면 date_start) + time_end(없으면 23:59)로 만료 시각을 계산."""
    end_date = event.date_end or event.date_start
    end_time = event.time_end or "23:59"
    return datetime.strptime(f"{end_date} {end_time}", "%Y-%m-%d %H:%M")


def is_expired(event: Event, now: datetime | None = None) -> bool:
    """date_end + time_end가 현재 시각을 지났으면 True."""
    now = now or datetime.now()
    try:
        return now > _compute_expiry(event)
    except ValueError:
        return False


def save_event(event: Event) -> int:
    """
    Event를 마커로 저장(upsert)하고 저장된 마커의 id를 반환한다.
    - source_url이 있으면 그걸로 기존 마커를 찾는다 (가장 신뢰도 높은 키).
    - source_url이 없으면 (title, date_start) 조합으로 찾는다 (수동 입력 등
      source_url이 없는 케이스를 위한 fallback).
    - 둘 다 못 찾으면 새 마커를 만든다.
    """
    init_db()

    try:
        expires_at = _compute_expiry(event)
    except ValueError:
        # Event.date_start는 extractor가 이미 유효한 날짜로 채워서 넘기기 때문에
        # 정상적으로는 여기 안 옴 — 방어적으로 "지금"을 만료 시각으로 잡아서
        # get_active_markers()에서 바로 걸러지게 함 (지도에 이상한 날짜로 안 남게).
        expires_at = datetime.now()

    with SessionLocal() as session:
        record = None
        if event.source_url:
            record = session.query(MarkerRecord).filter_by(source_url=event.source_url).first()
        if record is None:
            record = (
                session.query(MarkerRecord)
                .filter_by(title=event.title, date_start=event.date_start)
                .first()
            )
        if record is None:
            record = MarkerRecord()
            session.add(record)

        record.title = event.title
        record.date_start = event.date_start
        record.date_end = event.date_end
        record.time_start = event.time_start
        record.time_end = event.time_end
        record.is_multiday = event.is_multiday
        record.building_code = event.building_code
        record.building_name = event.building_name
        record.room = event.room
        record.location_raw = event.location_raw
        record.location_changed = event.location_changed
        record.summary = event.summary
        record.lat = event.lat
        record.lng = event.lng
        record.geocode_source = event.geocode_source
        record.source_url = event.source_url
        record.expires_at = expires_at

        session.commit()
        session.refresh(record)
        return record.id


def _record_to_event(record: MarkerRecord) -> Event:
    return Event(
        id=record.id,
        title=record.title,
        date_start=record.date_start,
        date_end=record.date_end,
        time_start=record.time_start,
        time_end=record.time_end,
        is_multiday=record.is_multiday,
        building_code=record.building_code,
        building_name=record.building_name,
        room=record.room,
        location_raw=record.location_raw,
        location_changed=record.location_changed,
        summary=record.summary,
        lat=record.lat,
        lng=record.lng,
        geocode_source=record.geocode_source,
        source_url=record.source_url,
    )


def update_marker_location(
    marker_id: int,
    *,
    building_code: str | None,
    building_name: str | None,
    lat: float,
    lng: float,
    geocode_source: str,
) -> Event | None:
    """
    S4-b(위치 특정 실패 시 수동 입력, Day 8) — 추출기가 building_code/좌표를 못
    채운 마커를 사용자가 직접 건물명을 입력해서 고칠 때 씀 (api/main.py의
    PATCH /markers/{id}가 resolve_building()+geocode_building_code()로 좌표를
    구한 뒤 이 함수로 반영). 마커가 없으면 None을 반환한다.
    """
    init_db()
    with SessionLocal() as session:
        record = session.get(MarkerRecord, marker_id)
        if record is None:
            return None

        record.building_code = building_code
        record.building_name = building_name
        record.lat = lat
        record.lng = lng
        record.geocode_source = geocode_source

        session.commit()
        session.refresh(record)
        return _record_to_event(record)


def get_active_markers(now: datetime | None = None) -> list[Event]:
    """아직 만료되지 않은(expires_at > now) 마커만 Event 리스트로 반환한다."""
    init_db()
    now = now or datetime.now()
    with SessionLocal() as session:
        records = (
            session.query(MarkerRecord)
            .filter(MarkerRecord.expires_at > now)
            .order_by(MarkerRecord.date_start, MarkerRecord.time_start)
            .all()
        )
        return [_record_to_event(r) for r in records]
