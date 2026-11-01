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

from datetime import datetime, timedelta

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
        else:
            # title+date_start fallback은 source_url이 "없을 때"만 — source_url이
            # 있는데 그 값으로 못 찾았으면 진짜 새 마커인 것으로 봐야 한다. 둘 다
            # 시도하면, 같은 제목·같은 날짜인 서로 다른 행사(예: 장소 2곳짜리
            # 행사를 마커 2개로 나눠 올릴 때, source_url만 다르게 줬는데도)가
            # 두 번째 호출에서 첫 번째 마커를 찾아서 덮어써버림(2026-11-01,
            # scripts/push_dept_info_sessions.py에서 실제로 재현 — 항공우주공학과
            # 2곳이 마커 1개로 합쳐짐).
            record = (
                session.query(MarkerRecord)
                .filter_by(title=event.title, date_start=event.date_start)
                .first()
            )
        if record is None:
            record = MarkerRecord()
            session.add(record)

        # Event와 MarkerRecord는 id를 빼면 필드명이 1:1로 대응(§schema.py 주석)이라
        # 그대로 복사만 하면 된다 — 하나씩 나열하는 대신 Event 쪽 필드를 그대로 돈다.
        for field, value in event.model_dump(exclude={"id"}).items():
            setattr(record, field, value)
        record.expires_at = expires_at

        session.commit()
        session.refresh(record)
        return record.id


def _record_to_event(record: MarkerRecord) -> Event:
    # MarkerRecord의 여분 컬럼(expires_at 등)은 Event에 없는 필드라 자동으로
    # 무시된다 — pydantic의 ORM 연동 기능(from_attributes)이 정확히 이 매핑을
    # 위해 있는 것이라 손으로 필드를 나열할 필요가 없다.
    return Event.model_validate(record, from_attributes=True)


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


PURGE_GRACE_DAYS = 5
# D1(배포)은 만료 3일 후 삭제하기로 정함(백엔드 세션 담당) — 로컬은 디버깅
# 여유를 더 두려고 5일로 정함(2026-09-30).


def purge_expired_markers(now: datetime | None = None, grace_days: int = PURGE_GRACE_DAYS) -> int:
    """
    만료 후 grace_days일이 지난(expires_at <= now - grace_days) 마커를 로컬
    markers.db에서 물리적으로 삭제하고 삭제한 건수를 반환한다.

    get_active_markers()는 조회 시점에 걸러내기만 할 뿐 행을 안 지우므로
    테이블이 무한히 쌓인다 — 2026-09-30, Dooray 수집 오탐(id=14) 수동 삭제 후
    필요성 확인. 만료 즉시가 아니라 유예를 두는 건 "방금 끝난 행사가 지도에서
    갑자기 사라졌나" 헷갈릴 때 markers.db를 들여다볼 여유를 남기기 위함(D1도
    같은 이유로 3일 유예 — 배포 쪽은 Worker/Cloudflare 영역이라 이 함수가 안
    건드림, 이 함수는 로컬 파이프라인용 markers.db만 다룬다).
    """
    init_db()
    now = now or datetime.now()
    cutoff = now - timedelta(days=grace_days)
    with SessionLocal() as session:
        deleted = (
            session.query(MarkerRecord)
            .filter(MarkerRecord.expires_at <= cutoff)
            .delete(synchronize_session=False)
        )
        session.commit()
        return deleted
