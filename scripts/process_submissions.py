"""
scripts/process_submissions.py
Map-It — 사용자 제출 큐 처리 (POST /analyze 복구, docs/IMPLEMENTATION.md §4-10)

`POST /submissions`으로 들어온 텍스트/URL 제출을 Worker에서 가져와 기존
`core.extractor.extract_events()` 파이프라인으로 처리한다. 성공하면
`core.ttl_manager.save_event()`로 로컬 임시 DB에 저장한 뒤
`scripts.push_to_d1`를 그대로 재사용해 D1에 반영하고, 제출 상태를 Worker에
되돌려 쓴다. 이메일을 남긴 제출자에게는 처리 결과를 메일로 알린다(Gmail
SMTP, `ingest_dooray.py`와 같은 계정 재사용 — OAuth 불필요, 앱 비밀번호가
IMAP·SMTP 둘 다에서 동작함).

반영 확인 전에 "완료" 메일이 나가지 않도록, D1 push가 끝난 뒤에만 Worker에
결과를 보고하고 메일을 보낸다. Worker는 처리기를 15분간 점유하고, 실행이
중단되면 점유 만료 후 다시 처리할 수 있다.

ingest_dooray.py/ingest_public_boards.py와 같은 패턴 — Worker 호출(네트워크)과
처리 로직(process_pending_submissions)을 분리해서 단위 테스트 가능하게 함.

환경변수 (.env):
  MAPIT_WORKER_URL     예: https://mapit-api.<계정>.workers.dev
  MAPIT_INGEST_SECRET  wrangler secret put INGEST_SECRET 로 넣은 값
  GMAIL_USER           이메일 알림 발신 계정(ingest_dooray.py와 동일, 없으면 알림만 건너뜀)
  GMAIL_APP_PASSWORD   Gmail 앱 비밀번호

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.process_submissions
"""

import os
import smtplib
import time
from email.message import EmailMessage

import requests
from dotenv import load_dotenv

from core.crawler import NoticeFetchError, fetch_notice_text
from core.db import MarkerRecord, SessionLocal
from core.dedup import find_duplicate, load_existing_markers
from core.extractor import extract_events
from core.llm_ts import verify_duplicate
from core.regex_utils import is_map_worthy
from core.telemetry import record_extraction
from core.ttl_manager import save_event
from scripts.enrich_categories import REQUEST_INTERVAL_SEC, decide_action

load_dotenv()

SITE_URL = "https://mapit.recogin.workers.dev"


def _notify(email: str, status: str, result: str) -> None:
    """처리 결과를 메일로 통지한다. 발신 계정이 설정 안 돼 있으면 조용히
    건너뛴다(GMAIL_*는 ingest_dooray.py 실행에 이미 필수라 보통 세팅돼 있음)."""
    user = os.getenv("GMAIL_USER")
    password = os.getenv("GMAIL_APP_PASSWORD")
    if not user or not password:
        return

    msg = EmailMessage()
    msg["From"] = user
    msg["To"] = email
    if status == "done":
        msg["Subject"] = "[Map-It] 제출하신 일정이 지도에 반영됐어요"
        msg.set_content(f"'{result}' 일정이 Map-It 지도에 반영됐습니다.\n{SITE_URL}")
    else:
        msg["Subject"] = "[Map-It] 제출하신 일정을 반영하지 못했어요"
        msg.set_content(f"죄송해요, 제출하신 내용에서 일정 정보를 찾지 못했습니다.\n사유: {result}")

    with smtplib.SMTP("smtp.gmail.com", 587) as smtp:
        smtp.starttls()
        smtp.login(user, password)
        smtp.send_message(msg)


