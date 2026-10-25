"""
tests/test_enrich_food.py
Map-It — scripts/enrich_food.py의 판정 → 행동(PATCH/스킵) 분기 로직 테스트.
"""

from scripts.enrich_food import _write_github_output, decide_action


def _marker(raw_text, hand_edited_fields=None):
    marker = {"id": 1, "title": "원래 제목", "raw_text": raw_text}
    if hand_edited_fields is not None:
        marker["hand_edited_fields"] = hand_edited_fields
    return marker


def test_meal_keyword_becomes_patch():
    decision = decide_action(_marker("도시락이 제공됩니다. 선착순 30명 사전 신청."))
    assert decision["action"] == "patch"
    assert decision["body"]["food"] == "식사"
    assert "선착순 30명 사전 신청" in decision["body"]["food_note"]


def test_snack_keyword_becomes_patch():
    decision = decide_action(_marker("간식(음료)이 준비되어 있습니다."))
    assert decision == {"action": "patch", "body": {"food": "간식", "food_note": None}}


def test_no_food_mention_is_skipped():
    decision = decide_action(_marker("세미나 안내입니다. 많은 관심 바랍니다."))
    assert decision["action"] == "skip"


def test_meal_place_is_not_mistaken_for_provision():
    """'식사 장소'/'식사 후'처럼 제공이 아닌 말은 식사 키워드에 없어야 함."""
    decision = decide_action(_marker("식사 장소는 본관 식당입니다. 식사 후 세미나 시작."))
    assert decision["action"] == "skip"


def test_write_github_output_writes_patched_count(tmp_path, monkeypatch):
    """Slack 알림 스텝(workflow)이 읽는 patched_count 줄 — GITHUB_OUTPUT 없으면
    조용히 건너뜀(로컬 실행 시 이 환경변수가 없음)."""
    output_file = tmp_path / "github_output"
    monkeypatch.setenv("GITHUB_OUTPUT", str(output_file))
    _write_github_output(3)
    assert output_file.read_text(encoding="utf-8") == "patched_count=3\n"


def test_write_github_output_noop_without_env(monkeypatch):
    monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
    _write_github_output(3)  # 예외 없이 그냥 넘어가야 함
