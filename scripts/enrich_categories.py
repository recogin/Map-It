"""
scripts/enrich_categories.py
Map-It — 마커 종류(category)·내용(summary) LLM 분류/요약 (2026-10-12)

core/extractor_regex.py(정규식)는 날짜/시간/건물/호실만 뽑고 category·summary는
비워 둔다 — 이 스크립트가 수집(CI)과 분리된 별도 단계로 학과 fablab LLM
서버(core/llm_ts.py)를 불러서 나중에 채운다. TS 서버가 KVPN 전용이라
GitHub Actions에서 호출 불가(2026-10-12 확인) — 그래서 CI가 아니라 사용자
PC에서 Windows 작업 스케줄러로 주기 실행한다.

흐름:
  1. GET /admin/markers — category가 비어 있고 raw_text가 있는 것만 대상
     (raw_text 없는 건 2026-10-12 이전에 생성된 마커라 원문을 복구할 수 없어
     스킵 — TTL로 곧 만료되니 손 안 댐).
  2. 각각 TS 서버로 분류 — is_event:false("비행사")면 마커 자체를 DELETE,
     아니면 title/category/summary를 PATCH.
  3. 요청 사이에 간격을 둠(map-it-c8 — 연속 호출 시 타임아웃이 늘어나는
     느낌이었다고 함, 정량 측정은 안 됐지만 보수적으로 둠).

환경변수 (.env):
  MAPIT_WORKER_URL, MAPIT_INGEST_SECRET  — push_to_d1.py와 동일
  TS_BASE_URL, TS_API_KEY, TS_MODEL      — core/llm_ts.py 참고

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.enrich_categories
"""

import os
import time

import requests
from dotenv import load_dotenv

from core.llm_ts import LlmTsError, classify_and_summarize

load_dotenv()

# "비행사"는 일부러 안 넣음 — PATCH 대상이 아니라 DELETE 대상(Worker의
# MARKER_CATEGORIES와 반드시 같은 값으로 맞출 것, deploy/worker/src/index.js).
VALID_CATEGORIES = {"세미나/강연", "행사/공연", "동아리 행사"}

REQUEST_INTERVAL_SEC = 2


def decide_action(marker: dict, classify_fn=classify_and_summarize) -> dict:
    """
    마커 1건을 분류해서 취할 행동을 돌려준다(네트워크 PATCH/DELETE는 아직 안 함
    — 분류 로직만 분리해서 단위 테스트 가능하게, ingest_dooray.py와 같은 패턴).

    반환: {"action": "delete"} | {"action": "patch", "body": {...}} |
          {"action": "skip", "reason": "..."}
    """
    try:
        result = classify_fn(marker["raw_text"])
    except LlmTsError as e:
        return {"action": "skip", "reason": f"LLM 호출 실패: {e}"}

    if not isinstance(result, dict):
        return {"action": "skip", "reason": "LLM 응답이 JSON 객체가 아님"}

    if result.get("is_event") is False:
        return {"action": "delete"}

    category = result.get("category")
    if category not in VALID_CATEGORIES:
        return {"action": "skip", "reason": f"알 수 없는 category: {category!r}"}

    title = result.get("title")
    if not isinstance(title, str) or not title.strip():
        return {"action": "skip", "reason": f"title이 비어있거나 문자열이 아님: {title!r}"}

    summary = result.get("summary")
    if summary is not None and not isinstance(summary, str):
        return {"action": "skip", "reason": f"summary가 문자열도 null도 아님: {summary!r}"}

    return {
        "action": "patch",
        "body": {"title": title.strip()[:120], "category": category, "summary": summary},
    }


def main() -> None:
    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = requests.get(f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    targets = [m for m in markers if not m.get("category") and m.get("raw_text")]

    if not targets:
        print("분류할 마커가 없습니다(category 비어있고 raw_text 있는 것 기준).")
        return

    print(f"마커 {len(targets)}건을 분류합니다...")
    patched, deleted, skipped = [], [], []

    for i, marker in enumerate(targets):
        if i > 0:
            time.sleep(REQUEST_INTERVAL_SEC)

        decision = decide_action(marker)
        marker_id = marker["id"]

        if decision["action"] == "delete":
            requests.delete(f"{worker_url}/admin/markers/{marker_id}", headers=headers, timeout=20)
            deleted.append(marker_id)
            print(f"  #{marker_id} 삭제(비행사): {marker['title']}")
        elif decision["action"] == "patch":
            requests.patch(
                f"{worker_url}/admin/markers/{marker_id}",
                json=decision["body"],
                headers=headers,
                timeout=20,
            )
            patched.append(marker_id)
            print(f"  #{marker_id} 분류({decision['body']['category']}): {decision['body']['title']}")
        else:
            skipped.append((marker_id, decision["reason"]))
            print(f"  #{marker_id} 건너뜀: {decision['reason']}")

    print(f"\n완료: {len(patched)}건 분류, {len(deleted)}건 삭제, {len(skipped)}건 건너뜀.")


if __name__ == "__main__":
    main()
