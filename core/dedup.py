"""
core/dedup.py
Map-It — 여러 수집 경로 공용 중복 마커 판정 (2026-11-11)

원래 scripts/ingest_dooray.py에만 있던 "같은 공지의 후속 메일이 별도 마커로
생기는 문제" 대응 로직을 뽑아서 공용화함(사용자 제보 — 포털·세미나·제출 큐
경로엔 이 체크 자체가 없어서, 출처가 다르면 겹쳐서 올라가는 문제가 계속
발생). ingest_dooray.py/ingest_public_boards.py/ingest_seminars.py/
process_submissions.py가 전부 이 모듈의 find_duplicate()를 쓴다.

판정 2단계:
  1. 제목 토큰(4글자+, 흔한 단어 제외)이 겹치면 — 기존에 쓰던 기준, 그대로
     확정 중복(LLM 불필요, 비용 안 씀).
  2. 날짜·시작시각·장소(건물코드 또는 location_raw)가 전부 같은데 제목
     토큰은 안 겹치면(번역/표기 차이로 완전히 다른 제목인 경우, 사용자
     제보 — "출처 다양해서 remind 표시 없는 경우 핀이 겹쳐서 섬") — 애매하니
     LLM에 두 원문을 같이 보여주고 "같은 행사인지"만 물어봄(verify_fn).
     LLM이 없거나(verify_fn=None) 호출이 실패하면 중복 아님으로 보수적으로
     처리 — 잘못 걸러서 진짜 행사를 지우는 것보다 중복 하나 남는 게 낫다.
"""

import os
import re

import requests

from core.notify import notify_slack
from core.ttl_manager import get_active_markers

_TITLE_TOKEN_RE = re.compile(r"[가-힣A-Za-z]{4,}")
_GENERIC_TOKENS = {
    "KAIST", "SEMINAR", "WORKSHOP", "LECTURE", "SPECIAL", "SYMPOSIUM",
    "카이스트", "심포지엄", "오리엔테이션", "컨퍼런스", "콜로키움",
}


def _title_tokens(title: str | None) -> set[str]:
    return {t.upper() for t in _TITLE_TOKEN_RE.findall(title or "")} - _GENERIC_TOKENS


def load_existing_markers() -> list[dict]:
    """로컬 DB + 배포 D1(GET /markers) 둘 다. CI 러너는 markers.db가 매번 새로
    생겨서 D1을 같이 봐야 실제 중복을 잡는다. D1 조회 실패는 수집을 막지 않음.
    ingest_dooray.py/ingest_public_boards.py/ingest_seminars.py/
    process_submissions.py가 수집 시작 시 한 번씩 불러서 find_duplicate()에
    넘긴다."""
    existing = [e.model_dump() for e in get_active_markers()]
    worker_url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    if worker_url:
        try:
            resp = requests.get(f"{worker_url}/markers", timeout=10)
            resp.raise_for_status()
            existing += resp.json()
        except Exception as e:
            print(f"[dedup] D1 마커 조회 실패, 로컬 DB만 비교: {e}")
    return existing


def _same_location(code_a, raw_a, code_b, raw_b) -> bool:
    if code_a and code_b:
        return code_a == code_b
    if raw_a and raw_b:
        return raw_a.strip() == raw_b.strip()
    return False


def find_duplicate(event, raw_text: str, existing: list[dict], verify_fn=None) -> dict | None:
    """
    event(core.schema.Event, 저장 전) + raw_text(원문)가 existing(기존 마커
    dict 목록, GET /markers 응답과 같은 모양)의 어느 것과 같은 행사인지 찾는다.
    같은 행사로 보이면 그 기존 마커 dict를, 아니면 None을 돌려준다.

    verify_fn(raw_text_a, raw_text_b) -> {"same_event": bool, ...}를 넘기면
    2단계(시간/장소 일치, 제목 불일치) 판정에 쓴다 — core.llm_ts.verify_duplicate
    가 이 모양. 안 넘기면 2단계는 건너뛰고 1단계(제목 토큰)만 본다.
    """
    tokens = _title_tokens(event.title)
    for m in existing:
        if event.date_start != m.get("date_start"):
            continue

        if tokens & _title_tokens(m.get("title")):
            return m

        time_match = bool(event.time_start) and event.time_start == m.get("time_start")
        loc_match = _same_location(
            event.building_code, event.location_raw, m.get("building_code"), m.get("location_raw")
        )
        if time_match and loc_match and verify_fn is not None:
            try:
                result = verify_fn(raw_text, m.get("raw_text") or "")
            except Exception as e:  # noqa: BLE001 — LLM 실패는 중복 아님으로(보수적)
                # 조용히 넘어가면 GOOGLE_API_KEY 누락·Gemini 429 같은 문제가 계속
                # 반복돼도 눈치채기 어려움(2026-11-27, map-it-backend 발견) — 판정
                # 자체는 그대로 보수적으로 "중복 아님" 처리하되, 애매한 건이었다는
                # 사실은 Slack으로 사람에게 알려서 수동 확인 기회를 준다.
                notify_slack(
                    f"⚠️ 중복 2차 판정(LLM) 실패 — 중복 아님으로 보수 처리함. "
                    f"새 마커 '{event.title}' vs 기존 #{m.get('id')} '{m.get('title')}'. "
                    f"오류: {e}"
                )
                continue
            if isinstance(result, dict) and result.get("same_event") is True:
                return m

    return None