def process_pending_submissions(submissions: list[dict], existing: list[dict] | None = None) -> list[dict]:
    """
    대기 중인 제출 목록(Worker의 GET /admin/submissions/pending 응답)을 받아
    추출·저장까지 실행하고, Worker에 보고할 결과 목록을 반환한다.
    [{"id", "status", "result", "email"}, ...]

    네트워크(Worker 호출·메일 발송)와 분리해서 이 함수만 단위 테스트할 수
    있게 함 — ingest_dooray.ingest_mail_candidates()와 같은 패턴.

    core.dedup.find_duplicate()로 기존 마커와 겹치는지 본다(2026-11-11) — 중복이면
    status는 "done"으로 보고한다(Worker의 /admin/submissions/:id/result가
    done|failed만 받음, docs/DEPLOYMENT.md) — 실패가 아니라 "이미 지도에 있다"는
    뜻이라 제출자에게도 그렇게 안내한다.
    """
    outcomes = []
    existing = list(existing or [])

    for sub in submissions:
        text = sub.get("text") or ""
        url = sub.get("url")

        if not text and url:
            try:
                text = fetch_notice_text(url)
            except NoticeFetchError as e:
                outcomes.append({"id": sub["id"], "status": "failed", "result": str(e), "email": sub.get("email")})
                record_extraction("process_submissions", "", None, error=f"fetch: {e}", meta={"url": url})
                continue

        # 공개 게시판 크롤러와 같은 1차 필터 — 순수 행정 공지/뉴스레터는 마커로 안 만듦.
        if not is_map_worthy(text):
            outcomes.append({
                "id": sub["id"],
                "status": "failed",
                "result": "장소가 있는 행사 공지로 보이지 않아 지도에 올리지 않았습니다.",
                "email": sub.get("email"),
            })
            record_extraction("process_submissions", text, [], error="not map-worthy", meta={"url": url})
            continue

        events = extract_events(text, source_url=url)
        if not events:
            outcomes.append({
                "id": sub["id"],
                "status": "failed",
                "result": "텍스트에서 행사 정보를 추출하지 못했습니다.",
                "email": sub.get("email"),
            })
            record_extraction("process_submissions", text, [], error="no events extracted", meta={"url": url})
            continue

        dup = next((d for e in events if (d := find_duplicate(e, text, existing, verify_fn=verify_duplicate))), None)
        if dup:
            record_extraction("process_submissions", text, events, error=f"duplicate of: {dup.get('title')}", meta={"url": url})
            outcomes.append({
                "id": sub["id"],
                "status": "done",
                "result": f"이미 지도에 등록된 행사와 같아 보여 따로 추가하지 않았습니다({dup.get('title')}).",
                "email": sub.get("email"),
            })
            continue

        titles = []
        marker_ids = []
        for event in events:
            event.id = save_event(event)
            marker_ids.append(event.id)
            titles.append(event.title)
            existing.append(event.model_dump())
        record_extraction("process_submissions", text, events, saved_ids=[e.id for e in events], meta={"url": url})
        outcomes.append({
            "id": sub["id"],
            "status": "done",
            "result": ", ".join(titles),
            "email": sub.get("email"),
            "marker_ids": marker_ids,
        })

    return outcomes


def process_once(
    worker_url: str | None = None,
    secret: str | None = None,
    *,
    claim_limit: int = 50,
    enrich: bool = False,
) -> int:
    worker_url = (worker_url or os.environ["MAPIT_WORKER_URL"]).rstrip("/")
    secret = secret or os.environ["MAPIT_INGEST_SECRET"]
    if not isinstance(claim_limit, int) or not 1 <= claim_limit <= 50:
        raise ValueError("claim_limit must be between 1 and 50")
    headers = {"Authorization": f"Bearer {secret}"}

    claim_response = requests.post(
        f"{worker_url}/admin/submissions/claim?limit={claim_limit}",
        headers=headers,
        timeout=20,
    )
    claim_response.raise_for_status()
    claim = claim_response.json()
    pending = claim.get("submissions")
    claim_token = claim.get("claim_token")
    if not isinstance(pending, list) or not isinstance(claim_token, str) or not claim_token:
        raise RuntimeError("제출 점유 응답 형식이 올바르지 않습니다.")
    if not pending:
        return 0

    print(f"제출 {len(pending)}건을 처리합니다...")
    outcomes = process_pending_submissions(pending, load_existing_markers())

    # 노트북 DB의 다른 수집 데이터가 제보 처리에 섞여 배포되지 않도록,
    # 이번 제보에서 새로 만든 마커만 D1으로 올린다.
    marker_ids = sorted({marker_id for outcome in outcomes for marker_id in outcome.get("marker_ids", [])})
    if marker_ids:
        from scripts.push_to_d1 import main as push_to_d1_main
        push_to_d1_main(marker_ids=marker_ids)

    for outcome in outcomes:
        result_response = requests.post(
            f"{worker_url}/admin/submissions/{outcome['id']}/result",
            json={
                "claim_token": claim_token,
                "status": outcome["status"],
                "result": outcome["result"],
            },
            headers=headers,
            timeout=20,
        )
        result_response.raise_for_status()
        if outcome["email"]:
            try:
                _notify(outcome["email"], outcome["status"], outcome["result"])
            except Exception as e:  # noqa: BLE001 — 메일 발송 실패로 전체를 죽이지 않는다
                # 공개 레포 Actions 로그에 남으므로 제보자 이메일 대신 제출 id만 찍는다.
                print(f"  메일 발송 실패(제출 {outcome['id']}): {e}")

    if enrich and marker_ids:
        d1_ids = _resolve_d1_ids(worker_url, secret, marker_ids)
        enrich_submission_markers(worker_url, secret, d1_ids)

    failed = [o for o in outcomes if o["status"] == "failed"]
    done_count = sum(1 for o in outcomes if o["status"] == "done")
    print(f"\n완료: {done_count}/{len(outcomes)}건 반영됨.")
    if failed:
        print(f"추출 실패 ({len(failed)}건):")
        for o in failed:
            print(f"  - #{o['id']}: {o['result']}")
    return len(outcomes)


