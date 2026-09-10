"""
scripts/telemetry_report.py
Map-It — 파이프라인 텔레메트리 요약 (이슈 #12)

`logs/pipeline.jsonl` 을 읽어서 한눈에 보는 요약을 출력한다.
추출 정확도 평가(`docs/EVALUATION.md`)의 골드셋 후보를 고를 때,
그리고 발표에서 "실사용에서 무엇이 실패하나"를 보여줄 때 쓴다.

실행:
  python -m scripts.telemetry_report
  python -m scripts.telemetry_report logs/pipeline.jsonl
"""

import json
import sys
from collections import Counter
from pathlib import Path

from core.telemetry import PIPELINE_LOG


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else PIPELINE_LOG
    if not path.exists():
        print(f"{path} 없음 — 아직 파이프라인이 한 번도 안 돌았습니다.")
        return

    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            rows.append(json.loads(line))

    by_source = Counter(r["source"] for r in rows)
    total_events = sum(r["n_events"] for r in rows)
    extract_fail = sum(1 for r in rows if r["n_events"] == 0)
    errors = [r for r in rows if r.get("error")]
    geocode_miss_runs = sum(1 for r in rows if r.get("geocode_misses"))
    missing_codes = Counter(
        e["building_code"]
        for r in rows
        for e in r["events"]
        if e["building_code"] and not e["has_coords"]
    )
    no_code = sum(
        1 for r in rows for e in r["events"] if not e["building_code"]
    )

    print(f"파이프라인 실행 기록: {len(rows)}건  ({path})")
    print(f"  소스별: " + ", ".join(f"{k}={v}" for k, v in by_source.most_common()))
    print(f"  추출된 이벤트: {total_events}건")
    print(f"  추출 실패(이벤트 0): {extract_fail}건")
    print(f"  에러로 중단: {len(errors)}건")
    print(f"  좌표 없이 저장된 이벤트: 건물코드 있음 {sum(missing_codes.values())} / 건물코드 없음 {no_code}")
    if missing_codes:
        print(f"  사전에 없는 건물 코드 (빈도순): "
              + ", ".join(f"{c}×{n}" for c, n in missing_codes.most_common(10)))
    if errors:
        print("\n  최근 에러:")
        for r in errors[-5:]:
            print(f"    [{r['ts']}] {r['source']}: {r['error']}  — {r['input_preview'][:60]}")


if __name__ == "__main__":
    main()
