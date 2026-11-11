"""
scripts/fill_missing_location.py
Map-It — 정규식이 장소를 하나도 못 찾은 마커에 OCR+최후 수단 보완 (2026-11-11)

사용자 요청 — building_code·location_raw·room이 전부 null인 마커 중
image_url(포스터)이 있는 것만 대상으로 한다. 순서:
  1. 포스터 이미지를 OCR(core.ocr.ocr_image_url)해서 raw_text와 합친 텍스트로
     장소 추출 패턴(core.regex_utils의 extract_location_raw/extract_building_code/
     extract_room)을 다시 돌린다 — extract_events_regex() 전체가 아니라 장소
     관련 함수만 골라 쓴다(날짜·제목 등 이미 정해진 값은 안 건드림).
  2. building_code를 찾으면 core.geocoder로 좌표까지 바로 붙여서 PATCH.
  3. 그래도 못 찾으면(포스터에도 구체적 장소가 없는 경우, 예: 건강달리기
     대회처럼 외부 등록 링크만 있는 공지) core.regex_utils.extract_start_point()로
     "OO 앞에서 집결/출발" 같은 시작 지점 문구만 최후 수단으로 찾는다 — 이건
     원본 raw_text 기준(OCR 텍스트는 품질이 들쭉날쭉해서 이 최후 수단 단계에는
     안 씀). 건물로 확정 짓지 않고 location_raw에 그 문구만 담아서 PATCH
     (room/building_code/lat/lng는 그대로 null — 핀은 못 찍어도 상세 화면
     텍스트로는 보임).
  4. 그래도 없으면 손 안 대고 Slack으로만 알림.

LLM 불필요 — OCR+정규식 재적용이라 core/llm_ts.py 의존 없음. 그래도 이미지
다운로드+OCR이 있어서 scripts/run_enrich_categories.bat에 묶어서 로컬
스케줄로 돈다(Tesseract 로컬 설치 필요, scripts/ocr_portal_facility.py와 동일).

실행: python -m scripts.fill_missing_location
"""

import os

import requests
from dotenv import load_dotenv

from core.geocoder import geocode_building_code, resolve_building
from core.notify import notify_slack
from core.ocr import ocr_image_url
from core.regex_utils import (
    extract_building_code,
    extract_location_raw,
    extract_room,
    extract_start_point,
    strip_contact_fields,
)

load_dotenv()


def find_targets(markers: list[dict]) -> list[dict]:
    return [
        m
        for m in markers
        if not m.get("building_code")
        and not m.get("location_raw")
        and not m.get("room")
        and m.get("image_url")
        and m.get("raw_text")
        and not m.get("ended")
    ]


def _resolve_location(text: str) -> dict | None:
    """extractor_regex.py와 같은 순서로 장소를 뽑는다. 아무것도 못 찾으면 None."""
    location_raw = extract_location_raw(text)
    raw_building = (location_raw and extract_building_code(location_raw)) or extract_building_code(
        strip_contact_fields(text)
    )
    building_code, building_name = resolve_building(raw_building) if raw_building else (None, None)
    room = extract_room(location_raw) or extract_room(text)

    if not building_code and not location_raw and not room:
        return None

    body = {}
    if location_raw:
        body["location_raw"] = location_raw
    if room:
        body["room"] = room
    if building_code:
        body["building_code"] = building_code
        body["building_name"] = building_name
        geo = geocode_building_code(building_code)
        if geo:
            body["lat"] = geo["lat"]
            body["lng"] = geo["lng"]
            body["geocode_source"] = geo["source"]
    return body


def decide_fill(marker: dict, ocr_fn=ocr_image_url) -> dict:
    """반환: {"action": "patch", "body": {...}, "via": "ocr"|"start_point"} |
    {"action": "skip", "reason": "..."}."""
    ocr_text = ocr_fn(marker["image_url"])
    combined = f"{marker['raw_text']}\n{ocr_text}"

    body = _resolve_location(combined)
    if body:
        return {"action": "patch", "body": body, "via": "ocr"}

    start_point = extract_start_point(marker["raw_text"])
    if start_point:
        return {"action": "patch", "body": {"location_raw": start_point}, "via": "start_point"}

    return {"action": "skip", "reason": "OCR+원문 둘 다 장소 정보 없음"}


def main() -> None:
    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = requests.get(f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    targets = find_targets(markers)

    if not targets:
        print("장소 보완할 마커가 없습니다(장소 전부 비어있고 포스터 있는 것 기준).")
        return

    print(f"마커 {len(targets)}건의 장소를 OCR로 보완합니다...")
    filled, skipped = [], []

    for marker in targets:
        decision = decide_fill(marker)
        marker_id = marker["id"]

        if decision["action"] == "skip":
            skipped.append((marker_id, decision["reason"]))
            print(f"  #{marker_id} 건너뜀: {decision['reason']}")
            continue

        # building_code/lat/lng/geocode_source는 PATCH가 아직 안 받아서(SQL 전용,
        # docs/OPEN_ITEMS.md 참고) 그 필드들은 wrangler d1 execute로 사람이 직접
        # 반영해야 함 — 여기선 PATCH 가능한 location_raw/room만 보낸다.
        patchable = {k: v for k, v in decision["body"].items() if k in ("location_raw", "room")}
        if patchable:
            requests.patch(
                f"{worker_url}/admin/markers/{marker_id}", json=patchable, headers=headers, timeout=20
            ).raise_for_status()
        filled.append((marker_id, marker["title"], decision["via"], decision["body"]))
        print(f"  #{marker_id} 채움({decision['via']}): {decision['body']} — {marker['title']}")

    print(f"\n완료: {len(filled)}건 채움, {len(skipped)}건 건너뜀.")

    if filled:
        needs_sql = [f for f in filled if "building_code" in f[3]]
        lines = [f"- id={mid} {title} ({via}) → {body}" for mid, title, via, body in filled[:5]]
        more = f"\n...외 {len(filled) - 5}건" if len(filled) > 5 else ""
        sql_note = (
            f"\n⚠️ {len(needs_sql)}건은 building_code/좌표까지 찾았지만 PATCH가 그 필드를 안 받아서 "
            "SQL로 직접 반영 필요(docs/OPEN_ITEMS.md)"
            if needs_sql
            else ""
        )
        notify_slack(
            "🖼️ OCR/최후 수단으로 장소 채움\n" + "\n".join(lines) + more + sql_note
        )


if __name__ == "__main__":
    main()