def _resolve_d1_ids(worker_url: str, secret: str, local_marker_ids: list[int]) -> list[int]:
    """로컬 markers.db의 id는 D1의 id와 전혀 다른 시퀀스다(D1은 natural_key로
    upsert하면서 자기 autoincrement를 새로 매김, POST /admin/ingest 응답도 id
    매핑을 안 돌려줌) — 2026-12-02, 동아리연합회 인스타 캘린더 수동 등록 중
    enrich_submission_markers(local_marker_ids)가 아무것도 못 찾는 걸로 발견.
    로컬 DB가 비어있는 채 한 번만 도는 상황이 아니면(실제로는 오래 누적된
    로컬 DB라 둘이 거의 항상 어긋남) 지금까지 운영 제보 보강이 조용히 전부
    안 됐을 가능성이 있음. source_url(있으면)·없으면 (title, date_start)로
    실제 D1 id를 되찾는다."""
    with SessionLocal() as session:
        local_rows = [
            (m.source_url, m.title, m.date_start)
            for m in session.query(MarkerRecord).filter(MarkerRecord.id.in_(local_marker_ids)).all()
        ]

    try:
        response = requests.get(
            f"{worker_url}/admin/markers",
            headers={"Authorization": f"Bearer {secret}"},
            timeout=20,
        )
        response.raise_for_status()
    except requests.exceptions.RequestException as e:
        print(f"D1 id 조회 실패; 보강을 건너뜁니다: {e}")
        return []

    remote = response.json()
    by_source_url = {m["source_url"]: m["id"] for m in remote if m.get("source_url")}
    by_title_date = {(m.get("title"), m.get("date_start")): m["id"] for m in remote}

    resolved = []
    for source_url, title, date_start in local_rows:
        d1_id = by_source_url.get(source_url) if source_url else None
        if d1_id is None:
            d1_id = by_title_date.get((title, date_start))
        if d1_id is not None:
            resolved.append(d1_id)
    return resolved


def enrich_submission_markers(worker_url: str, secret: str, marker_ids: list[int]) -> None:
    """Run the existing title/category/summary LLM only for markers from this submission."""
    headers = {"Authorization": f"Bearer {secret}"}
    try:
        response = requests.get(f"{worker_url}/admin/markers", headers=headers, timeout=20)
        response.raise_for_status()
    except requests.exceptions.RequestException as e:
        print(f"LLM 보강 대상 조회 실패; 시간별 보강에 맡깁니다: {e}")
        return

    marker_ids_set = set(marker_ids)
    markers = {marker["id"]: marker for marker in response.json() if marker.get("id") in marker_ids_set}
    for index, marker_id in enumerate(marker_ids):
        if index:
            time.sleep(REQUEST_INTERVAL_SEC)
        marker = markers.get(marker_id)
        if not marker or marker.get("category") or not marker.get("raw_text"):
            continue

        decision = decide_action(marker)
        if decision["action"] == "skip":
            print(f"LLM 보강 건너뜀(정규식 추출값 유지) #{marker_id}: {decision['reason']}")
            continue

        if decision["action"] == "delete":
            print(f"LLM 즉시 보강에서 비행사 판정 보류(시간별 작업에 위임) #{marker_id}")
            continue

        hand_edited = set(marker.get("hand_edited_fields") or [])
        body = {key: value for key, value in decision["body"].items() if key not in hand_edited}
        if not body:
            continue
        try:
            patch_response = requests.patch(
                f"{worker_url}/admin/markers/{marker_id}",
                json=body,
                headers=headers,
                timeout=20,
            )
            patch_response.raise_for_status()
        except requests.exceptions.RequestException as e:
            print(f"LLM 보강 저장 실패 #{marker_id}; 시간별 재시도에 맡깁니다: {e}")
        else:
            print(f"LLM 보강 완료 #{marker_id}: {body.get('title', marker['title'])}")


def main() -> None:
    process_once()


if __name__ == "__main__":
    main()
