"""
tests/test_geocoder.py
Map-It — core/geocoder.py 건물 코드 → 좌표 변환 테스트

buildings.json은 OSM에서 주기적으로 재생성되는 실데이터 파일이라(core/geocoder.py의
fetch_all_buildings), 여기서 쓰는 "E11"/"E4"/"E6" 항목이 언젠가 바뀔 수는 있지만
Day 2 이후 안정적으로 존재해온 KAIST 정식 건물이라 회귀 테스트 기준으로 삼기에
적합하다.
"""

import importlib

import core.geocoder as geocoder
from core.geocoder import geocode_building_code, get_building_name, resolve_building


def test_mapit_env_switches_building_data_directory(monkeypatch):
    """MAPIT_ENV로 maps/<env>/ 경로가 바뀌는지 — 2026-10-10, 다중 캠퍼스 대비로
    하드코딩된 maps/kaist/ 경로를 env 변수화함(docs/OPERATOR_ONBOARDING.md §2)."""
    monkeypatch.setenv("MAPIT_ENV", "cnu")
    try:
        importlib.reload(geocoder)
        assert geocoder.MAPIT_ENV == "cnu"
        assert geocoder.BUILDINGS_JSON.parts[-3:] == ("maps", "cnu", "buildings.json")
    finally:
        monkeypatch.delenv("MAPIT_ENV", raising=False)
        importlib.reload(geocoder)  # 기본값(kaist)으로 복원 — 다른 테스트에 영향 안 가게
        assert geocoder.MAPIT_ENV == "kaist"


def test_geocode_building_code_prefers_entrance():
    result = geocode_building_code("E11")
    assert result is not None
    assert result["source"] == "osm_entrance"
    assert isinstance(result["lat"], float)
    assert isinstance(result["lng"], float)


def test_geocode_unknown_code_returns_none():
    assert geocode_building_code("Z999") is None
    assert geocode_building_code(None) is None


def test_get_building_name_known_code():
    name = get_building_name("E11")
    assert name is not None
    assert "E11" in name


def test_get_building_name_unknown_code_returns_none():
    assert get_building_name("Z999") is None


def test_resolve_building_by_code():
    code, name = resolve_building("E11")
    assert code == "E11"
    assert name is not None


def test_resolve_building_by_name_strips_trailing_code_paren():
    """buildings.json의 name이 '자연과학동 (E6)'처럼 끝에 코드를 달고 있어도,
    괄호 없는 이름('자연과학동')만으로 찾을 수 있어야 함."""
    code, name = resolve_building("자연과학동")
    assert code == "E6"
    assert name is not None


def test_resolve_building_by_alias_ignores_spacing():
    """building_aliases.json의 별칭('KI 빌딩')과 공백이 다른 표기('KI빌딩')도 매칭돼야 함."""
    code, _ = resolve_building("KI빌딩")
    assert code == "E4"


def test_resolve_building_unknown_returns_raw_with_none_name():
    code, name = resolve_building("존재하지않는건물이름")
    assert code == "존재하지않는건물이름"
    assert name is None


def test_resolve_building_empty_returns_none_none():
    assert resolve_building("") == (None, None)
    assert resolve_building(None) == (None, None)


def test_resolve_building_bare_student_hall_resolves_to_n13_1_not_n12():
    """2026-11-01 — "학생회관"만 쓰면 N12("학생회관 #2")로 잘못 매칭되던 버그.
    N12의 "학생회관" 별칭은 OSM alt_name에서 그냥 딸려온 거라 둘 다 같은
    별칭을 공유했음(dict 순회 순서라 어느 쪽이 걸릴지도 안정적이지 않았음).
    실제 행사는 거의 다 N13-1(장영신학생회관)에서 열려서, "remove_aliases"로
    N12 쪽에서 빼고 N13-1 전용으로 만듦(사용자 결정 — 기본값을 N13-1로)."""
    code, _ = resolve_building("학생회관")
    assert code == "N13-1"

    code, _ = resolve_building("장영신학생회관")
    assert code == "N13-1"


def test_resolve_building_code_handles_dong_suffix_in_parens():
    """2026-10-17, 한밭대 3차 검증 준비 — OSM 건물 이름에 "(S3동)"처럼 코드 뒤에
    "동"이 붙는 학교가 있음(KAIST는 "(E7)"처럼 안 붙음). 둘 다 코드만 뽑혀야 함."""
    from core.geocoder import _resolve_building_code

    assert _resolve_building_code({"name": "경상학관(S3동)"}) == ("S3", "name")
    assert _resolve_building_code({"name": "산업경영학동(E2)"}) == ("E2", "name")
