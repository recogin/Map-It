"""
scripts/purge_non_daejeon.py
Map-It — building_code 없고 장소가 명백히 대전 밖인 마커 삭제 (2026-11-11)

사용자 요청 — Map-It은 KAIST 대전 본원 지도라, 서울캠퍼스·성남연구센터처럼
물리적으로 대전이 아닌 행사는 핀을 찍을 지도 자체가 없어서 올라가면 안 됨
(실사례: #742 "XAI 튜토리얼 시리즈" — location_raw에 "경기도 성남시 분당구"
전체 주소가 그대로 찍혀 있었음).

**판정 기준(사용자 확정, 2026-11-11) — building_code가 있으면 무조건 대전로
취급해서 절대 지우지 않는다.** buildings.json은 대전 캠퍼스 전용 사전이라
코드가 resolve됐다는 것 자체가 대전이라는 증거임. 이 스크립트는 building_code가
None인 마커 중에서도 location_raw(본문 전체가 아니라 "장소:" 라벨 값만)에
비대전 지명이 명시된 것만 대상으로 한다 — raw_text 전체를 키워드 매칭하면
연사 소속·강연 내용 중 무관한 지명(예: #646 장한나 교수 bio의 "서울예술의전당")
때문에 대전 행사를 잘못 지울 위험이 있어서, 추출된 location_raw 필드로 범위를
좁힌다(core/extractor_regex.py와 같은 신뢰 경계).

LLM 불필요 — 위치 지명 키워드 매칭은 순수 텍스트 판정이라 사람 손 없이도
안전하게 자동 삭제 가능하다고 판단(사용자 확인, 2026-11-11). 그래도 되돌릴 수
없는 작업이라 지운 목록은 전부 Slack으로 알린다.

실행: python -m scripts.purge_non_daejeon
"""

import os
import re

import requests
from dotenv import load_dotenv

from core.notify import notify_slack

load_dotenv()

# 대전 밖 KAIST/타 대학·연구소 거점 지명. 새 지명 발견 시 추가.
_NON_DAEJEON_RE = re.compile(
    r"서울|경기도|성남|분당|판교|홍릉|포항|부산|광주|대구|인천|수원|용인"
)


def find_non_daejeon(markers: list[dict]) -> list[dict]:
    return [
        m
        for m in markers
        if not m.get("building_code")
        and m.get("location_raw")
        and _NON_DAEJEON_RE.search(m["location_raw"])
    ]


def main() -> None:
    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = requests.get(f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    targets = find_non_daejeon(markers)

    if not targets:
        print("대전 밖 마커가 없습니다(building_code 없고 location_raw에 비대전 지명 있는 것 기준).")
        return

    print(f"대전 밖 마커 {len(targets)}건을 삭제합니다...")
    deleted = []
    for m in targets:
        requests.delete(f"{worker_url}/admin/markers/{m['id']}", headers=headers, timeout=20).raise_for_status()
        deleted.append((m["id"], m["title"], m["location_raw"]))
        print(f"  #{m['id']} 삭제: {m['title']} (장소: {m['location_raw']})")

    print(f"\n완료: {len(deleted)}건 삭제.")

    lines = [f"- id={mid} {title} (장소: {loc})" for mid, title, loc in deleted[:5]]
    more = f"\n...외 {len(deleted) - 5}건" if len(deleted) > 5 else ""
    notify_slack("🗑️ 대전 밖 행사 자동 삭제됨\n" + "\n".join(lines) + more)


if __name__ == "__main__":
    main()
