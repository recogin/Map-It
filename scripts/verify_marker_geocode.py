"""
scripts/verify_marker_geocode.py
Map-It — building_code는 뽑혔는데 좌표가 없는 마커 감지 (2026-11-09)

사용자 제보 — E3-1, E3-2(정보전자공학동 서브동)처럼 maps/kaist/buildings.json에
없는 코드가 raw_text에서 정상적으로 추출됐지만(core/regex_utils.py), geocoder가
그 코드를 못 찾아 lat/lng가 계속 null로 남는 경우가 있었음. 핀이 그냥 안 뜨고
LLM 쪽 사후 검증(verify_event_datetime.py)도 room/location_raw만 보고 이 경우를
안 다뤄서 조용히 묻혔다 — 이 스크립트가 그 틈을 메운다.

LLM/KVPN 의존 없음 — building_code가 있는데 lat/lng가 비면 무조건 버그(사람이
building_aliases.json에 코드 추가해야 함)라 판정에 LLM이 필요 없음.
verify_marker_expiry.py와 같은 이유로 run_enrich_categories.bat에 묶어서 돈다.

실행: python -m scripts.verify_marker_geocode
"""

import os

import requests
from dotenv import load_dotenv

from core.notify import notify_slack

load_dotenv()


def find_missing_geocode(markers: list[dict]) -> list[dict]:
    return [
        m
        for m in markers
        if m.get("building_code") and (m.get("lat") is None or m.get("lng") is None) and not m.get("ended")
    ]


def main() -> None:
    worker_url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    secret = os.getenv("MAPIT_INGEST_SECRET", "")
    if not worker_url or not secret:
        print("MAPIT_WORKER_URL / MAPIT_INGEST_SECRET 를 .env 에 채워주세요.")
        return

    resp = requests.get(f"{worker_url}/admin/markers", headers={"Authorization": f"Bearer {secret}"}, timeout=30)
    resp.raise_for_status()
    markers = resp.json()

    missing = find_missing_geocode(markers)
    print(f"전체 {len(markers)}건 중 building_code는 있는데 좌표 없는 마커 {len(missing)}건")
    for m in missing:
        print(f"  id={m['id']} {m['title']!r} building_code={m['building_code']!r} location_raw={m.get('location_raw')!r}")

    if missing:
        lines = [
            f"- id={m['id']} {m['title']} (building_code={m['building_code']}, location_raw={m.get('location_raw')})"
            for m in missing[:5]
        ]
        more = f"\n...외 {len(missing) - 5}건" if len(missing) > 5 else ""
        notify_slack(
            "📍 건물 코드는 뽑혔는데 좌표 없는 마커 — 핀이 안 뜸 (buildings.json에 코드 추가 필요)\n"
            + "\n".join(lines) + more
        )


if __name__ == "__main__":
    main()
