"""
eval/experiments/tesseract_tuning.py
실험 — 전처리(업스케일+이진화) + --psm 튜닝으로 Tesseract 정확도를 올릴 수
있는지 확인한다(실험 C의 후속, docs/EVALUATION.md §5 "Docling 교체 보류" 결정
뒤 사용자 요청). core/ocr.py는 아직 안 건드림 — 결과 보고 나서 반영 여부 판단.

새 의존성 없음(PIL만 사용, cv2 로컬에 없음 확인).

실행: python -m eval.experiments.tesseract_tuning [--limit N]
"""

import argparse
import json
import unicodedata
from pathlib import Path

import pytesseract
from PIL import Image, ImageOps

GOLD_DIR = Path(__file__).parent / "ocr_gold"
IMAGES_DIR = GOLD_DIR / "images"

FIELDS = ["date_start", "date_end", "time_start", "time_end"]

# 업스케일 기준 — Tesseract 권장 해상도는 약 300dpi 상당. 포스터 이미지는
# 보통 가로 1000~2000px인데, 글자가 작은 표/각주는 그래도 부족할 수 있어서
# 짧은 변이 이 아래면 2배로 키운다.
_MIN_DIMENSION = 1500


def preprocess(image: Image.Image, upscale: bool, binarize: bool) -> Image.Image:
    img = image.convert("L")  # 그레이스케일(흑백 대비 강화의 선행 단계)
    if upscale and min(img.size) < _MIN_DIMENSION:
        scale = 2
        img = img.resize((img.width * scale, img.height * scale), Image.LANCZOS)
    if binarize:
        img = ImageOps.autocontrast(img)
        img = img.point(lambda p: 255 if p > 150 else 0)
    return img


def ocr_with_config(image: Image.Image, psm: int | None) -> str:
    config = f"--psm {psm}" if psm is not None else ""
    return pytesseract.image_to_string(image, lang="kor+eng", config=config).strip()


def normalize(s) -> str:
    return unicodedata.normalize("NFC", str(s)).strip() if s else ""


def load_gold_cases() -> list[dict]:
    cases = []
    for path in sorted(GOLD_DIR.glob("*_labels*.json")):
        cases.extend(json.loads(path.read_text(encoding="utf-8")))
    return cases


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    from core.extractor_regex import extract_events_regex

    cases = load_gold_cases()
    if args.limit:
        cases = cases[: args.limit]

    # 조합: (이름, upscale, binarize, psm)
    combos = [
        ("baseline(지금 운영값)", False, False, None),
        ("업스케일만", True, False, None),
        ("이진화만", False, True, None),
        ("업스케일+이진화", True, True, None),
        ("업스케일+이진화+psm6", True, True, 6),
        ("업스케일+이진화+psm11", True, True, 11),
    ]

    results = {name: {f: 0 for f in FIELDS} for name, *_ in combos}
    totals = {name: 0 for name, *_ in combos}

    for case in cases:
        image_path = IMAGES_DIR / case["image"]
        if not image_path.exists():
            continue
        gold = case["gold"]
        raw_image = Image.open(image_path)

        for name, upscale, binarize, psm in combos:
            processed = preprocess(raw_image, upscale, binarize)
            text = ocr_with_config(processed, psm)
            events = extract_events_regex(text)
            predicted = events[0].model_dump() if events else {}
            totals[name] += 1
            for f in FIELDS:
                if normalize(predicted.get(f)) == normalize(gold.get(f)):
                    results[name][f] += 1

        print(f"=== {case['image']} 처리 완료 ===")

    print("\n== 결과 ==")
    n = len(cases)
    for name, *_ in combos:
        line = f"{name}: "
        line += " ".join(f"{f}={results[name][f]}/{n}" for f in FIELDS)
        print(line)


if __name__ == "__main__":
    main()
