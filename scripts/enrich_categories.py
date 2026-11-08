"""
scripts/enrich_categories.py
Map-It — 마커 종류(category)·내용(summary) LLM 분류/요약 (2026-10-12)

core/extractor_regex.py(정규식)는 날짜/시간/건물/호실만 뽑고 category·summary는
비워 둔다 — 이 스크립트가 수집(CI)과 분리된 단계로 LLM 제공자를 불러서 나중에
채운다. TS 서버는 KVPN 전용이고 Gemini는 외부 API라 실행 조건이 다르지만,
보강 작업 자체는 현재 사용자 PC의 Windows 작업 스케줄러에서 주기 실행한다.

흐름:
  1. GET /admin/markers — category가 비어 있고 raw_text가 있는 것만 대상
     (raw_text 없는 건 2026-10-12 이전에 생성된 마커라 원문을 복구할 수 없어
     스킵 — TTL로 곧 만료되니 손 안 댐).
  2. 각각 설정된 LLM 제공자로 분류 — is_event:false("비행사")면 마커 자체를 DELETE,
     아니면 title/category/summary를 PATCH.
  3. 요청 사이에 간격을 둠(map-it-c8 — 연속 호출 시 타임아웃이 늘어나는
     느낌이었다고 함, 정량 측정은 안 됐지만 보수적으로 둠).

환경변수 (.env):
  MAPIT_WORKER_URL, MAPIT_INGEST_SECRET  — push_to_d1.py와 동일
  TS_BASE_URL, TS_API_KEY, TS_MODEL      — core/llm_ts.py 참고
  GOOGLE_API_KEY, GOOGLE_MODEL           — Gemini 사용 시

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.enrich_categories
  python -m scripts.enrich_categories --reclassify-all   # 이미 분류된 것도 새 규칙으로 재시도(E5, 2026-10-17)
"""

import os
import re
import sys
import time

import requests
from dotenv import load_dotenv

from core.llm_ts import LlmTsError, classify_and_summarize

load_dotenv()

# "비행사"는 일부러 안 넣음 — PATCH 대상이 아니라 DELETE 대상(Worker의
# MARKER_CATEGORIES와 반드시 같은 값으로 맞출 것, deploy/worker/src/index.js).
# 6종 재설계(2026-10-25) — 세미나/강연·행사/공연·동아리 행사 3종을 학술/강연/행사로
# 다시 나눔(동아리 행사는 행사로 흡수), 학과 설명회 신설. 공사/통제는 보통 관리자가
# 직접 등록하지만, Dooray로 오는 진짜 공사 공지도 LLM이 분류할 수 있게 포함.
VALID_CATEGORIES = {"학술", "강연", "공연", "행사", "학과 설명회", "공사/통제"}

REQUEST_INTERVAL_SEC = 2


def _clean_summary(summary: str | None) -> str | None:
    """앞뒤 빈 줄 제거 + 연속 빈 줄은 하나로(E3). 표기를 고치거나 지우지는 않음
    — 틀린 표기는 화면에 글자 그대로 보일 뿐 깨지지 않으므로 손 안 댐."""
    if summary is None:
        return None
    cleaned = re.sub(r"\n{3,}", "\n\n", summary.strip())
    return cleaned or None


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
        "body": {"title": title.strip()[:120], "category": category, "summary": _clean_summary(summary)},
    }


def _request_with_retry(method, url, retries: int = 3, **kwargs):
    """
    GET/PATCH/DELETE 호출 중 하나가 일시적 네트워크 문제(DNS 해석 실패 등)로
    죽으면 그 뒤 배치 전체가 죽는다 — 특히 PATCH/DELETE 직전까지 LLM 호출이
    이미 끝난 상태라면 그 결과가 통째로 날아감(2026-10-14, Windows 작업
    스케줄러 실행에서 실제로 겪음 — mapit-api.dlszing13.workers.dev DNS 해석이
    잠깐 안 됨). LLM 재시도(core/llm_ts.py)와 같은 이유로 여기도 재시도를 둔다.
    """
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            return method(url, **kwargs)
        except requests.exceptions.RequestException as e:
            last_error = e
            print(f"[enrich_categories] {url} 요청 실패(시도 {attempt + 1}/{retries}): {e}")
            if attempt < retries - 1:
                time.sleep(5)
    raise last_error


