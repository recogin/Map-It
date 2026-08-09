"""
core/ttl_manager.py
Map-It — TTL(Time-To-Live) 마커 관리

⚠ 스켈레톤만 있는 상태 — Day 4에 구현 예정:
  - SQLite에 Event upsert (source_url 또는 title+date_start를 키로 중복 방지)
  - date_end + time_end 지난 마커는 조회에서 자동 제외 (FR-08)
  - get_active_markers() — 현재 유효한 마커만 반환
  - PRD 3-3의 차등 재확인 주기(7일+: 1일, 3~7일: 12h, 24h 이내: 6h, 당일: 1h)는
    Should-have로 남겨두고, MVP는 조회 시점 필터링으로 단순화할 예정
"""

from datetime import date, datetime

from .schema import Event


def is_expired(event: Event, now: datetime | None = None) -> bool:
    """date_end + time_end가 현재 시각을 지났으면 True."""
    now = now or datetime.now()
    end_date = event.date_end or event.date_start
    end_time = event.time_end or "23:59"
    try:
        end_dt = datetime.strptime(f"{end_date} {end_time}", "%Y-%m-%d %H:%M")
    except ValueError:
        return False
    return now > end_dt


# TODO (Day 4): SQLite 연동
def save_event(event: Event) -> None:
    raise NotImplementedError("Day 4에 구현 예정")


def get_active_markers() -> list[Event]:
    raise NotImplementedError("Day 4에 구현 예정")
