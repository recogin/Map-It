"""
scripts/verify_event_datetime.py
Map-It — 정규식이 뽑은 날짜/시간을 LLM으로 사후 검증 (2026-10-25, 사용자 제보 —
"정규식 못 믿겠다")

core/regex_utils.py의 날짜/시간 추출은 실데이터로 계속 깨지는 화이트리스트
구조라(docs/OPEN_ITEMS.md §1) 전면 LLM 교체를 검토했지만, 날짜/시간은 지도
렌더링에 필수인 필드라 KVPN 전용 로컬 LLM(core/llm_ts.py)이 돌 때까지
기다려야 해서 "수집 즉시 지도에 뜸" 구조가 깨짐 — 그래서 정규식은 1차
추출로 그대로 두고, 이 스크립트가 사후 검증만 한다. LLM이 틀렸다고 보면
교정하지 않고 Slack으로 알림만 보낸다(사람이 admin에서 직접 확인).

enrich_categories.py와 같은 이유로 KVPN 전용 TS 서버를 쓰기 때문에 CI가
아니라 사용자 PC에서 Windows 작업 스케줄러로 돌려야 한다 — 아직 스케줄
등록 전이면 enrich_categories.py와 같은 주기로 추가할 것.

흐름:
  1. GET /admin/markers — raw_text 있고, created_at이 최근(기본 48시간
     이내)인 것만 대상(오래된 마커를 매번 다시 검증하면 느리고 중복
     알림만 쌓임 — food/category처럼 "한 번 비었다가 채워지는" 필드가
     아니라 날짜/시간은 항상 값이 있어서 "아직 안 본 것"을 구분할 다른
     방법이 없어 시간 창으로 대신함).
  2. hand_edited_fields에 date_start/date_end/time_start/time_end 중
     하나라도 있으면 날짜/시간 판정은 건너뜀, daily_recurring이 있으면
     매일반복 판정은 건너뜀, room/location_raw 중 하나라도 있으면 장소
     판정은 건너뜀(셋 다 있으면 LLM 호출 자체를 안 함).
  3. verify_datetime()으로 두 가지를 한 번에 판정 — ① 날짜/시간 자체가
     틀렸는지, ② "여러 날 걸친 하나의 연속 행사"인데 daily_recurring=false인
     게 맞는지, 아니면 실은 "매일 같은 시간 반복"이라 true여야 하는지
     (2026-10-27, 사용자 제보 — "창업인 동반성장 Fair"처럼 이틀간 매일
     13:00~16:00인 행사가 연속 행사로 보일 수 있는 문제. 두 문제는 원인과
     조치가 완전히 다르므로 Slack 알림에서도 섞지 않고 구분함).
  4. 모든 마커를 verify_location()으로 "건물 이름만 있고 세부 장소가 없는지"
     + "건물 자체를 못 찾았는지" 판정(2026-10-29, 사용자 제보 — 실사례 6건을
     core/regex_utils.py 패턴 보강으로 고쳤지만, 정규식 구조상 또 다른
     새 표기가 나오면 또 놓칠 수 있어서 날짜/시간과 같은 안전망을 둠).
     2026-11-04 전엔 building_code 없는 마커를 호출부가 걸러서, 건물명 자체를
     정규식이 못 찾은 경우(영문 표기 등, 실사례: 마커 652)가 이 안전망을
     전혀 안 거쳤음 — 걸러내지 않고 VERIFY_LOCATION_SYSTEM_PROMPT가 건물
     누락도 같이 판정하도록 넓힘. building_code/building_name/lat/lng/
     room/location_raw 전부 PATCH API가 아직 없어서(날짜/시간과 같은 사정)
     교정은 못 하고 Slack 알림만.
  5. 셋 중 하나라도 있으면 Slack으로 종류별 건수 + 마커별 사유 알림
     (0건이면 알림 없음).

환경변수 (.env): MAPIT_WORKER_URL, MAPIT_INGEST_SECRET, TS_BASE_URL,
TS_API_KEY, TS_MODEL, SLACK_WEBHOOK_URL(선택 — core.notify 참고)

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.verify_event_datetime
  python -m scripts.verify_event_datetime --hours 72   # 검사 범위 넓히기
"""

import os
import sys
import time
from datetime import datetime, timedelta, timezone

import requests
from dotenv import load_dotenv

from core.llm_ts import LlmTsError, verify_datetime, verify_location
from core.notify import notify_slack

load_dotenv()

