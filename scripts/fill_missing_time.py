"""
scripts/fill_missing_time.py
Map-It — 정규식이 못 찾은 time_start/time_end를 LLM으로 보완 (2026-11-11)

사용자 제보 — "시간 정보 없는 행사들이 계속 나온다, LLM으로 보완하기로 한 거
아니었냐". 조사해보니 기존 verify_event_datetime.py는 정규식 값이 "맞는지"만
판정하고 교정은 안 하는 설계였음(core/llm_ts.py의 verify_datetime() 참고) — 그래서
time_start가 애초에 null이면 Slack 알림만 가고 아무도 안 채웠음.

이 스크립트는 그 틈을 메운다: time_start/time_end가 둘 다 null인 마커만(정규식이
완전히 못 찾은 경우) core/llm_ts.py의 fill_missing_time()을 불러서 원문 기준으로
값을 받고, 값이 있으면 바로 PATCH한다. verify_event_datetime.py와 달리 여기는
LLM이 지어낸 값이 사람 확인 없이 바로 라이브로 나간다 — 그래서:
  - 정규식이 "아예 못 찾은" 경우만 다룬다(정규식 값이 있는데 의심되는 건
    여전히 verify_event_datetime.py/사람 확인 몫).
  - 프롬프트가 원문에 구체적 시각이 없으면 반드시 null로 답하라고 못박음
    (core/llm_ts.py 주석 참고) — 모르면 null이 안전.
  - 실제로 값을 채운 건마다 Slack으로 알려서 사후 확인 가능하게 함.

LLM 호출 필요(Gemini 또는 KVPN 전용 TS 서버, core/llm_ts.py 참고) — 그래서
scripts/run_enrich_categories.bat에 묶어서 로컬 스케줄로 돈다.

실행: python -m scripts.fill_missing_time
"""

import os
import re
import time

import requests
from dotenv import load_dotenv

from core.llm_ts import LlmTsError, fill_missing_time
from core.notify import notify_slack

load_dotenv()

REQUEST_INTERVAL_SEC = 2
_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def find_targets(markers: list[dict]) -> list[dict]:
    """time_start·time_end 둘 다 비어있고, 사람이 그 칸을 직접 비워둔 게
    아니고(hand_edited_fields 보호), 이미 끝난 행사가 아닌 것만 대상."""
    return [
        m
        for m in markers
        if m.get("raw_text")
        and m.get("date_start")
        and not m.get("time_start")
        and not m.get("time_end")
        and not m.get("ended")
        and not ({"time_start", "time_end"} & set(m.get("hand_edited_fields") or []))
    ]


def decide_fill(marker: dict, fill_fn=fill_missing_time) -> dict:
    """반환: {"action": "patch", "body": {...}} | {"action": "skip", "reason": "..."}."""
    try:
        result = fill_fn(marker["raw_text"], marker.get("date_start"))
    except LlmTsError as e:
        return {"action": "skip", "reason": f"LLM 호출 실패: {e}"}

    if not isinstance(result, dict):
        return {"action": "skip", "reason": "LLM 응답이 JSON 객체가 아님"}

    time_start = result.get("time_start")
    if not time_start:
        return {"action": "skip", "reason": "원문에 구체적 시각 없음(LLM 판정)"}
    if not isinstance(time_start, str) or not _HHMM_RE.match(time_start):
        return {"action": "skip", "reason": f"time_start 형식이 HH:MM 아님: {time_start!r}"}

    time_end = result.get("time_end")
    if time_end is not None and (not isinstance(time_end, str) or not _HHMM_RE.match(time_end)):
        return {"action": "skip", "reason": f"time_end 형식이 HH:MM 아님: {time_end!r}"}

    body = {"time_start": time_start}
    if time_end:
        body["time_end"] = time_end
    return {"action": "patch", "body": body}


def main() -> None:
    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = requests.get(f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    targets = find_targets(markers)

    if not targets:
        print("시간 보완할 마커가 없습니다(time_start·time_end 둘 다 비어있는 것 기준).")
        return

    print(f"마커 {len(targets)}건의 시간을 보완합니다...")
    filled, skipped = [], []

    for i, marker in enumerate(targets):
        if i > 0:
            time.sleep(REQUEST_INTERVAL_SEC)

        decision = decide_fill(marker)
        marker_id = marker["id"]

        if decision["action"] == "skip":
            skipped.append((marker_id, decision["reason"]))
            print(f"  #{marker_id} 건너뜀: {decision['reason']}")
            continue

        requests.patch(
            f"{worker_url}/admin/markers/{marker_id}",
            json=decision["body"],
            headers=headers,
            timeout=20,
        ).raise_for_status()
        filled.append((marker_id, marker["title"], decision["body"]))
        print(f"  #{marker_id} 채움: {decision['body']} — {marker['title']}")

    print(f"\n완료: {len(filled)}건 채움, {len(skipped)}건 건너뜀.")

    if filled:
        lines = [f"- id={mid} {title} → {body}" for mid, title, body in filled[:5]]
        more = f"\n...외 {len(filled) - 5}건" if len(filled) > 5 else ""
        notify_slack(
            "🕐 정규식이 못 찾은 시간을 LLM이 채움 (사람 확인 없이 바로 반영됨)\n"
            + "\n".join(lines) + more
        )


if __name__ == "__main__":
    main()
