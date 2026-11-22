"""
eval/scoring.py
docs/EVALUATION.md §3 채점 로직 구현. 정규식 추출기(core/extractor_regex.py)
결과를 골드셋(eval/gold/*.json)과 비교해 필드별 precision/recall/F1을 낸다.
"""

import re
import unicodedata
from dataclasses import dataclass, field

from core.schema import Event

EXACT_MATCH_FIELDS = ["date_start", "date_end", "time_start", "time_end"]
PRF_FIELDS = ["building_code", "room"]


def normalize_text(s: str | None) -> str:
    if not s:
        return ""
    s = unicodedata.normalize("NFC", s)
    return re.sub(r"\s+", " ", s).strip()


def match_events(predicted: list[Event], gold: list[dict]) -> list[tuple[Event | None, dict | None]]:
    """§3-3: (date_start, building_code) 기준 매칭. 매칭 안 된 predicted=오탐, 안 된 gold=누락."""
    pairs: list[tuple[Event | None, dict | None]] = []
    used_gold = set()
    for p in predicted:
        key = (p.date_start, p.building_code)
        match_idx = next(
            (i for i, g in enumerate(gold) if i not in used_gold and (g["date_start"], g.get("building_code")) == key),
            None,
        )
        if match_idx is not None:
            used_gold.add(match_idx)
            pairs.append((p, gold[match_idx]))
        else:
            pairs.append((p, None))
    for i, g in enumerate(gold):
        if i not in used_gold:
            pairs.append((None, g))
    return pairs


@dataclass
class FieldStats:
    tp: int = 0
    fp: int = 0
    fn: int = 0
    exact_match: int = 0
    total: int = 0

    def precision(self) -> float | None:
        return self.tp / (self.tp + self.fp) if (self.tp + self.fp) else None

    def recall(self) -> float | None:
        return self.tp / (self.tp + self.fn) if (self.tp + self.fn) else None

    def f1(self) -> float | None:
        p, r = self.precision(), self.recall()
        if not p or not r or (p + r == 0):
            return None
        return 2 * p * r / (p + r)

    def exact_match_ratio(self) -> float | None:
        return self.exact_match / self.total if self.total else None


def score_prf_field(pairs, field_name: str) -> FieldStats:
    """오탐(틀린 값 제시)은 fp+fn 둘 다로 센다 — recall도 같이 깎여야
    "값은 냈지만 틀렸다"가 "안 냈다"보다 나은 것으로 잘못 집계되지 않는다."""
    stats = FieldStats()
    for pred, gold in pairs:
        pred_val = getattr(pred, field_name, None) if pred else None
        gold_val = gold.get(field_name) if gold else None
        if field_name == "room":
            pred_val, gold_val = normalize_text(pred_val) or None, normalize_text(gold_val) or None
        if pred_val and gold_val and pred_val == gold_val:
            stats.tp += 1
        elif pred_val and gold_val:
            stats.fp += 1
            stats.fn += 1
        elif pred_val and not gold_val:
            stats.fp += 1
        elif gold_val and not pred_val:
            stats.fn += 1
    return stats


def score_exact_match_field(pairs, field_name: str) -> FieldStats:
    stats = FieldStats()
    for pred, gold in pairs:
        if gold is None:
            continue
        pred_val = getattr(pred, field_name, None) if pred else None
        gold_val = gold.get(field_name)
        stats.total += 1
        if pred_val == gold_val:
            stats.exact_match += 1
    return stats


def score_is_multiday(pairs) -> FieldStats:
    stats = FieldStats()
    for pred, gold in pairs:
        if gold is None:
            continue
        stats.total += 1
        pred_val = pred.is_multiday if pred else False
        if pred_val == gold.get("is_multiday", False):
            stats.exact_match += 1
    return stats


@dataclass
class ConfusionMatrix:
    tp: int = 0
    fp: int = 0
    tn: int = 0
    fn: int = 0

    def precision(self) -> float | None:
        return self.tp / (self.tp + self.fp) if (self.tp + self.fp) else None

    def recall(self) -> float | None:
        return self.tp / (self.tp + self.fn) if (self.tp + self.fn) else None


def score_is_map_worthy(predicted: bool, gold: bool) -> str:
    if predicted and gold:
        return "tp"
    if predicted and not gold:
        return "fp"
    if not predicted and gold:
        return "fn"
    return "tn"


def score_title(pred_title: str | None, gold_title: str) -> dict:
    """§3-2: 정규화 exact-match + 토큰 F1. 3단계 사람 평가는 gold 파일의
    notes/human_title_rating에 수기로 채우는 영역이라 여기선 자동 채점만."""
    pred_norm = normalize_text(pred_title)
    gold_norm = normalize_text(gold_title)
    exact = pred_norm == gold_norm and bool(gold_norm)

    pred_tokens = set(pred_norm.split())
    gold_tokens = set(gold_norm.split())
    if not pred_tokens or not gold_tokens:
        token_f1 = 0.0
    else:
        overlap = len(pred_tokens & gold_tokens)
        precision = overlap / len(pred_tokens)
        recall = overlap / len(gold_tokens)
        token_f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0

    return {"exact_match": exact, "token_f1": token_f1}
