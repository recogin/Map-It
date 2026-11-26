"""
eval/experiments/docling_extract.py
venv-docling 전용 실행 스크립트 — Docling + (EasyOCR|RapidOCR)로 이미지 한 장을
Markdown 텍스트로 변환해 stdout에 그대로 찍는다. 메인 venv엔 docling/torch를
안 깔아서(requirements.txt 오염 금지, docs/EXPERIMENTS_JEV_DOCLING.md §0) 이
스크립트만 별도 venv에서 subprocess로 호출한다.

실행(venv-docling 안에서):
  python -m eval.experiments.docling_extract <image_path> --engine easyocr|rapidocr --out <output.txt>

stdout엔 안 씀 — Windows 콘솔/셸 리다이렉션 기본 인코딩이 cp949라 한글이
U+FFFD로 깨져 돌이킬 수 없이 손실됨(2026-11-26 실측 확인). --out 파일에
UTF-8로 직접 쓴다."""

import argparse
import tempfile
from pathlib import Path

from PIL import Image

from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import (
    EasyOcrOptions,
    PdfPipelineOptions,
    RapidOcrOptions,
)
from docling.document_converter import DocumentConverter, ImageFormatOption
from docling.pipeline.standard_pdf_pipeline import StandardPdfPipeline


def build_converter(engine: str) -> DocumentConverter:
    if engine == "easyocr":
        ocr_options = EasyOcrOptions(lang=["ko", "en"])
    elif engine == "rapidocr":
        ocr_options = RapidOcrOptions(lang=["korean", "english"])
    else:
        raise ValueError(f"unknown engine: {engine}")

    pipeline_options = PdfPipelineOptions(do_ocr=True, ocr_options=ocr_options)
    return DocumentConverter(
        format_options={
            InputFormat.IMAGE: ImageFormatOption(
                pipeline_cls=StandardPdfPipeline, pipeline_options=pipeline_options
            )
        }
    )


# 큰 포스터(세로로 긴 시간표·프로그램 전문 등)는 전체 해상도로 넣으면 레이아웃
# 모델+OCR 모델이 동시에 메모리를 요구해서 RapidOCR도 OOM 남(2026-11-26, 16GB/
# 여유 2.5GB 머신에서 1.7MB짜리 심포지엄 프로그램 포스터로 재현, 엔진 무관).
# 가로/세로 둘 다 이 한도로 축소해서 넣는다 — 글자가 안 보일 만큼 줄이는 상한은
# 아니고, 메모리 한도 안에서 돌아가게 하는 최소 축소.
_MAX_DIMENSION = 1200


def _resized_copy(image_path: str, tmp_dir: str) -> str:
    image = Image.open(image_path)
    if max(image.size) <= _MAX_DIMENSION:
        return image_path
    image.thumbnail((_MAX_DIMENSION, _MAX_DIMENSION), Image.LANCZOS)
    out_path = str(Path(tmp_dir) / f"resized_{Path(image_path).name}")
    image.convert("RGB").save(out_path)
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("image_path")
    parser.add_argument("--engine", choices=["easyocr", "rapidocr"], required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    converter = build_converter(args.engine)
    with tempfile.TemporaryDirectory() as tmp_dir:
        resized_path = _resized_copy(args.image_path, tmp_dir)
        result = converter.convert(resized_path)
    Path(args.out).write_text(result.document.export_to_markdown(), encoding="utf-8")


if __name__ == "__main__":
    main()
