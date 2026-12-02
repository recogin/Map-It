"""
tests/test_api.py
Map-It — api/main.py(로컬 FastAPI) 스모크 테스트

로컬 계약(GET/POST 핵심 경로)이 안 깨졌는지만 확인한다. conftest.py가
DATABASE_URL을 임시 SQLite로 격리해주므로 실제 maps/kaist/markers.db는
안 건드린다.
"""

from fastapi.testclient import TestClient

from api.main import app
from core.schema import Event
from core.ttl_manager import save_event

client = TestClient(app)


def _event(**overrides) -> Event:
    # 먼 미래 날짜로 고정 — get_active_markers()가 실제 현재 시각으로 TTL을
    # 거르므로, test_ttl_manager.py처럼 과거 고정값을 쓰면 테스트 시점에 따라
    # 이미 만료된 걸로 걸러져 깨진다.
    base = dict(title="테스트 행사", date_start="2099-01-01")
    base.update(overrides)
    return Event(**base)


def test_health_check():
    resp = client.get("/")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_list_markers_empty():
    resp = client.get("/markers")
    assert resp.status_code == 200
    assert resp.json() == []


def test_list_markers_returns_saved_event():
    save_event(_event(title="저장된 행사"))
    resp = client.get("/markers")
    assert resp.status_code == 200
    titles = [m["title"] for m in resp.json()]
    assert "저장된 행사" in titles


def test_search_markers_missing_q_is_422():
    # q는 필수 쿼리 파라미터라 FastAPI가 우리 코드 전에 자동으로 거른다.
    resp = client.get("/markers/search")
    assert resp.status_code == 422


def test_search_markers_blank_q_is_400():
    resp = client.get("/markers/search", params={"q": "   "})
    assert resp.status_code == 400


def test_search_markers_matches_title():
    save_event(_event(title="검색용 세미나"))
    resp = client.get("/markers/search", params={"q": "세미나"})
    assert resp.status_code == 200
    assert any(m["title"] == "검색용 세미나" for m in resp.json())


def test_analyze_requires_url_or_text():
    resp = client.post("/analyze", json={})
    assert resp.status_code == 400


def test_analyze_with_text_saves_event():
    resp = client.post("/analyze", json={"text": "테스트 행사\n일시: 2026-09-01\n장소: E11"})
    assert resp.status_code == 200
    body = resp.json()
    assert len(body) == 1
    assert body[0]["id"] is not None


def test_analyze_no_events_extracted_is_422():
    resp = client.post("/analyze", json={"text": "날짜도 장소도 없는 글입니다."})
    assert resp.status_code == 422


def test_patch_marker_location_not_found_is_404():
    resp = client.patch("/markers/999999", json={"location": "E11"})
    assert resp.status_code == 404


def test_patch_marker_location_unresolvable_is_422():
    marker_id = save_event(_event(title="좌표 없는 행사"))
    resp = client.patch(f"/markers/{marker_id}", json={"location": "존재하지않는건물이름"})
    assert resp.status_code == 422
