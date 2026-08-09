"""
core/geocoder.py
Map-It — 건물 좌표 지오코더

building_code → GPS 좌표 변환. 두 계층으로 동작:
  1. maps/kaist/buildings.json 조회 (이미 수집된 건물이면 즉시 반환, entrance 우선)
  2. 없으면 OSM Overpass API로 실시간 조회 (find_building → get_entrances)

Kakao Map API 키 없이도 동작 (OSM만으로 MVP 지오코딩 커버).
Day 2에서 buildings.json을 80~150개 규모로 일괄 채워 넣을 예정 — 그러면
대부분의 요청이 1번 계층(로컬 조회)에서 끝나서 훨씬 빨라짐.

원본: mapit-test/osm_fetcher.py
"""

import json
import time
from pathlib import Path

import requests

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_MIRROR = "https://overpass.kumi.systems/api/interpreter"

KAIST_BBOX = "36.358,127.348,36.380,127.375"  # min_lat,min_lon,max_lat,max_lon
HEADERS = {"User-Agent": "Map-It/0.1 (KAIST campus mapping project)"}

BUILDINGS_JSON = Path(__file__).parent.parent / "maps" / "kaist" / "buildings.json"


# ── 로컬 Building Dictionary 조회 ──────────────────────────────
def _load_buildings_db() -> dict:
    if BUILDINGS_JSON.exists() and BUILDINGS_JSON.stat().st_size > 0:
        with open(BUILDINGS_JSON, encoding="utf-8") as f:
            return json.load(f)
    return {}


def geocode_building_code(building_code: str) -> dict | None:
    """
    building_code로 buildings.json을 조회해서 좌표를 반환한다.
    우선순위: entrance 노드 첫 번째 > centroid.
    반환 형식: {"lat": ..., "lng": ..., "source": "osm_entrance"|"osm_centroid"} 또는 None.
    """
    if not building_code:
        return None

    db = _load_buildings_db()
    entry = db.get(building_code)
    if not entry:
        return None

    entrances = entry.get("entrances") or []
    if entrances:
        e = entrances[0]
        return {"lat": e["lat"], "lng": e["lon"], "source": "osm_entrance"}

    centroid = entry.get("centroid")
    if centroid:
        return {"lat": centroid["lat"], "lng": centroid["lon"], "source": "osm_centroid"}

    return None


# ── OSM 실시간 조회 (buildings.json에 없는 건물) ────────────────
def find_building(name: str) -> dict:
    """건물 이름으로 OSM way를 검색해 way_id, 건물 코드(ref), 태그 전체를 반환."""
    query = f"""
    [out:json][bbox:{KAIST_BBOX}];
    (
      way["building"]["name"="{name}"];
      way["building"]["name:en"="{name}"];
      way["building"]["name"~"{name}"];
    );
    out body;
    """
    resp = _overpass(query)
    elements = resp.get("elements", [])
    if not elements:
        raise ValueError(f"건물을 찾을 수 없습니다: '{name}'")

    best = next(
        (el for el in elements if el.get("tags", {}).get("name") == name),
        elements[0],
    )
    tags = best.get("tags", {})
    return {
        "way_id": best["id"],
        "building_code": tags.get("ref") or tags.get("old_name", "UNKNOWN"),
        "name": tags.get("name", name),
        "alt_name": tags.get("alt_name"),
        "name_en": tags.get("name:en"),
        "levels": tags.get("building:levels"),
        "tags": tags,
    }


def get_entrances(way_id: int) -> list[dict]:
    """way ID로 entrance 태그가 붙은 노드를 모두 가져옴."""
    query = f"""
    [out:json];
    way({way_id});
    node(w)["entrance"];
    out body;
    """
    resp = _overpass(query)
    return [
        {"id": el["id"], "type": el.get("tags", {}).get("entrance", "yes"),
         "lat": el["lat"], "lon": el["lon"]}
        for el in resp.get("elements", [])
        if el["type"] == "node"
    ]


def save_to_json(building_info: dict, entrances: list[dict], centroid: dict | None = None) -> dict:
    """buildings.json에 해당 건물 코드 항목을 upsert."""
    db = _load_buildings_db()
    code = building_info["building_code"]
    db[code] = {
        "name": building_info["name"],
        "alt_name": building_info["alt_name"],
        "name_en": building_info["name_en"],
        "osm_way_id": building_info["way_id"],
        "entrances": entrances,
        "centroid": centroid,  # Day 2에서 way geometry 평균으로 채울 예정
    }
    BUILDINGS_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(BUILDINGS_JSON, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)
    return db[code]


def fetch_and_save(building_name: str) -> dict:
    """건물 이름 하나로 검색 → entrance 추출 → buildings.json 저장까지 한 번에."""
    info = find_building(building_name)
    entrances = get_entrances(info["way_id"])
    return save_to_json(info, entrances)