def main() -> None:
    reclassify_all = "--reclassify-all" in sys.argv
    # hand_edited_fields는 "PATCH로 건드린 칸"을 전부 찍어서, 사람이 admin 화면에서
    # 고친 건지 이 스크립트가 예전에 분류해서 PATCH한 건지 구분을 못 함(2026-10-17
    # 발견 — E5로 재분류하려던 13건 전부 title/summary/category가 찍혀 있어서 그대로
    # 두면 전부 스킵됨). 진짜 사람 수정이 없을 때만(사용자 확인 필요) 이 플래그로
    # 보호를 끄고 완전히 덮어씀.
    ignore_hand_edited = "--ignore-hand-edited" in sys.argv

    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = _request_with_retry(requests.get, f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    if reclassify_all:
        # E5: 이미 category가 붙어 있어도 raw_text만 있으면 전부 다시 분류(새 프롬프트 규칙 적용).
        targets = [m for m in markers if m.get("raw_text")]
    else:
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

        if decision["action"] == "skip":
            skipped.append((marker_id, decision["reason"]))
            print(f"  #{marker_id} 건너뜀: {decision['reason']}")
            continue

        hand_edited = set() if ignore_hand_edited else set(marker.get("hand_edited_fields") or [])

        try:
            if decision["action"] == "delete":
                # 재분류(E5) 중 admin이 손으로 category를 고쳐둔 마커는 "비행사" 재판정을
                # 무시 — 관리자가 행사라고 직접 확정한 걸 LLM이 지우면 안 됨.
                if "category" in hand_edited:
                    skipped.append((marker_id, "손으로 고친 category가 있어서 '비행사' 재판정 무시"))
                    print(f"  #{marker_id} 건너뜀(hand_edited category 보호): {marker['title']}")
                    continue
                _request_with_retry(
                    requests.delete, f"{worker_url}/admin/markers/{marker_id}", headers=headers, timeout=20,
                )
                deleted.append(marker_id)
                print(f"  #{marker_id} 삭제(비행사): {marker['title']}")
            elif decision["action"] == "patch":
                body = {k: v for k, v in decision["body"].items() if k not in hand_edited}
                if not body:
                    skipped.append((marker_id, "title·category·summary 전부 손으로 고쳐져 있어서 보낼 게 없음"))
                    print(f"  #{marker_id} 건너뜀(전부 hand_edited_fields): {marker['title']}")
                    continue
                _request_with_retry(
                    requests.patch,
                    f"{worker_url}/admin/markers/{marker_id}",
                    json=body,
                    headers=headers,
                    timeout=20,
                )
                patched.append(marker_id)
                print(f"  #{marker_id} 분류({body.get('category', marker.get('category'))}): {body.get('title', marker['title'])}")
        except requests.exceptions.RequestException as e:
            # LLM 호출은 이미 끝난 상태라 그 결과를 버리긴 아깝지만, PATCH/DELETE가
            # 끝까지 네트워크 문제면 다음 실행(1시간 뒤)에 이 마커를 처음부터 다시
            # 분류하는 게 재시도 로직을 또 만드는 것보다 단순하다 — 배치는 안 죽임.
            skipped.append((marker_id, f"PATCH/DELETE 네트워크 실패: {e}"))
            print(f"  #{marker_id} 건너뜀(네트워크 실패, 다음 실행에서 재시도): {e}")

    print(f"\n완료: {len(patched)}건 분류, {len(deleted)}건 삭제, {len(skipped)}건 건너뜀.")


if __name__ == "__main__":
    main()
