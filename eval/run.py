"""
eval/run.py
python -m eval.run — docs/EVALUATION.md §3 필드별 정확도 표 출력.
골드셋: eval/gold/*.json. 정규식 추출기 결과만 평가한다(§1, LLM fallback
미구현이라 아직 분리 측정할 대상이 없음).
"""

import json
import sys
from pathlib import Path

from core.extractor_regex import extract_events_regex
from core.regex_utils import is_map_worthy
from eval.scoring import (
    ConfusionMatrix,
    EXACT_MATCH_FIELDS,
    PRF_FIELDS,
    match_events,
    score_exact_match_field,
    score_is_map_worthy,
    score_is_multiday,
    score_prf_field,
    score_title,
)

GOLD_DIR = Path(__file__).parent / "gold"


def load_gold_files() -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(GOLD_DIR.glob("*.json"))]


def main() -> None:
    cases = load_gold_files()
    if not cases:
        print(f"골드셋이 없습니다: {GOLD_DIR}")
        sys.exit(1)

    all_pairs = []
    confusion = ConfusionMatrix()
    title_exact = 0
    title_f1_sum = 0.0
    title_n = 0

    for case in cases:
        raw_text = case["raw_text"]
        gold = case["gold"]

        predicted_worthy = is_map_worthy(raw_text)
        outcome = score_is_map_worthy(predicted_worthy, gold["is_map_worthy"])
        setattr(confusion, outcome, getattr(confusion, outcome) + 1)

        predicted_events = extract_events_regex(raw_text) if predicted_worthy else []
        pairs = match_events(predicted_events, gold["events"])
        all_pairs.extend(pairs)

        for pred, gold_event in pairs:
            if gold_event is None:
                continue
            title_n += 1
            result = score_title(pred.title if pred else None, gold_event["title"])
            title_exact += int(result["exact_match"])
            title_f1_sum += result["token_f1"]

    print(f"골드셋 {len(cases)}건, 매칭된 행사 {len(all_pairs)}건\n")

    print("== is_map_worthy (confusion matrix) ==")
    print(f"  TP={confusion.tp} FP={confusion.fp} FN={confusion.fn} TN={confusion.tn}")
    p, r = confusion.precision(), confusion.recall()
    print(f"  precision={fmt(p)} recall={fmt(r)}\n")

    print("== 필드별 precision/recall/F1 ==")
    for f in PRF_FIELDS:
        stats = score_prf_field(all_pairs, f)
        print(f"  {f:15s} precision={fmt(stats.precision())} recall={fmt(stats.recall())} f1={fmt(stats.f1())}")

    print("\n== exact-match 비율 ==")
    for f in EXACT_MATCH_FIELDS:
        stats = score_exact_match_field(all_pairs, f)
        print(f"  {f:15s} {fmt(stats.exact_match_ratio())} ({stats.exact_match}/{stats.total})")

    multiday_stats = score_is_multiday(all_pairs)
    print(f"  {'is_multiday':15s} {fmt(multiday_stats.exact_match_ratio())} ({multiday_stats.exact_match}/{multiday_stats.total})")

    print("\n== 제목 (regex 추출기 title 필드 기준 — §1: 실제 제목 정제는 LLM 보강")
    print("   경로(core/llm_ts.py)에서 하므로 낮게 나오는 게 정상. 자동 채점분만 —")
    print("   3단계 사람 평가는 별도) ==")
    if title_n:
        print(f"  정규화 exact-match: {fmt(title_exact / title_n)} ({title_exact}/{title_n})")
        print(f"  토큰 F1 평균: {fmt(title_f1_sum / title_n)}")
    else:
        print("  매칭된 행사 없음")


def fmt(x: float | None) -> str:
    return "N/A" if x is None else f"{x:.0%}"


if __name__ == "__main__":
    main()
