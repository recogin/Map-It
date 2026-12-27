"""
scripts/fetch_official_buildings.py
KAIST 공식 캠퍼스맵(map_json.php) 건물 좌표 스냅샷.

출력: frontend/layer-demo/official_buildings.json (gitignore — 학교 데이터
사본을 공개 저장소에 올리지 않기 위함, docs/superpowers/plans/
2026-12-27-layer-demo.md Task 1 참고).
"""

import json
import urllib.request
from pathlib import Path

OFFICIAL_MAP_URL = "https://www.kaist.ac.kr/site/map/map_json.php"
OUTPUT_JSON = Path(__file__).parent.parent / "frontend" / "layer-demo" / "official_buildings.json"


def parse_official(payload: dict) -> dict[str, dict]:
    """
    공식 API 응답(dict, "data" 키에 행 목록)을 {코드: {name, lat, lng}}로 변환한다.
    같은 코드가 여럿이면 category == "건물" 행을 우선하고, 없으면 좌표가
    유효한 첫 행을 쓴다. 코드가 비었거나 좌표가 "lat,lng" 형식이 아니면 건너뛴다.
    """
    valid_rows: dict[str, list[dict]] = {}
    for row in payload.get("data", []):
        code = (row.get("locat") or "").strip().upper()
        if not code:
            continue

        parts = (row.get("coordinate") or "").split(",")
        if len(parts) != 2:
            continue
        try:
            lat, lng = float(parts[0]), float(parts[1])
        except ValueError:
            continue

        valid_rows.setdefault(code, []).append(
            {"name": row.get("title"), "lat": lat, "lng": lng, "_category": row.get("category")}
        )

    out: dict[str, dict] = {}
    for code, rows in valid_rows.items():
        chosen = next((r for r in rows if r["_category"] == "건물"), rows[0])
        out[code] = {"name": chosen["name"], "lat": chosen["lat"], "lng": chosen["lng"]}

    return out


if __name__ == "__main__":
    with urllib.request.urlopen(OFFICIAL_MAP_URL) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    buildings = parse_official(payload)

    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(buildings, f, ensure_ascii=False, indent=2)

    print(f"[fetch_official_buildings] 건물 {len(buildings)}개 저장 완료 → {OUTPUT_JSON}")
