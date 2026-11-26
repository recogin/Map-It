"""
eval/run.py
python -m eval.run — docs/EVALUATION.md §3 필드별 정확도 표 출력.
골드셋: eval/gold/*.json. 정규식 추출기 결과만 평가한다(§1, LLM fallback
미구현이라 아직 분리 측정할 대상이 없음).
"""

import argparse
import json
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from core.extractor_regex import extract_events_regex
from core.llm_ts import LlmTsError, extract_datetime_location
from core.regex_utils import is_map_worthy
from core.schema import Event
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


def predict_with_regex(raw_text: str) -> tuple[bool, list[Event]]:
    worthy = is_map_worthy(raw_text)
    return worthy, (extract_events_regex(raw_text) if worthy else [])


def predict_with_llm(raw_text: str) -> tuple[bool, list[Event]]:
    """블라인드 추출(core.llm_ts.extract_datetime_location) 결과를 Event로 감싼다.
    building_code는 이제 LLM이 Building Dictionary 목록에서 직접 고른 값이라
    별도 resolve_building() 변환이 필요 없다(2026-11-24, v1 비교에서 영문
    약칭/부분표기가 사후 문자열 매칭을 못 통과한 문제를 프롬프트 쪽에서 고침).

    주의(2026-11-26): is_map_worthy 자리에 항상 True를 반환한다 —
    extract_datetime_location()은 "행사인지 아닌지" 판단 자체를 안 하고 날짜/
    시간/장소만 뽑으므로, LLM 쪽 is_map_worthy confusion matrix는 TN/FN이
    구조적으로 절대 안 나온다(비행사 골드 케이스를 넣어도 이 함수가 항상
    "True"로 답해서 FP만 쌓임). 이 비교에서 LLM의 is_map_worthy 판정 능력
    자체를 재려면 별도 판정 함수가 있어야 한다 — 아직 없음."""
    try:
        result = extract_datetime_location(raw_text)
    except LlmTsError as e:
        print(f"  [LLM 호출 실패, 이 건 건너뜀: {e}]")
        return True, []
    event = Event(
        title="",
        date_start=result.get("date_start") or "",
        date_end=result.get("date_end"),
        time_start=result.get("time_start"),
        time_end=result.get("time_end"),
        building_code=result.get("building_code"),
        room=result.get("room"),
        is_multiday=bool(result.get("is_multiday", False)),
    )
    return True, ([event] if event.date_start else [])


def run_pass(cases: list[dict], predict_fn) -> dict:
    all_pairs = []
    confusion = ConfusionMatrix()

    for case in cases:
        raw_text = case["raw_text"]
        gold = case["gold"]

        predicted_worthy, predicted_events = predict_fn(raw_text)
        outcome = score_is_map_worthy(predicted_worthy, gold["is_map_worthy"])
        setattr(confusion, outcome, getattr(confusion, outcome) + 1)

        pairs = match_events(predicted_events, gold["events"])
        all_pairs.extend(pairs)

    return {"pairs": all_pairs, "confusion": confusion}


def print_report(label: str, result: dict, cases: list[dict], score_title_field: bool) -> None:
    all_pairs, confusion = result["pairs"], result["confusion"]

    print(f"\n{'=' * 10} {label} {'=' * 10}")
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

    if score_title_field:
        title_exact, title_f1_sum, title_n = 0, 0.0, 0
        for pred, gold_event in all_pairs:
            if gold_event is None:
                continue
            title_n += 1
            result = score_title(pred.title if pred else None, gold_event["title"])
            title_exact += int(result["exact_match"])
            title_f1_sum += result["token_f1"]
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


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--compare-llm",
        action="store_true",
        help="regex 결과와 함께 core.llm_ts.extract_datetime_location() 블라인드 추출 결과도 같은 골드셋으로 채점(실제 API 호출 발생)",
    )
    args = parser.parse_args()

    cases = load_gold_files()
    if not cases:
        print(f"골드셋이 없습니다: {GOLD_DIR}")
        sys.exit(1)

    print_report("REGEX", run_pass(cases, predict_with_regex), cases, score_title_field=True)

    if args.compare_llm:
        print_report("LLM 블라인드 추출", run_pass(cases, predict_with_llm), cases, score_title_field=False)


if __name__ == "__main__":
    main()
