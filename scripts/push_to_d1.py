"""
scripts/push_to_d1.py
Map-It — 로컬 마커 → Cloudflare D1 업로드 (docs/DEPLOYMENT.md §3)

크롤러는 SSO 2FA 때문에 로컬에서만 돈다. 로컬 파이프라인(ingest_* → 추출 →
지오코딩 → markers.db)을 돌린 뒤 이 스크립트로 결과를 배포된 Worker의
`POST /admin/ingest` 로 올린다. 마커는 natural_key(source_url 또는 제목·날짜·건물
해시) 기준으로 업서트되므로 여러 번 돌려도 중복이 안 생기고 id도 안 바뀐다
(현장 제보가 marker_id를 참조하므로 id 안정성이 중요).

환경변수 (.env):
  MAPIT_WORKER_URL     예: https://mapit-api.<계정>.workers.dev
  MAPIT_INGEST_SECRET  wrangler secret put INGEST_SECRET 로 넣은 값

실행:
  python -m scripts.push_to_d1            # 만료 안 된 마커만
  python -m scripts.push_to_d1 --all      # 로컬 DB의 모든 마커
"""

import hashlib
import os
import sys
from datetime import datetime

import requests
from dotenv import load_dotenv

from core.db import MarkerRecord, SessionLocal, init_db

load_dotenv()

_COLS = [
    "natural_key", "title", "date_start", "date_end", "time_start", "time_end",
    "is_multiday", "building_code", "building_name", "room", "location_raw",
    "location_changed", "summary", "lat", "lng", "geocode_source", "source_url",
    "expires_at", "created_at", "updated_at", "environment", "raw_text", "image_url",
]


def _natural_key(m: MarkerRecord) -> str:
    if m.source_url:
        return m.source_url
    raw = f"{m.title}|{m.date_start}|{m.building_code or ''}"
    return "nk_" + hashlib.sha1(raw.encode("utf-8")).hexdigest()[:20]


def _iso(v) -> str | None:
    if v is None:
        return None
    return v.isoformat() if isinstance(v, datetime) else str(v)


def _serialize(m: MarkerRecord) -> dict:
    # source_url은 자동 수집 쪽에선 늘 진짜 URL이지만, 수동 등록 스크립트(예:
    # scripts/push_dept_info_sessions.py)가 로컬 dedup 키로 "dept-info-session-..."
    # 같은 가짜 값을 써야 할 때가 있다 — natural_key는 그 값을 그대로 써야
    # 안정적인데(바로 위 _natural_key), 프론트는 source_url을 공개 "원문 보기"
    # 링크로 그대로 띄워서 http(s)가 아닌 값이 올라가면 깨진 링크가 됨(2026-11-01
    # 실사례 — id 637/638/592/593/598/599에서 재현, 직접 SQL로 교정함). natural_key
    # 계산 뒤에 공개용 source_url만 http(s)가 아니면 걸러낸다.
    public_source_url = m.source_url if (m.source_url or "").startswith(("http://", "https://")) else None
    d = {
        "natural_key": _natural_key(m),
        "title": m.title,
        "date_start": m.date_start,
        "date_end": m.date_end,
        "time_start": m.time_start,
        "time_end": m.time_end,
        "is_multiday": bool(m.is_multiday),
        "building_code": m.building_code,
        "building_name": m.building_name,
        "room": m.room,
        "location_raw": m.location_raw,
        "location_changed": bool(m.location_changed),
        "summary": m.summary,
        "lat": m.lat,
        "lng": m.lng,
        "geocode_source": m.geocode_source,
        "source_url": public_source_url,
        "expires_at": _iso(m.expires_at),
        "created_at": _iso(m.created_at),
        "updated_at": _iso(m.updated_at),
        "environment": m.environment,
        "raw_text": m.raw_text,
        "image_url": m.image_url,
    }
    return {k: d[k] for k in _COLS}


def main(marker_ids: list[int] | None = None) -> None:
    worker_url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    secret = os.getenv("MAPIT_INGEST_SECRET", "")
    if not worker_url or not secret:
        print("MAPIT_WORKER_URL / MAPIT_INGEST_SECRET 를 .env 에 채워주세요.")
        sys.exit(1)

    push_all = "--all" in sys.argv[1:]
    init_db()
    with SessionLocal() as session:
        q = session.query(MarkerRecord)
        if marker_ids is not None:
            if not marker_ids:
                return
            q = q.filter(MarkerRecord.id.in_(marker_ids))
        if not push_all:
            q = q.filter(MarkerRecord.expires_at > datetime.utcnow())
        markers = [_serialize(m) for m in q.all()]

    if not markers:
        print("올릴 마커가 없습니다.")
        return

    print(f"{len(markers)}개 마커를 {worker_url}/admin/ingest 로 업로드 중...")
    resp = requests.post(
        f"{worker_url}/admin/ingest",
        json={"markers": markers},
        headers={"Authorization": f"Bearer {secret}"},
        timeout=30,
    )
    if resp.ok:
        print(f"완료: {resp.json()}")
    else:
        print(f"실패 ({resp.status_code}): {resp.text[:300]}")
        sys.exit(1)


if __name__ == "__main__":
    main()
