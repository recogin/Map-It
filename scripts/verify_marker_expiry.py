"""
scripts/verify_marker_expiry.py
Map-It — expires_at 드리프트 감지 (2026-10-30)

마커의 expires_at은 date_end(없으면 date_start) + time_end(없으면 23:59)로
계산돼야 하는데(core.ttl_manager._compute_expiry와 같은 규칙), 그 계산은
Python 쪽 자동 수집 파이프라인이 매번 저장할 때만 돈다. 아래 경우엔 재계산이
안 일어나서 expires_at이 스테일하게 남을 수 있음:
  - 과거 추출 버그로 date_end가 잘못 잡혔다가, 그 사이 로컬 DB에서 그 마커가
    사라져서(재수집 없음) 다시 저장될 일이 없는 경우
  - 누군가 D1을 직접 SQL로 고치면서 expires_at을 같이 안 고친 경우
PATCH /admin/markers/:id는 날짜·시간 필드를 안 받기 때문에, Worker 쪽에도
이걸 스스로 고칠 경로가 없음(2026-10-30 실사례 2건, id 515·519 — 직접 SQL로
수정). 지금은 감지+Slack 알림까지만 하고, 실제 수정은 수동(SQL) — PATCH에
expires_at 보정 경로를 열어줄지는 백엔드 판단 필요.

LLM/KVPN 의존 없음 — 순수 날짜 계산이라 GitHub Actions에서도 돌 수 있지만,
지금은 scripts/run_enrich_categories.bat에 묶어서 로컬 스케줄로만 돈다
(verify_event_datetime.py와 같은 배치).

실행: python -m scripts.verify_marker_expiry
"""

import os
from datetime import datetime, timedelta

import requests
from dotenv import load_dotenv

from core.notify import notify_slack

load_dotenv()

_DRIFT_THRESHOLD_HOURS = 20  # KST/UTC naive 비교 여유(9h) + 여유 — 이보다 크면 진짜 드리프트


def expected_expiry(marker: dict) -> datetime | None:
    end_date = marker.get("date_end") or marker.get("date_start")
    end_time = marker.get("time_end") or "23:59"
    try:
        return datetime.strptime(f"{end_date} {end_time}", "%Y-%m-%d %H:%M")
    except (TypeError, ValueError):
        return None


def find_drifted(markers: list[dict]) -> list[dict]:
    drifted = []
    for m in markers:
        expected = expected_expiry(m)
        actual_str = m.get("expires_at")
        if not expected or not actual_str:
            continue
        try:
            actual = datetime.fromisoformat(actual_str.replace("Z", ""))
        except ValueError:
            continue
        diff = abs((actual - expected).total_seconds()) / 3600
        if diff > _DRIFT_THRESHOLD_HOURS:
            drifted.append({**m, "_expected_expires_at": expected.isoformat(), "_diff_hours": round(diff, 1)})
    return drifted


def main() -> None:
    worker_url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    secret = os.getenv("MAPIT_INGEST_SECRET", "")
    if not worker_url or not secret:
        print("MAPIT_WORKER_URL / MAPIT_INGEST_SECRET 를 .env 에 채워주세요.")
        return

    resp = requests.get(f"{worker_url}/admin/markers", headers={"Authorization": f"Bearer {secret}"}, timeout=30)
    resp.raise_for_status()
    markers = resp.json()

    drifted = find_drifted(markers)
    print(f"전체 {len(markers)}건 중 expires_at 드리프트 {len(drifted)}건")
    for d in drifted:
        print(f"  id={d['id']} {d['title']!r} 저장된={d['expires_at']} 계산값={d['_expected_expires_at']} ({d['_diff_hours']}h 차이)")

    if drifted:
        lines = [f"- id={d['id']} {d['title']} (저장 {d['expires_at']} vs 계산 {d['_expected_expires_at']})" for d in drifted[:5]]
        more = f"\n...외 {len(drifted) - 5}건" if len(drifted) > 5 else ""
        notify_slack(
            "⚠️ expires_at 드리프트 감지 (수동 수정 필요, PATCH로 못 고침)\n"
            + "\n".join(lines) + more
        )


if __name__ == "__main__":
    main()
