"""
scripts/preselect_vague_markers.py
Map-It — LLM 없이 "정보 부실해 보이는" 마커 미리 추려두기 (2026-10-30)

오늘 교내 계획 정전으로 KVPN 전용 TS(LLM) 서버가 18시 이후에만 켜짐. 그 전에
시간·장소가 부실해 보이는 마커를 LLM 없이(순수 필드 존재 여부로) 미리 걸러서
파일로 남겨두면, 서버가 켜진 뒤 scripts/verify_event_datetime.py가 그 목록만
검증해서 짧은 가용 시간을 아낄 수 있다.

LLM 판정(verify_datetime/verify_location)보다 거칠다 — "값이 비어있나"만 보고
"값은 있는데 너무 모호한가"는 못 잡는다. 그래도 저녁엔 여기서 추린 후보만
돌리면 되니, 애매한 케이스를 놓칠까 걱정되면 --hours를 넉넉히 주면 됨.

실행:
  python -m scripts.preselect_vague_markers
  python -m scripts.preselect_vague_markers --hours 72
결과: logs/vague_candidates_<오늘날짜>.json (marker_ids 배열) — 저녁에
  python -m scripts.verify_event_datetime --ids-file logs/vague_candidates_<날짜>.json
"""

import json
import os
import sys
from datetime import datetime

from dotenv import load_dotenv

from scripts.verify_event_datetime import fetch_markers, select_recent_targets

load_dotenv()


def is_vague(marker: dict) -> str | None:
    """부실해 보이는 이유를 하나 반환(없으면 None). 시간 쪽을 먼저 본다."""
    if not marker.get("time_start"):
        return "시간 정보 없음"
    if marker.get("building_code") and not marker.get("room") and not marker.get("location_raw"):
        return "건물만 있고 세부 장소 없음"
    return None


def main() -> None:
    hours = 48
    if "--hours" in sys.argv:
        hours = int(sys.argv[sys.argv.index("--hours") + 1])

    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = fetch_markers(worker_url, headers)
    targets = select_recent_targets(markers, hours)

    candidates = []
    for m in targets:
        reason = is_vague(m)
        if reason:
            candidates.append({"id": m["id"], "title": m["title"], "reason": reason})

    print(f"최근 {hours}시간 중 {len(targets)}건 확인, 부실 후보 {len(candidates)}건:")
    for c in candidates:
        print(f"  #{c['id']} {c['title']} — {c['reason']}")

    os.makedirs("logs", exist_ok=True)
    out_path = f"logs/vague_candidates_{datetime.now():%Y%m%d}.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"marker_ids": [c["id"] for c in candidates], "candidates": candidates}, f, ensure_ascii=False, indent=2)
    print(f"\n저장: {out_path}")
    print(f"저녁에 실행: python -m scripts.verify_event_datetime --ids-file {out_path}")


if __name__ == "__main__":
    main()