# ── Day 2: 건물 일괄 조회 (bbox 안 전체) ────────────────────────
def fetch_all_buildings(bbox: str = KAIST_BBOX, verbose: bool = True) -> dict:
    """
    KAIST bbox 안의 이름 있는 건물을 한 번에 조회해서 buildings.json 전체를 새로 만든다.

    fetch_and_save()를 건물마다 반복하면 건물 1개당 Overpass 요청이 2번씩 나가서
    (find_building + get_entrances) 건물 수가 많아질수록 느려지고 요청 제한에도
    걸리기 쉬움. 이 함수는 딱 2번의 Overpass 요청으로 끝냄:

      ① way["building"]["name"] 전체 + geometry(polygon 꼭짓점 좌표들)
      ② bbox 안 entrance 노드 전체

    entrance 노드는 보통 건물 way의 꼭짓점 중 하나이기 때문에, ①에서 받은 geometry
    좌표와 ②에서 받은 entrance 노드 좌표를 소수점 6자리(~10cm) 오차로 매칭해서
    "이 entrance가 어느 건물 것인지"를 알아낸다. 매칭되는 entrance가 없는 건물은
    way geometry 전체 좌표의 평균을 centroid로 써서 fallback 좌표를 만든다.

    ⚠ OSM의 "ref" 태그가 KAIST 공식 건물코드(E3-2 같은)와 항상 일치하진 않음.
    ref가 없는 건물은 building_code 자리에 "WAY<osm_way_id>"가 임시로 들어가는데,
    이런 건물들은 수동으로 실제 코드를 붙여줘야 함(Building Dictionary 별칭 보완).
    이 함수를 실행한 후 출력되는 요약에서 "코드 미확인" 개수를 확인할 것.
    """
    ways_query = f"""
    [out:json][timeout:60][bbox:{bbox}];
    way["building"]["name"];
    out geom;
    """
    ways_resp = _overpass(ways_query)
    ways = [el for el in ways_resp.get("elements", []) if el.get("type") == "way"]

    entrances_query = f"""
    [out:json][timeout:60][bbox:{bbox}];
    node["entrance"];
    out body;
    """
    entrances_resp = _overpass(entrances_query)
    entrance_nodes = [el for el in entrances_resp.get("elements", []) if el.get("type") == "node"]

    EPS = 1e-6  # 위경도 소수점 6자리 ≈ 10cm 오차까지 같은 점으로 취급

    db: dict = {}
    n_with_entrance = 0
    n_without_ref = 0

    for way in ways:
        tags = way.get("tags", {})
        name = tags.get("name")
        if not name:
            continue

        geometry = way.get("geometry") or []
        has_ref = bool(tags.get("ref"))
        code = tags.get("ref") or tags.get("old_name") or f"WAY{way['id']}"
        if not has_ref:
            n_without_ref += 1

        matched_entrances = []
        for node in entrance_nodes:
            for pt in geometry:
                if abs(pt["lat"] - node["lat"]) < EPS and abs(pt["lon"] - node["lon"]) < EPS:
                    matched_entrances.append({
                        "id": node["id"],
                        "type": node.get("tags", {}).get("entrance", "yes"),
                        "lat": node["lat"],
                        "lon": node["lon"],
                    })
                    break
        if matched_entrances:
            n_with_entrance += 1

        centroid = None
        if geometry:
            centroid = {
                "lat": sum(p["lat"] for p in geometry) / len(geometry),
                "lon": sum(p["lon"] for p in geometry) / len(geometry),
            }

        # 이름이 같은 건물이 여러 way로 쪼개져 있으면(잘 없지만) 나중 것으로 덮어씀 —
        # 필요하면 나중에 수동으로 병합
        db[code] = {
            "name": name,
            "alt_name": tags.get("alt_name"),
            "name_en": tags.get("name:en"),
            "osm_way_id": way["id"],
            "entrances": matched_entrances,
            "centroid": centroid,
        }

    BUILDINGS_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(BUILDINGS_JSON, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)

    if verbose:
        print(f"[geocoder] 건물 {len(db)}개 저장 완료 → {BUILDINGS_JSON}")
        print(f"[geocoder]   entrance 매칭됨: {n_with_entrance}개 (나머지는 centroid로 대체)")
        print(f"[geocoder]   OSM ref 태그 없음(코드 미확인, WAY<id>로 임시 저장): {n_without_ref}개")
        if n_without_ref:
            unresolved = [f"{c} ({v['name']})" for c, v in db.items() if c.startswith("WAY")]
            print("[geocoder]   ↳ 수동으로 건물코드 붙여줘야 하는 목록:")
            for line in unresolved:
                print(f"       - {line}")

    return db


# ── 내부 유틸 ─────────────────────────────────────────────────
def _overpass(query: str) -> dict:
    for url in [OVERPASS_URL, OVERPASS_MIRROR]:
        for attempt in range(3):
            try:
                resp = requests.get(url, params={"data": query}, headers=HEADERS, timeout=15)
                resp.raise_for_status()
                return resp.json()
            except requests.RequestException:
                if attempt < 2:
                    time.sleep(2 ** attempt)
    raise RuntimeError("모든 Overpass 엔드포인트 실패. 네트워크 연결을 확인하세요.")


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "--all":
        # 사용법: python -m core.geocoder --all
        fetch_all_buildings()
    else:
        # 사용법: python -m core.geocoder "건물이름"  (기본값: 창의학습관)
        name = sys.argv[1] if len(sys.argv) > 1 else "창의학습관"
        result = fetch_and_save(name)
        print(json.dumps(result, ensure_ascii=False, indent=2))
