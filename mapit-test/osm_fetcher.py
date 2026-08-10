"""
osm_fetcher.py
Map-It — KAIST campus building entrance fetcher

Pipeline:
  건물 이름 입력
    → Step 1: bbox 검색으로 way ID + 건물 코드(ref) 자동 추출
    → Step 2: way ID로 entrance 노드 좌표 추출
    → Step 3: buildings.json 저장
"""

import json
import time
import requests
from pathlib import Path

# ── 설정 ──────────────────────────────────────────────────────────────
OVERPASS_URL    = "https://overpass-api.de/api/interpreter"
OVERPASS_MIRROR = "https://overpass.kumi.systems/api/interpreter"  # 1차 실패 시 대체

KAIST_BBOX = "36.358,127.348,36.380,127.375"  # min_lat,min_lon,max_lat,max_lon

HEADERS = {"User-Agent": "Map-It/0.1 (KAIST campus mapping project)"}

BUILDINGS_JSON = Path(__file__).parent.parent / "maps" / "kaist" / "buildings.json"


# ── Step 1: 건물명 → way ID + 건물 코드 ───────────────────────────────
def find_building(name: str) -> dict:
    """
    건물 이름으로 OSM way를 검색해 way_id, 건물 코드(ref), 태그 전체를 반환.
    name~"..." 정규식으로 부분 일치도 지원.
    """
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

    # 결과가 여러 개면 name 완전 일치 우선
    best = next(
        (el for el in elements if el.get("tags", {}).get("name") == name),
        elements[0],
    )

    tags = best.get("tags", {})
    return {
        "way_id":        best["id"],
        "building_code": tags.get("ref") or tags.get("old_name", "UNKNOWN"),
        "name":          tags.get("name", name),
        "alt_name":      tags.get("alt_name"),
        "name_en":       tags.get("name:en"),
        "levels":        tags.get("building:levels"),
        "tags":          tags,
    }


# ── Step 2: way ID → entrance 노드 좌표 ──────────────────────────────
def get_entrances(way_id: int) -> list[dict]:
    """
    way ID로 entrance 태그가 붙은 노드를 모두 가져옴.
    없으면 빈 리스트 반환.
    """
    query = f"""
    [out:json];
    way({way_id});
    node(w)["entrance"];
    out body;
    """
    resp = _overpass(query)
    return [
        {
            "id":   el["id"],
            "type": el.get("tags", {}).get("entrance", "yes"),
            "lat":  el["lat"],
            "lon":  el["lon"],
        }
        for el in resp.get("elements", [])
        if el["type"] == "node"
    ]


# ── Step 3: buildings.json 저장 ───────────────────────────────────────
def save_to_json(building_info: dict, entrances: list[dict]) -> dict:
    """
    기존 buildings.json을 읽어 해당 건물 코드 항목을 upsert 후 저장.
    반환값: 저장된 항목
    """
    db = {}
    if BUILDINGS_JSON.exists() and BUILDINGS_JSON.stat().st_size > 0:
        with open(BUILDINGS_JSON, encoding="utf-8") as f:
            db = json.load(f)

    code = building_info["building_code"]
    db[code] = {
        "name":       building_info["name"],
        "alt_name":   building_info["alt_name"],
        "name_en":    building_info["name_en"],
        "osm_way_id": building_info["way_id"],
        "entrances":  entrances,
        "centroid":   None,   # fallback — geocoder.py가 필요 시 채움
    }

    BUILDINGS_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(BUILDINGS_JSON, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)

    return db[code]


# ── 통합 파이프라인 ───────────────────────────────────────────────────
def fetch_and_save(building_name: str) -> dict:
    """
    건물 이름 하나로 Step 1~3을 순서대로 실행.
    반환값: buildings.json에 저장된 항목
    """
    print(f"[1/3] '{building_name}' 검색 중...")
    info = find_building(building_name)
    print(f"      → way_id={info['way_id']}, code={info['building_code']}")

    print(f"[2/3] 입구 노드 추출 중 (way {info['way_id']})...")
    entrances = get_entrances(info["way_id"])
    print(f"      → 입구 {len(entrances)}개 발견: {[e['type'] for e in entrances]}")

    print(f"[3/3] buildings.json 저장 중...")
    saved = save_to_json(info, entrances)
    print(f"      → {BUILDINGS_JSON} 업데이트 완료\n")

    return saved


# ── 내부 유틸 ─────────────────────────────────────────────────────────
def _overpass(query: str) -> dict:
    """Overpass API 호출 (미러 자동 전환 + 재시도 포함)."""
    for url in [OVERPASS_URL, OVERPASS_MIRROR]:
        for attempt in range(3):
            try:
                resp = requests.get(
                    url,
                    params={"data": query},
                    headers=HEADERS,
                    timeout=15,
                )
                resp.raise_for_status()
                return resp.json()
            except requests.RequestException:
                if attempt == 2:
                    print(f"      ⚠ {url} 실패, 미러로 전환 중...")
                else:
                    time.sleep(2 ** attempt)   # 1s → 2s
    raise RuntimeError("모든 Overpass 엔드포인트 실패. 네트워크 연결을 확인하세요.")


# ── CLI 진입점 ────────────────────────────────────────────────────────
if __name__ == "__main__":
    import sys

    name = sys.argv[1] if len(sys.argv) > 1 else "창의학습관"
    result = fetch_and_save(name)

    print("── 결과 ──────────────────────────────")
    print(json.dumps(result, ensure_ascii=False, indent=2))