REQUEST_INTERVAL_SEC = 2  # enrich_categories.py와 같은 이유(연속 호출 시 타임아웃 느낌)
_DATETIME_FIELDS = ("date_start", "date_end", "time_start", "time_end")
_LOCATION_FIELDS = ("room", "location_raw")


def _recent_cutoff(hours: int) -> datetime:
    return datetime.now(timezone.utc) - timedelta(hours=hours)


def _created_at(marker: dict) -> datetime | None:
    """created_at은 출처에 따라 형식이 다르다 — Worker(B12 등)가 쓴 건 UTC "Z" 붙은
    ISO(2026-10-18T15:13:05.716Z), Python 자동 수집(core.ttl_manager)이 쓴 건
    tz 정보 없는 naive(2026-10-21T11:00:44.753296) — 둘을 그냥 비교하면
    "offset-naive and offset-aware" TypeError가 남(2026-11-01, preselect_vague_markers
    실행 중 재현). naive는 UTC로 간주해서 항상 tz-aware로 맞춘다."""
    raw = marker.get("created_at")
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def decide_datetime_action(marker: dict, verify_fn=verify_datetime) -> dict:
    """마커 1건의 날짜/시간·매일반복을 검증한다(네트워크 Slack 알림은 아직 안
    함 — enrich_categories.decide_action과 같은 패턴). 둘은 서로 독립이라
    각각 손으로 고친 쪽만 따로 건너뜀 — 둘 다 손으로 고쳐졌을 때만 LLM
    호출 자체를 생략."""
    hand_edited = set(marker.get("hand_edited_fields") or [])
    skip_datetime = bool(hand_edited & set(_DATETIME_FIELDS))
    skip_recurring = "daily_recurring" in hand_edited

    if skip_datetime and skip_recurring:
        return {"action": "skip", "reason": "손으로 고친 날짜/시간/매일반복이 있어서 건너뜀"}

    try:
        result = verify_fn(
            marker["raw_text"], marker.get("date_start"), marker.get("date_end"),
            marker.get("time_start"), marker.get("time_end"),
            marker.get("is_multiday", False), marker.get("daily_recurring", False),
        )
    except LlmTsError as e:
        return {"action": "skip", "reason": f"LLM 호출 실패: {e}"}

    if not isinstance(result, dict) or "ok" not in result or "daily_recurring_ok" not in result:
        return {"action": "skip", "reason": "LLM 응답이 올바른 JSON이 아님"}

    datetime_reason = None
    if not skip_datetime and not result["ok"]:
        datetime_reason = result.get("reason") or "사유 없음"

    recurring_reason = None
    if not skip_recurring and not result["daily_recurring_ok"]:
        recurring_reason = result.get("daily_recurring_reason") or "사유 없음"

    if datetime_reason is None and recurring_reason is None:
        return {"action": "ok"}
    return {"action": "flag", "datetime_reason": datetime_reason, "recurring_reason": recurring_reason}


def decide_location_action(marker: dict, verify_fn=verify_location) -> dict:
    """마커 1건의 장소 상세정보를 검증한다. building_code가 없는 마커도 대상 —
    2026-11-04 전엔 호출부가 그런 마커를 걸러서, 정규식이 건물명 자체를 못 찾은
    경우(영문 표기 등)가 LLM 안전망을 전혀 안 거쳤음(실사례: 마커 652 "KAIST
    Natural Science Building" 영문 표기, 사용자 제보로 발견). VERIFY_LOCATION_SYSTEM_PROMPT가
    건물 누락 여부도 같이 판정하도록 넓어져서 더 이상 걸러낼 필요 없음."""
    hand_edited = set(marker.get("hand_edited_fields") or [])
    if hand_edited & set(_LOCATION_FIELDS):
        return {"action": "skip", "reason": "손으로 고친 장소가 있어서 건너뜀"}

    try:
        result = verify_fn(
            marker["raw_text"], marker.get("building_name"),
            marker.get("room"), marker.get("location_raw"),
        )
    except LlmTsError as e:
        return {"action": "skip", "reason": f"LLM 호출 실패: {e}"}

    if not isinstance(result, dict) or "ok" not in result:
        return {"action": "skip", "reason": "LLM 응답이 올바른 JSON이 아님"}

    if result["ok"]:
        return {"action": "ok"}
    return {"action": "flag", "reason": result.get("reason") or "사유 없음"}


def _request_with_retry(method, url, retries: int = 3, **kwargs):
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            return method(url, **kwargs)
        except requests.exceptions.RequestException as e:
            last_error = e
            print(f"[verify_event_datetime] {url} 요청 실패(시도 {attempt + 1}/{retries}): {e}")
            if attempt < retries - 1:
                time.sleep(5)
    raise last_error


