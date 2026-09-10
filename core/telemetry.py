"""
core/telemetry.py
Map-It — 파이프라인 텔레메트리 (2주차 피드백 3 "로깅 시스템 구축", 이슈 #12)

`/analyze` 와 `ingest_*` 스크립트가 공지 1건을 처리할 때마다 JSON Lines 한 줄을
`logs/pipeline.jsonl` 에 남긴다. 목적:

- 배포 후 실사용 데이터 — 어떤 소스가 얼마나 들어오고, 무엇이 실패하는가
- 추출 정확도 평가(`docs/EVALUATION.md`)의 원자재 — 실패 케이스가 자동으로 모임
- 지오코딩 미스(건물 코드는 있는데 좌표가 안 나온 케이스) 추적 — S4-b·사전 갭 지표

로깅이 파이프라인을 절대 못 죽이도록 모든 경로를 best-effort 로 감싼다.
로그 디렉토리는 `MAPIT_LOG_DIR` 환경변수로 바꿀 수 있다(테스트 격리용).
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Iterable

_REPO_ROOT = Path(__file__).resolve().parent.parent
LOG_DIR = Path(os.getenv("MAPIT_LOG_DIR", str(_REPO_ROOT / "logs")))
PIPELINE_LOG = LOG_DIR / "pipeline.jsonl"

logger = logging.getLogger("mapit")

_configured = False


def configure_logging(level: int = logging.INFO) -> None:
    """
    'mapit' 로거에 회전 파일 핸들러(`logs/app.log`)를 붙인다. `api/main.py` 의
    `logger.exception(...)` 같은 호출이 콘솔에만 남고 사라지던 걸 파일로도 남긴다.
    여러 번 호출해도 안전(idempotent).
    """
    global _configured
    if _configured:
        return
    _configured = True
    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        fh = RotatingFileHandler(
            LOG_DIR / "app.log", maxBytes=1_000_000, backupCount=3, encoding="utf-8"
        )
        fh.setFormatter(
            logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s")
        )
        logger.addHandler(fh)
        logger.setLevel(level)
    except OSError:
        pass  # 파일 시스템 문제로 로깅을 못 붙여도 앱은 계속 돈다


def _event_summary(e: Any) -> dict:
    """`core.schema.Event`(또는 유사 객체)에서 로그에 남길 핵심 필드만 추린다."""
    g = getattr
    lat, lng = g(e, "lat", None), g(e, "lng", None)
    return {
        "title": (g(e, "title", "") or "")[:80],
        "date_start": g(e, "date_start", None),
        "date_end": g(e, "date_end", None),
        "is_multiday": bool(g(e, "is_multiday", False)),
        "building_code": g(e, "building_code", None),
        "has_room": bool(g(e, "room", None)),
        "has_coords": lat is not None and lng is not None,
        "geocode_source": g(e, "geocode_source", None),
        "location_changed": bool(g(e, "location_changed", False)),
    }


def record_extraction(
    source: str,
    input_text: str,
    events: Iterable[Any] | None,
    *,
    saved_ids: list | None = None,
    error: str | None = None,
    meta: dict | None = None,
    path: Path | None = None,
) -> None:
    """
    공지 1건 처리 결과를 `logs/pipeline.jsonl` 에 한 줄로 기록한다 (best-effort).

    source: "analyze_text" | "analyze_url" | "ingest_seminars" | "ingest_public_boards"
    events: 추출된 Event 목록(성공), [] (추출 실패), 또는 None (예외로 중단)
    """
    try:
        ev_list = list(events) if events else []
        ev_summaries = [_event_summary(e) for e in ev_list]
        geocode_misses = sum(
            1 for s in ev_summaries if s["building_code"] and not s["has_coords"]
        )
        record = {
            "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "source": source,
            "input_chars": len(input_text or ""),
            "input_preview": (input_text or "").strip().replace("\n", " ")[:120],
            "n_events": len(ev_summaries),
            "n_saved": len(saved_ids) if saved_ids is not None else None,
            "geocode_misses": geocode_misses,
            "error": error,
            "events": ev_summaries,
            "meta": meta or {},
        }
        target = Path(path) if path is not None else PIPELINE_LOG
        target.parent.mkdir(parents=True, exist_ok=True)
        with open(target, "a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
        logger.info(
            "pipeline source=%s events=%d saved=%s geocode_misses=%d%s",
            source,
            len(ev_summaries),
            len(saved_ids) if saved_ids is not None else "-",
            geocode_misses,
            f" error={error!r}" if error else "",
        )
    except Exception:  # noqa: BLE001 — 로깅이 파이프라인을 죽이면 안 된다
        logging.getLogger("mapit").debug("record_extraction 실패", exc_info=True)
