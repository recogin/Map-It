"""
eval/run_construction.py
python -m eval.run_construction — 공사/통제 전용 블라인드 추출
(core.llm_ts.extract_construction_info) 채점. 실험 단계라 eval/run.py의
event 매칭 파이프라인과 분리된 별도 스크립트: 스키마가 다르다(시간 없음,
건물코드 대신 location_description, 통제구간은 순서 있는 하위 배열).

regex 경로는 비교 대상에 안 넣는다 — is_map_worthy()가 공사 공고를 의도적으로
거르고 날짜 정규식도 "΄24" 표기를 못 읽어서(docs/OPEN_ITEMS.md §7) 항상 0%가
나올 게 뻔해서 실측할 의미가 없다.
"""

import json
import unicodedata
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from core.llm_ts import LlmTsError, extract_construction_info

GOLD_DIR = Path(__file__).parent / "gold_construction"


def normalize(s: str | None) -> str:
    if not s:
        return ""
    return unicodedata.normalize("NFC", s).strip()


def exact(pred: str | None, gold: str | None) -> bool:
    """gold가 null이면 "값이 없는 게 정답"이라 pred도 null이어야 맞음 — 둘 다
    null인 경우를 틀림으로 세던 버그 수정(2026-11-26, 세그먼트 시작일 null
    케이스에서 발견)."""
    if gold is None:
        return pred is None
    return normalize(pred) == normalize(gold)


def main() -> None:
    cases = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(GOLD_DIR.glob("*.json"))]
    if not cases:
        print(f"골드셋이 없습니다: {GOLD_DIR}")
        return

    field_hits = {"project_name": 0, "location_description": 0, "date_start": 0, "date_end": 0}
    segment_count_matches = 0
    segment_field_hits = {"location_description": 0, "date_start": 0, "date_end": 0}
    segment_total = 0

    for case in cases:
        gold = case["gold"]
        print(f"\n--- {case['id']} ---")
        try:
            pred = extract_construction_info(case["raw_text"])
        except LlmTsError as e:
            print(f"  [LLM 호출 실패: {e}]")
            continue

        for field in ("project_name", "location_description", "date_start", "date_end"):
            ok = exact(pred.get(field), gold.get(field))
            field_hits[field] += int(ok)
            print(f"  {field}: {'OK' if ok else 'MISS'}  pred={pred.get(field)!r} gold={gold.get(field)!r}")

        gold_segments = gold.get("segments", [])
        pred_segments = pred.get("segments", [])
        print(f"  segments: pred={len(pred_segments)}건 gold={len(gold_segments)}건")
        if len(pred_segments) == len(gold_segments):
            segment_count_matches += 1
        for i, g in enumerate(gold_segments):
            p = pred_segments[i] if i < len(pred_segments) else {}
            segment_total += 1
            for field in ("location_description", "date_start", "date_end"):
                # location_description은 세그먼트 하위 표현이 자유로워 부분 포함도 인정
                if field == "location_description":
                    ok = bool(normalize(g.get(field))) and normalize(g.get(field)) in normalize(p.get(field))
                else:
                    ok = exact(p.get(field), g.get(field))
                segment_field_hits[field] += int(ok)
                if not ok:
                    print(f"    segment[{i}].{field} MISS: pred={p.get(field)!r} gold={g.get(field)!r}")

    n = len(cases)
    print(f"\n== 요약 ({n}건) ==")
    for field, hits in field_hits.items():
        print(f"  {field:22s} {hits}/{n}")
    print(f"  segment 개수 일치     {segment_count_matches}/{n}")
    for field, hits in segment_field_hits.items():
        print(f"  segment.{field:14s} {hits}/{segment_total}")


if __name__ == "__main__":
    main()
