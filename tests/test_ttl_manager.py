"""
tests/test_ttl_manager.py
Map-It — core/ttl_manager.py TTL/멀티데이 만료 판정 + upsert 테스트

is_expired()의 7케이스는 Day 9에서 손으로 검증했던 것 그대로 이식 (기준 시각을
2026-08-26 12:00으로 고정해서 테스트 실행일과 무관하게 결정론적으로 만듦).
save_event/get_active_markers는 conftest.py가 격리해준 임시 SQLite에 대해서만
동작하므로 실제 maps/kaist/markers.db에는 영향이 없다.
"""

from datetime import datetime

from core.db import MarkerRecord, SessionLocal
from core.schema import Event
from core.ttl_manager import get_active_markers, is_expired, purge_expired_markers, save_event

NOW = datetime(2026, 8, 26, 12, 0)


def _event(**overrides) -> Event:
    base = dict(title="테스트 행사", date_start="2026-08-26")
    base.update(overrides)
    return Event(**base)


# ──────────────────────────────────────────────────────────────
# is_expired — 7케이스
# ──────────────────────────────────────────────────────────────

def test_multiday_in_progress_is_active():
    event = _event(date_start="2026-08-20", date_end="2026-08-30")
    assert is_expired(event, now=NOW) is False


def test_multiday_ends_today_time_not_yet_passed_is_active():
    event = _event(date_start="2026-08-20", date_end="2026-08-26", time_end="13:00")
    assert is_expired(event, now=NOW) is False


def test_multiday_ends_today_time_just_passed_is_expired():
    event = _event(date_start="2026-08-20", date_end="2026-08-26", time_end="09:00")
    assert is_expired(event, now=NOW) is True


def test_multiday_long_past_is_expired():
    event = _event(date_start="2026-08-01", date_end="2026-08-03")
    assert is_expired(event, now=NOW) is True


def test_single_day_future_is_active():
    event = _event(date_start="2026-09-01")
    assert is_expired(event, now=NOW) is False


def test_single_day_today_time_end_not_yet_passed_is_active():
    event = _event(date_start="2026-08-26", time_end="18:00")
    assert is_expired(event, now=NOW) is False


def test_single_day_today_time_end_already_passed_is_expired():
    event = _event(date_start="2026-08-26", time_end="09:00")
    assert is_expired(event, now=NOW) is True


# ──────────────────────────────────────────────────────────────
# save_event / get_active_markers — upsert + 활성 필터링
# ──────────────────────────────────────────────────────────────

def test_save_event_then_get_active_markers_roundtrip():
    event = _event(title="활성 행사", date_start="2099-01-01", source_url="https://example.com/a")
    save_event(event)
    active = get_active_markers()
    assert any(m.title == "활성 행사" for m in active)


def test_expired_event_not_in_active_markers():
    event = _event(
        title="만료된 행사",
        date_start="2000-01-01",
        time_end="00:00",
        source_url="https://example.com/b",
    )
    save_event(event)
    active = get_active_markers()
    assert not any(m.title == "만료된 행사" for m in active)


def test_save_event_upserts_by_source_url_not_duplicating():
    url = "https://example.com/c"
    id1 = save_event(_event(title="원본 제목", date_start="2099-01-01", source_url=url))
    id2 = save_event(_event(title="수정된 제목", date_start="2099-01-02", source_url=url))
    assert id1 == id2

    active = get_active_markers()
    matching = [m for m in active if m.source_url == url]
    assert len(matching) == 1
    assert matching[0].title == "수정된 제목"


# ──────────────────────────────────────────────────────────────
# purge_expired_markers
# ──────────────────────────────────────────────────────────────

def test_purge_expired_markers_deletes_only_past_the_grace_period():
    save_event(_event(
        title="오래전 종료", date_start="2000-01-01", time_end="00:00",
        source_url="https://example.com/long-expired",
    ))
    save_event(_event(
        title="방금 종료", date_start="2099-01-01", time_end="00:00",
        source_url="https://example.com/just-expired",
    ))
    save_event(_event(
        title="예정된 행사", date_start="2099-01-02",
        source_url="https://example.com/active",
    ))

    # "방금 종료"는 2099-01-01 00:00에 만료 — 유예 5일 기준으로 그 다음날은
    # 아직 유예 기간 안(안 지워짐), 6일 뒤는 유예 지남(지워짐).
    just_within_grace = datetime(2099, 1, 2)
    deleted = purge_expired_markers(now=just_within_grace)
    assert deleted == 1  # "오래전 종료"만

    past_grace = datetime(2099, 1, 7)
    deleted = purge_expired_markers(now=past_grace)
    assert deleted == 1  # 이제 "방금 종료"도

    with SessionLocal() as session:
        titles = [r.title for r in session.query(MarkerRecord).all()]
    assert titles == ["예정된 행사"]
