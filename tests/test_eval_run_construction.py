from eval.run_construction import exact


def test_exact_both_null_is_a_match():
    assert exact(None, None) is True


def test_exact_null_gold_but_nonnull_pred_is_a_miss():
    assert exact("2026-01-01", None) is False


def test_exact_null_pred_but_nonnull_gold_is_a_miss():
    assert exact(None, "2026-01-01") is False


def test_exact_matching_values():
    assert exact("1공구", "1공구") is True


def test_exact_differing_values():
    assert exact("1공구", "2공구") is False
