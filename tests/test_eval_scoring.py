from core.schema import Event
from eval.scoring import (
    match_events,
    score_exact_match_field,
    score_is_map_worthy,
    score_prf_field,
    score_title,
)


def _event(**kwargs) -> Event:
    base = {"title": "t", "date_start": "2026-09-11"}
    base.update(kwargs)
    return Event(**base)


def test_match_events_pairs_by_date_and_building_code():
    predicted = [_event(building_code="E6-4"), _event(date_start="2026-09-12", building_code="N1")]
    gold = [{"date_start": "2026-09-11", "building_code": "E6-4", "title": "g"}]

    pairs = match_events(predicted, gold)

    matched = [(p, g) for p, g in pairs if p and g]
    assert len(matched) == 1
    unmatched_pred = [p for p, g in pairs if p and g is None]
    assert len(unmatched_pred) == 1


def test_score_prf_field_counts_wrong_value_as_fp_and_fn():
    pairs = [(_event(building_code="E6-4"), {"building_code": "N1"})]

    stats = score_prf_field(pairs, "building_code")

    assert stats.tp == 0 and stats.fp == 1 and stats.fn == 1
    assert stats.precision() == 0.0 and stats.recall() == 0.0


def test_score_prf_field_counts_exact_match():
    pairs = [(_event(building_code="E6-4"), {"building_code": "E6-4"})]

    stats = score_prf_field(pairs, "building_code")

    assert stats.tp == 1 and stats.precision() == 1.0 and stats.recall() == 1.0


def test_score_exact_match_field_handles_missing_prediction():
    pairs = [(None, {"date_start": "2026-09-11"})]

    stats = score_exact_match_field(pairs, "date_start")

    assert stats.total == 1 and stats.exact_match == 0


def test_score_is_map_worthy_confusion_outcomes():
    assert score_is_map_worthy(True, True) == "tp"
    assert score_is_map_worthy(True, False) == "fp"
    assert score_is_map_worthy(False, True) == "fn"
    assert score_is_map_worthy(False, False) == "tn"


def test_score_title_exact_and_token_f1():
    result = score_title("KAI-X Medical Symposium", "KAI-X  Medical Symposium")
    assert result["exact_match"] is True
    assert result["token_f1"] == 1.0

    partial = score_title("Medical Symposium", "KAI-X Medical Science Symposium")
    assert partial["exact_match"] is False
    assert 0 < partial["token_f1"] < 1
