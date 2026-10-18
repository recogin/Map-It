"""Create a metadata-only summary of pipeline telemetry for CI retention."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable


def build_summary(rows: Iterable[dict[str, Any]]) -> dict[str, Any]:
    sources: dict[str, dict[str, int]] = defaultdict(
        lambda: {
            "runs": 0,
            "events": 0,
            "saved": 0,
            "error_runs": 0,
            "zero_event_runs": 0,
            "geocode_misses": 0,
        }
    )
    failures = []

    for row in rows:
        source = str(row.get("source", "unknown"))
        stats = sources[source]
        stats["runs"] += 1
        stats["events"] += int(row.get("n_events") or 0)
        stats["saved"] += int(row.get("n_saved") or 0)
        stats["geocode_misses"] += int(row.get("geocode_misses") or 0)
        stats["zero_event_runs"] += int(not row.get("n_events"))
        has_error = bool(row.get("error"))
        stats["error_runs"] += int(has_error)
        if has_error:
            failures.append(
                {
                    "ts": row.get("ts"),
                    "source": source,
                    "n_events": int(row.get("n_events") or 0),
                    "n_saved": row.get("n_saved"),
                    "geocode_misses": int(row.get("geocode_misses") or 0),
                }
            )

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "run_count": sum(source["runs"] for source in sources.values()),
        "sources": dict(sorted(sources.items())),
        "failures": failures,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input", type=Path, default=Path("logs/pipeline.jsonl")
    )
    parser.add_argument(
        "--output", type=Path, default=Path("logs/pipeline-summary.json")
    )
    args = parser.parse_args()

    rows = []
    if args.input.exists():
        rows = [
            json.loads(line)
            for line in args.input.read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
    summary = build_summary(rows)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"텔레메트리 요약 {summary['run_count']}건 저장: {args.output}")


if __name__ == "__main__":
    main()
