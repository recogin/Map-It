"""
scripts/debug_db.py
Map-It — markers.db 안에 실제로 뭐가 저장되어 있는지 확인하는 진단용 스크립트.

GET /markers가 빈 배열을 반환할 때 "애초에 저장이 안 됐다"와 "저장은 됐는데
이미 만료 처리됐다"를 구분하려고 만듦 — ttl_manager.get_active_markers()는
만료된 마커를 걸러내고 반환하지만, 이 스크립트는 걸러내기 전 테이블 전체를
그대로 보여준다.

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.debug_db            # 전체 행 조회
  python -m scripts.debug_db --purge    # 만료 후 5일 지난 행 삭제 후 조회 (로컬
                                         # markers.db만, 배포된 D1은 안 건드림)
"""

import sys
from datetime import datetime

from core.db import MarkerRecord, SessionLocal, init_db
from core.ttl_manager import purge_expired_markers


def main() -> None:
    init_db()
    now = datetime.now()

    if "--purge" in sys.argv:
        deleted = purge_expired_markers(now)
        print(f"만료된 마커 {deleted}건 삭제함.\n")

    with SessionLocal() as session:
        records = session.query(MarkerRecord).order_by(MarkerRecord.created_at.desc()).all()

    if not records:
        print("markers.db에 저장된 행이 아예 없습니다 — 저장 자체가 실패한 것으로 보입니다.")
        return

    print(f"현재 시각: {now}")
    print(f"총 {len(records)}건 (만료 여부와 무관하게 테이블에 있는 전체 행)\n")

    for r in records:
        status = "활성" if r.expires_at and r.expires_at > now else "만료됨"
        print(f"[{status}] id={r.id} | {r.title}")
        print(f"    date_start={r.date_start!r} date_end={r.date_end!r}")
        print(f"    time_start={r.time_start!r} time_end={r.time_end!r}")
        print(f"    building_code={r.building_code!r} building_name={r.building_name!r}")
        print(f"    location_raw={r.location_raw!r}")
        print(f"    expires_at={r.expires_at!r}")
        print(f"    created_at={r.created_at!r}")
        print()


if __name__ == "__main__":
    main()
