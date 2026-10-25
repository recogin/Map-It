"""
scripts/enrich_food.py
Map-It — "식사·간식 제공" (food/food_note) 정규식 채우기 (2026-10-25, F21 자동화 몫)

enrich_categories.py와 같은 구조(GET /admin/markers → 대상 선정 → PATCH)지만,
LLM 호출 없이 core.regex_utils.extract_food()로 raw_text에서 바로 찾는다
(docs/ADMIN_REDESIGN.md 0절 B13 배포로 food/food_note 칸이 생긴 뒤 착수).

흐름:
  1. GET /admin/markers — food가 비어 있고 raw_text가 있는 것만 대상
     (raw_text 없으면 원문 복구 불가라 스킵, category와 동일한 규칙).
  2. 각각 extract_food()로 판정 — None이면 건너뜀(식사·간식 언급 없음, 정상),
     찾으면 food/food_note PATCH.
  3. hand_edited_fields에 food가 있으면 건너뜀(사람이 admin에서 고친 값 보호).

환경변수 (.env): MAPIT_WORKER_URL, MAPIT_INGEST_SECRET — enrich_categories.py와 동일

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.enrich_food

GitHub Actions에서 돌 때(2026-10-25, "오늘 식사·간식 태그 N건" Slack 알림용,
docs/OPEN_ITEMS.md §3 F21 연장): GITHUB_OUTPUT 환경변수가 있으면
`patched_count=N`을 거기 써서, 워크플로의 다음 스텝이 그 값으로 Slack 알림
여부를 결정할 수 있게 한다(.github/workflows/ingest-portal-seminars.yml
notify-food job). 매시 LLM 분류와 달리 이 스크립트는 KVPN 의존이 없어서
Actions에서 바로 돌 수 있음.
"""

import os
import time

import requests
from dotenv import load_dotenv

from core.regex_utils import extract_food

load_dotenv()

REQUEST_INTERVAL_SEC = 0.5  # LLM 호출이 없어 enrich_categories보다 짧게 둠


def decide_action(marker: dict) -> dict:
    """마커 1건을 판정한다(네트워크 PATCH는 아직 안 함 — enrich_categories.decide_action과 같은 패턴)."""
    food, food_note = extract_food(marker["raw_text"])
    if food is None:
        return {"action": "skip", "reason": "식사·간식 언급 없음"}
    return {"action": "patch", "body": {"food": food, "food_note": food_note}}


def _request_with_retry(method, url, retries: int = 3, **kwargs):
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            return method(url, **kwargs)
        except requests.exceptions.RequestException as e:
            last_error = e
            print(f"[enrich_food] {url} 요청 실패(시도 {attempt + 1}/{retries}): {e}")
            if attempt < retries - 1:
                time.sleep(5)
    raise last_error


def main() -> None:
    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = _request_with_retry(requests.get, f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    targets = [m for m in markers if not m.get("food") and m.get("raw_text")]

    if not targets:
        print("채울 마커가 없습니다(food 비어있고 raw_text 있는 것 기준).")
        _write_github_output(0)
        return

    print(f"마커 {len(targets)}건을 검사합니다...")
    patched, skipped = [], []

    for i, marker in enumerate(targets):
        if i > 0:
            time.sleep(REQUEST_INTERVAL_SEC)

        decision = decide_action(marker)
        marker_id = marker["id"]

        if decision["action"] == "skip":
            skipped.append((marker_id, decision["reason"]))
            continue

        hand_edited = set(marker.get("hand_edited_fields") or [])
        if "food" in hand_edited:
            skipped.append((marker_id, "손으로 고친 food가 있어서 건너뜀"))
            print(f"  #{marker_id} 건너뜀(hand_edited food 보호): {marker['title']}")
            continue

        try:
            _request_with_retry(
                requests.patch,
                f"{worker_url}/admin/markers/{marker_id}",
                json=decision["body"],
                headers=headers,
                timeout=20,
            )
            patched.append(marker_id)
            print(f"  #{marker_id} {decision['body']['food']}: {marker['title']}")
        except requests.exceptions.RequestException as e:
            skipped.append((marker_id, f"PATCH 네트워크 실패: {e}"))
            print(f"  #{marker_id} 건너뜀(네트워크 실패, 다음 실행에서 재시도): {e}")

    print(f"\n완료: {len(patched)}건 채움, {len(skipped)}건 건너뜀(언급 없음 포함).")
    _write_github_output(len(patched))


def _write_github_output(patched_count: int) -> None:
    github_output = os.environ.get("GITHUB_OUTPUT")
    if not github_output:
        return
    with open(github_output, "a", encoding="utf-8") as f:
        f.write(f"patched_count={patched_count}\n")


if __name__ == "__main__":
    main()
