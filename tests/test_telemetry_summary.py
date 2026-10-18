import json

from scripts.telemetry_summary import build_summary


def test_build_summary_aggregates_only_redacted_metadata():
    rows = [
        {
            "ts": "2026-10-18T00:00:00+00:00",
            "source": "dooray",
            "input_preview": "private message body",
            "n_events": 1,
            "n_saved": 1,
            "geocode_misses": 0,
            "error": None,
            "events": [{"title": "private event title"}],
        },
        {
            "ts": "2026-10-18T01:00:00+00:00",
            "source": "dooray",
            "input_preview": "another private body",
            "n_events": 0,
            "n_saved": 0,
            "geocode_misses": 0,
            "error": "private failure details",
            "events": [],
        },
    ]

    summary = build_summary(rows)

    assert summary["run_count"] == 2
    assert summary["sources"]["dooray"] == {
        "runs": 2,
        "events": 1,
        "saved": 1,
        "error_runs": 1,
        "zero_event_runs": 1,
        "geocode_misses": 0,
    }
    assert summary["failures"] == [
        {
            "ts": "2026-10-18T01:00:00+00:00",
            "source": "dooray",
            "n_events": 0,
            "n_saved": 0,
            "geocode_misses": 0,
        }
    ]

    serialized = json.dumps(summary)
    assert "private" not in serialized
    assert "input_preview" not in serialized
    assert '"events": [' not in serialized
    assert '"title":' not in serialized


def test_build_summary_handles_no_telemetry_rows():
    assert build_summary([])["run_count"] == 0
