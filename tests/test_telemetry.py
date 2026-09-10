"""
tests/test_telemetry.py
core/telemetry.record_extraction 회귀 테스트 (이슈 #12)

- pipeline.jsonl 한 줄이 유효한 JSON이고 필요한 키를 담는지
- 지오코딩 미스(건물코드 있음 + 좌표 없음) 카운트
- 에러 경로 / 이상한 입력에서도 절대 예외를 던지지 않는지
- 같은 파일에 append 되는지

로그 경로는 `path=` 인자로 tmp에 격리한다 (실제 logs/ 안 건드림).
"""

import json
from types import SimpleNamespace

from core.telemetry import record_extraction


def _ev(**kw):
    base = dict(
        title="테스트 행사",
        date_start="2026-09-16",
        date_end=None,
        is_multiday=False,
        building_code="E11",
        room="1201호",
        lat=36.37,
        lng=127.36,
        geocode_source="osm_entrance",
        location_changed=False,
    )
    base.update(kw)
    return SimpleNamespace(**base)


def _read(path):
    return [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]


def test_records_a_valid_jsonl_line(tmp_path):
    p = tmp_path / "pipeline.jsonl"
    record_extraction("analyze_text", "본문 텍스트", [_ev(), _ev(title="두번째")],
                      saved_ids=[1, 2], meta={"url": None}, path=p)
    rows = _read(p)
    assert len(rows) == 1
    r = rows[0]
    assert r["source"] == "analyze_text"
    assert r["n_events"] == 2
    assert r["n_saved"] == 2
    assert r["geocode_misses"] == 0
    assert r["error"] is None
    assert {"ts", "source", "input_chars", "input_preview", "events", "meta"} <= r.keys()
    assert r["events"][1]["title"] == "두번째"


def test_counts_geocode_misses(tmp_path):
    p = tmp_path / "pipeline.jsonl"
    record_extraction(
        "ingest_seminars", "x",
        [_ev(building_code="E3-2", lat=None, lng=None),   # 코드 있는데 좌표 없음 → miss
         _ev(building_code=None, lat=None, lng=None),     # 코드 자체가 없음 → miss 아님
         _ev()],                                          # 정상
        saved_ids=[10, 11, 12], path=p,
    )
    r = _read(p)[0]
    assert r["geocode_misses"] == 1
    assert r["n_events"] == 3


def test_error_path_writes_line_with_zero_events(tmp_path):
    p = tmp_path / "pipeline.jsonl"
    record_extraction("analyze_url", "본문", None, error="extract: boom", path=p)
    r = _read(p)[0]
    assert r["n_events"] == 0
    assert r["n_saved"] is None
    assert r["error"] == "extract: boom"


def test_never_raises_on_bad_input(tmp_path):
    p = tmp_path / "pipeline.jsonl"
    # 속성이 하나도 없는 객체, None 텍스트 — 그래도 예외 없이 넘어가야 함
    record_extraction("analyze_text", None, [object()], path=p)
    record_extraction("analyze_text", "", None, path=p)
    rows = _read(p)
    assert len(rows) == 2
    assert rows[0]["events"][0]["has_coords"] is False


def test_appends(tmp_path):
    p = tmp_path / "pipeline.jsonl"
    record_extraction("ingest_public_boards", "a", [_ev()], saved_ids=[1], path=p)
    record_extraction("ingest_public_boards", "b", [], error="no events extracted", path=p)
    rows = _read(p)
    assert len(rows) == 2
    assert rows[1]["error"] == "no events extracted"
