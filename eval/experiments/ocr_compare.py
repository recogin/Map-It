"""
eval/experiments/ocr_compare.py
docs/EXPERIMENTS_JEV_DOCLING.md §3 실험 C 오케스트레이터. 메인 venv에서 실행한다
(python -m eval.experiments.ocr_compare). Tesseract는 core.ocr로 바로 돌리고,
Docling 조합(D-E/D-R)은 venv-docling의 docling_extract.py를 subprocess로 불러
텍스트만 받아온다 — torch/docling을 메인 requirements.txt에 안 넣기 위함(§0).

각 조합의 OCR 텍스트를 두 추출기(extract_events_regex / 블라인드 LLM
extract_datetime_location, §3-4)에 태워 gold(eval/experiments/ocr_gold/*.json)와
비교하고 eval/experiments/reports/에 md 리포트를 남긴다.

주의(2026-11-26 실측): easyocr 조합은 torch 추론에 메모리를 많이 써서 이
PC(16GB, 여유 2.5GB대)에서 OOM이 났다. 기본은 rapidocr만 돌리고,
--include-easyocr을 줘야 easyocr도 시도한다(실패하면 해당 조합만 건너뛰고 계속).

실행: python -m eval.experiments.ocr_compare [--limit N] [--include-easyocr] [--skip-llm]
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
import unicodedata
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from core.extractor_regex import extract_events_regex
from core.llm_ts import LlmTsError, extract_datetime_location
from core.ocr import ocr_image_bytes

EXPERIMENTS_DIR = Path(__file__).parent
GOLD_DIR = EXPERIMENTS_DIR / "ocr_gold"
IMAGES_DIR = GOLD_DIR / "images"
REPORTS_DIR = EXPERIMENTS_DIR / "reports"
# 로컬(윈도우)은 메인 requirements.txt 오염 금지(§0)라 별도 venv-docling을 쓰지만,
# CI 러너는 어차피 매 실행 새로 깔리는 일회성 환경이라 같은 인터프리터에 둘 다
# 설치해도 되고, Windows Scripts/python.exe 경로 자체가 안 맞는다(리눅스는 bin/python)
# — MAPIT_DOCLING_PYTHON 환경변수로 오버라이드 가능하게 하고(.github/workflows의
# 일회성 실험 워크플로가 이걸 sys.executable로 지정), 없으면 로컬 기본 경로를 쓴다.
_DEFAULT_DOCLING_PYTHON = EXPERIMENTS_DIR.parent.parent / "venv-docling" / "Scripts" / "python.exe"
DOCLING_PYTHON = Path(os.environ.get("MAPIT_DOCLING_PYTHON", _DEFAULT_DOCLING_PYTHON))

FIELDS = ["date_start", "date_end", "time_start", "time_end"]


def load_gold_cases() -> list[dict]:
    """ocr_gold/ 바로 아래 *_labels*.json 전부를 모은다 — 배치를 늘릴 때마다
    이 함수를 또 고치지 않도록 파일명을 하드코딩하지 않는다."""
    cases = []
    for path in sorted(GOLD_DIR.glob("*_labels*.json")):
        cases.extend(json.loads(path.read_text(encoding="utf-8")))
    return cases


def normalize(s: str | None) -> str:
    return unicodedata.normalize("NFC", s).strip() if s else ""


def ocr_tesseract(image_path: Path) -> str:
    return ocr_image_bytes(image_path.read_bytes())


def ocr_docling(image_path: Path, engine: str) -> str | None:
    """venv-docling에서 docling_extract.py를 돌려 텍스트를 받아온다.
    실패(OOM 등)하면 None — 이 조합만 건너뛰고 나머지는 계속 진행한다."""
    with tempfile.TemporaryDirectory() as tmp:
        out_path = Path(tmp) / "out.txt"
        result = subprocess.run(
            [
                str(DOCLING_PYTHON),
                "-m",
                "eval.experiments.docling_extract",
                str(image_path),
                "--engine",
                engine,
                "--out",
                str(out_path),
            ],
            cwd=EXPERIMENTS_DIR.parent.parent,
            capture_output=True,
            text=True,
            timeout=300,
        )
        if result.returncode != 0 or not out_path.exists():
            print(f"  [D-{engine} 실패, 건너뜀] {result.stderr[-500:]}")
            return None
        return out_path.read_text(encoding="utf-8")


def score_fields(predicted: dict, gold: dict) -> dict[str, bool]:
    return {f: normalize(str(predicted.get(f))) == normalize(str(gold.get(f))) for f in FIELDS}


def run_extractors(text: str, skip_llm: bool) -> dict[str, dict]:
    out = {}
    events = extract_events_regex(text)
    out["regex"] = events[0].model_dump() if events else {}
    if not skip_llm:
        try:
            out["llm"] = extract_datetime_location(text)
        except LlmTsError as e:
            out["llm"] = {"error": str(e)}
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--include-easyocr", action="store_true")
    parser.add_argument("--skip-llm", action="store_true")
    args = parser.parse_args()

    cases = load_gold_cases()
    if args.limit:
        cases = cases[: args.limit]

    combos = ["T"] + (["D-E"] if args.include_easyocr else []) + ["D-R"]
    rows = []

    for case in cases:
        image_path = IMAGES_DIR / case["image"]
        if not image_path.exists():
            print(f"[건너뜀] 이미지 없음: {image_path}")
            continue
        print(f"=== {case['image']} ===")
        gold = case["gold"]

        for combo in combos:
            start = time.perf_counter()
            if combo == "T":
                text = ocr_tesseract(image_path)
            elif combo == "D-E":
                text = ocr_docling(image_path, "easyocr")
            else:
                text = ocr_docling(image_path, "rapidocr")
            ocr_seconds = time.perf_counter() - start

            if text is None:
                rows.append({"image": case["image"], "combo": combo, "skipped": True, "ocr_seconds": ocr_seconds})
                continue

            extracted = run_extractors(text, args.skip_llm)
            row = {
                "image": case["image"],
                "combo": combo,
                "ocr_seconds": round(ocr_seconds, 2),
                "ocr_text_preview": text[:300],
                "gold": gold,
                "extracted": extracted,
                "regex_scores": score_fields(extracted.get("regex", {}), gold),
            }
            if "llm" in extracted and "error" not in extracted["llm"]:
                row["llm_scores"] = score_fields(extracted["llm"], gold)
            rows.append(row)
            print(f"  {combo}: {ocr_seconds:.1f}s regex={row['regex_scores']}")

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = REPORTS_DIR / f"ocr_compare_{datetime.now():%Y%m%d_%H%M%S}.json"
    out_path.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n원시 결과 저장: {out_path}")

    build_summary(rows, combos, REPORTS_DIR / f"ocr_compare_{datetime.now():%Y%m%d_%H%M%S}.md")


def build_summary(rows: list[dict], combos: list[str], out_path: Path) -> None:
    lines = [f"# OCR 비교 리포트 ({datetime.now():%Y-%m-%d %H:%M})", ""]
    for combo in combos:
        combo_rows = [r for r in rows if r["combo"] == combo and not r.get("skipped")]
        n = len(combo_rows)
        lines.append(f"## {combo} (n={n})")
        if n == 0:
            lines.append("(결과 없음 — 전부 건너뜀)\n")
            continue
        for field in FIELDS:
            regex_hits = sum(1 for r in combo_rows if r["regex_scores"].get(field))
            line = f"- regex {field}: {regex_hits}/{n}"
            llm_rows = [r for r in combo_rows if "llm_scores" in r]
            if llm_rows:
                llm_hits = sum(1 for r in llm_rows if r["llm_scores"].get(field))
                line += f" | llm {field}: {llm_hits}/{len(llm_rows)}"
            lines.append(line)
        durations = [r["ocr_seconds"] for r in combo_rows if "ocr_seconds" in r]
        if durations:
            lines.append(f"- 이미지당 평균 처리 시간: {sum(durations) / len(durations):.1f}초 (최대 {max(durations):.1f}초)")
        lines.append("")
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"요약 리포트 저장: {out_path}")


if __name__ == "__main__":
    main()
