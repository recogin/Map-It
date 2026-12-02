"""
scripts/purge_non_daejeon.py
Map-It — 장소가 명백히 대전 밖인 마커 삭제 (2026-11-11, 2026-11-14 정책 변경)

사용자 요청 — Map-It은 KAIST 대전 본원 지도라, 서울캠퍼스·성남연구센터처럼
물리적으로 대전이 아닌 행사는 핀을 찍을 지도 자체가 없어서 올라가면 안 됨
(실사례: #742 "XAI 튜토리얼 시리즈" — location_raw에 "경기도 성남시 분당구"
전체 주소가 그대로 찍혀 있었음).

**정책 변경(2026-11-14, 사용자 제보).** 원래는 "building_code가 있으면 무조건
대전으로 취급해서 절대 지우지 않는다"는 키워드 전용 판정이었다 — buildings.json이
대전 캠퍼스 전용 사전이라는 전제였는데, "대강당"·"학생회관" 같은 범용 명칭은
다른 캠퍼스도 같은 이름을 쓸 수 있어서 이 전제가 위험하다는 지적을 받음(예:
서울캠퍼스에도 "대강당"이 있으면 그 공지가 우리 N13 등으로 잘못 resolve될 수
있음). building_code 유무로 자동 면제하던 걸 없애고, location_raw에 비대전
지명 키워드가 걸리면 **building_code가 있어도** core/llm_ts.py의
verify_daejeon_location()으로 원문 전체를 보고 최종 판정한다 — LLM 호출
실패/없음은 "대전으로" 보수적으로 처리(지우는 쪽이 되돌릴 수 없어서, 애매하면
남기는 쪽이 안전).

키워드 매칭 범위는 여전히 location_raw(본문 전체 아님) — raw_text 전체를
매칭하면 연사 소속·강연 내용 중 무관한 지명(예: #646 장한나 교수 bio의
"서울예술의전당") 때문에 LLM 호출이 불필요하게 늘어난다. LLM에는 그 뒤에
raw_text 전체를 넘겨서 문맥 판단을 맡긴다.

실행: python -m scripts.purge_non_daejeon
"""

import os
import re

import requests
from dotenv import load_dotenv

from core.llm_ts import LlmTsError, verify_daejeon_location
from core.notify import notify_slack

load_dotenv()

# 대전 밖 KAIST/타 대학·연구소 거점 지명. 새 지명 발견 시 추가.
_NON_DAEJEON_RE = re.compile(
    r"서울|여의도|경기도|성남|분당|판교|홍릉|포항|부산|광주|대구|인천|수원|용인"
)


def find_candidates(markers: list[dict]) -> list[dict]:
    """키워드만으로 1차 거름 — LLM 호출 대상을 줄이기 위한 전처리, 최종 삭제
    여부는 decide_delete()가 LLM으로 판정."""
    return [m for m in markers if m.get("location_raw") and _NON_DAEJEON_RE.search(m["location_raw"])]


def decide_delete(marker: dict, verify_fn=verify_daejeon_location) -> bool:
    """candidate 1건을 LLM에 물어서 삭제 여부를 결정한다. 호출 실패는 False
    (삭제 안 함 — 보수적 처리)."""
    try:
        result = verify_fn(marker.get("raw_text") or marker.get("location_raw") or "")
    except LlmTsError:
        return False
    return isinstance(result, dict) and result.get("in_daejeon") is False


def main() -> None:
    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = requests.get(f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    candidates = find_candidates(markers)

    if not candidates:
        print("대전 밖 마커 후보가 없습니다(location_raw에 비대전 지명 있는 것 기준).")
        return

    print(f"후보 {len(candidates)}건을 LLM으로 확인합니다...")
    deleted = []
    for m in candidates:
        if not decide_delete(m):
            print(f"  #{m['id']} 유지: {m['title']} (장소: {m['location_raw']})")
            continue
        requests.delete(f"{worker_url}/admin/markers/{m['id']}", headers=headers, timeout=20).raise_for_status()
        deleted.append((m["id"], m["title"], m["location_raw"]))
        print(f"  #{m['id']} 삭제: {m['title']} (장소: {m['location_raw']})")

    print(f"\n완료: {len(deleted)}건 삭제, {len(candidates) - len(deleted)}건 유지(대전으로 판정 또는 LLM 실패).")

    if deleted:
        lines = [f"- id={mid} {title} (장소: {loc})" for mid, title, loc in deleted[:5]]
        more = f"\n...외 {len(deleted) - 5}건" if len(deleted) > 5 else ""
        notify_slack("🗑️ 대전 밖 행사 자동 삭제됨\n" + "\n".join(lines) + more)


if __name__ == "__main__":
    main()
