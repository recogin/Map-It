import pytest

from scripts.submission_watcher import _is_below_battery_threshold


@pytest.mark.parametrize(
    ("ac_line_status", "battery_percent", "expected"),
    [
        (0, 39, True),
        (0, 40, False),
        (0, 10, True),
        (1, 10, False),
        (255, 10, False),
    ],
)
def test_submission_watcher_uses_hourly_enrichment_battery_condition(
    ac_line_status, battery_percent, expected
):
    assert _is_below_battery_threshold(ac_line_status, battery_percent) is expected
