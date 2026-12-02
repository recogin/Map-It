"""
tests/test_dedup.py
Map-It — core/dedup.py의 공용 중복 판정(find_duplicate) 테스트. LLM은
가짜로 바꿔서 네트워크 없이 검증한다.
"""

from types import SimpleNamespace

from core.dedup import find_duplicate


def _event(**overrides):
    base = dict(title="원래 제목", date_start="2026-11-11", time_start="16:00",
                building_code="E6-2", location_raw=None)
    base.update(overrides)
    return SimpleNamespace(**base)


def test_title_token_overlap_is_duplicate_without_llm():
    """1단계 — 제목에 특징적인 단어가 겹치면 LLM 없이도 확정 중복."""
    existing = [{"title": "동문초청워크숍 Q&A 사전 접수 안내", "date_start": "2026-11-11"}]
    event = _event(title="동문초청워크숍 안내")
    assert find_duplicate(event, "본문", existing) == existing[0]


def test_generic_colloquium_label_alone_is_not_a_title_match():
    """2026-12-02 재현 — "콜로퀴움"(콜로키움의 흔한 대체 표기)이 _GENERIC_TOKENS에
    없어서, 같은 날짜의 서로 다른 두 콜로키움 행사가 그 단어 하나만 겹친다는
    이유로 중복 처리돼 실제 행사(XR² 멀티모달 콜로퀴움) 하나가 조용히 사라짐
    (인문사회융합과학대학 12월 행사 안내 수동 등록 중 발견, 기존 마커
    "[AI대학 콜로퀴움] Ecological AI for Health and Wellness"와 충돌)."""
    existing = [{
        "title": "[AI대학 콜로퀴움] Ecological AI for Health and Wellness",
        "date_start": "2026-12-01",
        "building_code": "E3-1",
    }]
    event = _event(
        title="콜로퀴움: XR² 멀티모달 XR로 열어가는 인간-AI 상호학습",
        date_start="2026-12-01",
        time_start="16:00",
        building_code="N25",
    )
    assert find_duplicate(event, "본문", existing) is None


def test_different_title_different_date_is_not_duplicate():
    existing = [{"title": "전혀 다른 행사", "date_start": "2026-11-10"}]
    event = _event(title="원래 제목")
    assert find_duplicate(event, "본문", existing) is None


def test_same_time_and_location_different_title_asks_llm():
    """2단계 — 제목은 안 겹치지만 날짜·시간·장소가 전부 같으면 LLM에 물어봄."""
    existing = [{
        "title": "AI 세미나", "date_start": "2026-11-11", "time_start": "16:00",
        "building_code": "E6-2", "raw_text": "기존 본문",
    }]
    event = _event(title="인공지능 강연회")
    result = find_duplicate(event, "새 본문", existing, verify_fn=lambda a, b: {"same_event": True})
    assert result == existing[0]


def test_same_time_and_location_but_llm_says_different_event():
    existing = [{
        "title": "AI 세미나", "date_start": "2026-11-11", "time_start": "16:00",
        "building_code": "E6-2", "raw_text": "기존 본문",
    }]
    event = _event(title="인공지능 강연회")
    result = find_duplicate(event, "새 본문", existing, verify_fn=lambda a, b: {"same_event": False})
    assert result is None


def test_different_time_same_date_location_still_asks_llm():
    """2026-11-27 — "일정 변경(reminder)" 메일이 시간을 바꿔서 재발송되면 시간이
    달라서 예전엔 2단계 자체가 안 걸렸음(#785/#795 실사례, 시간만 13:30→14:00로
    바뀜). 날짜·장소만 같아도 LLM에 물어봐야 한다."""
    existing = [{
        "title": "AI 세미나", "date_start": "2026-11-11", "time_start": "13:30",
        "building_code": "E6-2", "raw_text": "기존 본문",
    }]
    event = _event(title="인공지능 강연회", time_start="14:00")
    result = find_duplicate(event, "새 본문", existing, verify_fn=lambda a, b: {"same_event": True})
    assert result == existing[0]


def test_same_time_location_without_verify_fn_is_not_checked():
    """verify_fn을 안 넘기면(LLM 없는 호출부) 2단계는 건너뛰고 중복 아님으로."""
    existing = [{
        "title": "AI 세미나", "date_start": "2026-11-11", "time_start": "16:00",
        "building_code": "E6-2", "raw_text": "기존 본문",
    }]
    event = _event(title="인공지능 강연회")
    assert find_duplicate(event, "새 본문", existing) is None


def test_llm_failure_is_conservative_not_duplicate():
    existing = [{
        "title": "AI 세미나", "date_start": "2026-11-11", "time_start": "16:00",
        "building_code": "E6-2", "raw_text": "기존 본문",
    }]
    event = _event(title="인공지능 강연회")

    def _always_fail(a, b):
        raise RuntimeError("LLM 호출 실패")

    assert find_duplicate(event, "새 본문", existing, verify_fn=_always_fail) is None


def test_llm_failure_notifies_slack(monkeypatch):
    """2026-11-27 — 조용히 넘어가면 GOOGLE_API_KEY 누락·429 같은 문제가 반복돼도
    눈치채기 어려움(map-it-backend 발견). 판정은 그대로 보수적으로 처리하되
    Slack으로는 알려야 함."""
    notified = {}

    def _fake_notify(message):
        notified["message"] = message

    monkeypatch.setattr("core.dedup.notify_slack", _fake_notify)

    existing = [{
        "title": "AI 세미나", "date_start": "2026-11-11", "time_start": "16:00",
        "building_code": "E6-2", "raw_text": "기존 본문", "id": 123,
    }]
    event = _event(title="인공지능 강연회")

    def _always_fail(a, b):
        raise RuntimeError("LLM 호출 실패")

    find_duplicate(event, "새 본문", existing, verify_fn=_always_fail)

    assert "message" in notified
    assert "123" in notified["message"]


def test_location_match_via_location_raw_when_no_building_code():
    existing = [{
        "title": "AI 세미나", "date_start": "2026-11-11", "time_start": "16:00",
        "building_code": None, "location_raw": "N1 체육관", "raw_text": "기존 본문",
    }]
    event = _event(title="인공지능 강연회", building_code=None, location_raw="N1 체육관")
    result = find_duplicate(event, "새 본문", existing, verify_fn=lambda a, b: {"same_event": True})
    assert result == existing[0]