def fetch_markers(worker_url: str, headers: dict) -> list[dict]:
    return _request_with_retry(requests.get, f"{worker_url}/admin/markers", headers=headers, timeout=20).json()


def select_recent_targets(markers: list[dict], hours: int) -> list[dict]:
    cutoff = _recent_cutoff(hours)
    return [
        m for m in markers
        if m.get("raw_text") and (created := _created_at(m)) and created >= cutoff
    ]


def main() -> None:
    hours = 48
    if "--hours" in sys.argv:
        hours = int(sys.argv[sys.argv.index("--hours") + 1])

    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = fetch_markers(worker_url, headers)
    targets = select_recent_targets(markers, hours)

    # LLM 서버가 일시적으로 없을 때(KVPN 전용 TS 서버 — 정전 등) 대상을 미리
    # 추려두고 서버 복구 후 그 목록만 돌리기 위한 경로(2026-10-30, scripts/
    # preselect_vague_markers.py가 만든 파일). 전체 재검증보다 빠르고 중복 Slack
    # 알림도 안 쌓임.
    if "--ids-file" in sys.argv:
        import json
        ids_path = sys.argv[sys.argv.index("--ids-file") + 1]
        with open(ids_path, encoding="utf-8") as f:
            wanted_ids = set(json.load(f)["marker_ids"])
        targets = [m for m in targets if m["id"] in wanted_ids]

    if not targets:
        print(f"검증할 마커가 없습니다(최근 {hours}시간 이내 생성 + raw_text 있는 것 기준).")
        return

    print(f"마커 {len(targets)}건을 검증합니다...")
    datetime_flagged, recurring_flagged, location_flagged, skipped = [], [], [], []

    for i, marker in enumerate(targets):
        if i > 0:
            time.sleep(REQUEST_INTERVAL_SEC)

        decision = decide_datetime_action(marker)
        marker_id = marker["id"]

        if decision["action"] == "skip":
            skipped.append((marker_id, decision["reason"]))
        elif decision["action"] == "ok":
            print(f"  #{marker_id} 날짜/시간 정상: {marker['title']}")
        else:
            if decision["datetime_reason"]:
                datetime_flagged.append((marker_id, marker["title"], decision["datetime_reason"]))
                print(f"  #{marker_id} 날짜/시간 확인 필요: {marker['title']} — {decision['datetime_reason']}")
            if decision["recurring_reason"]:
                recurring_flagged.append((marker_id, marker["title"], decision["recurring_reason"]))
                print(f"  #{marker_id} 매일반복 확인 필요: {marker['title']} — {decision['recurring_reason']}")

        time.sleep(REQUEST_INTERVAL_SEC)
        loc_decision = decide_location_action(marker)
        if loc_decision["action"] == "skip":
            skipped.append((marker_id, loc_decision["reason"]))
        elif loc_decision["action"] == "ok":
            print(f"  #{marker_id} 장소 정상: {marker['title']}")
        else:
            location_flagged.append((marker_id, marker["title"], loc_decision["reason"]))
            print(f"  #{marker_id} 장소 확인 필요: {marker['title']} — {loc_decision['reason']}")

    print(
        f"\n완료: 날짜/시간 {len(datetime_flagged)}건, 매일반복 {len(recurring_flagged)}건, "
        f"장소 {len(location_flagged)}건 확인 필요, {len(skipped)}건 건너뜀."
    )

    if datetime_flagged or recurring_flagged or location_flagged:
        lines = ["Map-It — 날짜/시간/장소 자동 검증 결과:"]

        def _section(title: str, items: list) -> None:
            lines.append(f"\n{title} {len(items)}건:")
            for marker_id, marker_title, reason in items[:5]:
                lines.append(f"· #{marker_id} {marker_title} — {reason}")
            if len(items) > 5:
                lines.append(f"...외 {len(items) - 5}건")

        if datetime_flagged:
            _section("날짜/시간 자체가 틀린 것 같은 행사", datetime_flagged)
        if recurring_flagged:
            _section("연속/매일반복 구분이 틀린 것 같은 행사", recurring_flagged)
        if location_flagged:
            _section("세부 장소 정보가 부족한 것 같은 행사", location_flagged)
        lines.append(f"\n{worker_url}/admin")
        notify_slack("\n".join(lines))


if __name__ == "__main__":
    main()
