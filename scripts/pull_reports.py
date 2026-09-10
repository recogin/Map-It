"""
scripts/pull_reports.py
Map-It — 배포된 Worker에서 현장 제보·의견을 로컬로 조회 (docs/DEPLOYMENT.md §3)

카포전 현장에서 사용자가 남긴 제보(부스 조기 종료 등)와 자유 의견을 본다.
현장 검증 회고(`docs/PROJECT_LOG.md`) + 정성 설문 분석의 입력.

환경변수는 scripts/push_to_d1.py 와 동일 (MAPIT_WORKER_URL, MAPIT_INGEST_SECRET).

실행:
  python -m scripts.pull_reports
"""

import os
import sys
from collections import Counter

import requests
from dotenv import load_dotenv

load_dotenv()


def _get(url: str, secret: str, path: str):
    r = requests.get(f"{url}{path}", headers={"Authorization": f"Bearer {secret}"}, timeout=20)
    r.raise_for_status()
    return r.json()


def main() -> None:
    url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    secret = os.getenv("MAPIT_INGEST_SECRET", "")
    if not url or not secret:
        print("MAPIT_WORKER_URL / MAPIT_INGEST_SECRET 를 .env 에 채워주세요.")
        sys.exit(1)

    reports = _get(url, secret, "/admin/reports")
    feedback = _get(url, secret, "/admin/feedback")

    print(f"=== 제보 {len(reports)}건 ===")
    by_kind = Counter(r["kind"] for r in reports)
    print("  종류별: " + ", ".join(f"{k}={v}" for k, v in by_kind.most_common()))
    by_marker = Counter((r["marker_id"], r.get("title") or "?") for r in reports if r["kind"] == "ended")
    if by_marker:
        print("  종료 제보 많은 마커:")
        for (mid, title), n in by_marker.most_common(10):
            print(f"    [{mid}] {title[:40]}  ×{n}")
    for r in reports[:20]:
        note = f"  — {r['note']}" if r.get("note") else ""
        print(f"  {r['created_at']}  #{r['marker_id']} {r['kind']}  ({r.get('title') or '?'}){note}")

    print(f"\n=== 의견 {len(feedback)}건 ===")
    for f in feedback[:30]:
        print(f"  {f['created_at']}  {f['message']}")


if __name__ == "__main__":
    main()
