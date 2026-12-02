"""
tests/test_ocr.py
core/ocr.py의 전처리(_preprocess) 로직 테스트 — 실제 tesseract 바이너리 호출
없이 PIL 변환만 검증(2026-12-02, eval/experiments/tesseract_tuning.py 실험
결과 반영).
"""

from PIL import Image

from core.ocr import _preprocess


def test_preprocess_upscales_small_images():
    small = Image.new("RGB", (500, 300), color="white")
    result = _preprocess(small)
    assert result.size == (1000, 600)  # 짧은 변(300) < _MIN_DIMENSION이라 2배


def test_preprocess_does_not_upscale_large_images():
    large = Image.new("RGB", (2000, 1500), color="white")
    result = _preprocess(large)
    assert result.size == (2000, 1500)


def test_preprocess_produces_binarized_grayscale():
    image = Image.new("RGB", (2000, 1500), color=(120, 120, 120))
    result = _preprocess(image)
    assert result.mode == "L"
    pixel_values = set(result.getdata())
    assert pixel_values <= {0, 255}  # 이진화 — 중간톤 없이 흑/백만
