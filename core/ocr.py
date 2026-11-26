"""
core/ocr.py
Map-It — 포스터 이미지 OCR 공용 헬퍼 (2026-11-11)

scripts/ocr_portal_facility.py가 먼저 썼던 pytesseract 설정을 뽑아서 공용으로
만듦 — scripts/fill_missing_location.py도 같은 설정(Tesseract 경로, kor+eng)을
그대로 써야 하므로 중복 대신 여기서 한 번만.
"""

import io
import os
import platform

import pytesseract
import requests
from PIL import Image

# TESSERACT_CMD 안 주면 윈도우 기본 설치 경로를 썼는데, GitHub Actions
# 러너(리눅스)에서는 이 경로가 존재하지 않아 바이너리를 apt-get으로 설치해도
# pytesseract가 못 찾았다(2026-11-26 발견 — 2026-11-22 ingest.yml에 tesseract-ocr
# 설치 단계를 추가했지만 이 하드코딩 때문에 여전히 안 됐을 것). 리눅스는 PATH에
# 있는 "tesseract"를 그대로 쓰게 플랫폼별 기본값을 나눈다.
_DEFAULT_TESSERACT_CMD = (
    r"C:\Program Files\Tesseract-OCR\tesseract.exe" if platform.system() == "Windows" else "tesseract"
)
pytesseract.pytesseract.tesseract_cmd = os.getenv("TESSERACT_CMD", _DEFAULT_TESSERACT_CMD)


def ocr_image_bytes(payload: bytes) -> str:
    """이미지 bytes를 받아 OCR 텍스트를 돌려준다(다운로드 없이 — 메일 첨부처럼
    이미 메모리에 있는 경우용, 2026-11-11). 실패하면 빈 문자열(OCR 실패가
    파이프라인을 막으면 안 됨)."""
    try:
        image = Image.open(io.BytesIO(payload))
        return pytesseract.image_to_string(image, lang="kor+eng").strip()
    except Exception:
        return ""


def ocr_image_url(url: str, timeout: int = 30) -> str:
    """이미지 URL을 받아 OCR 텍스트를 돌려준다. 실패하면 빈 문자열(호출부가
    원문 텍스트만으로도 계속 진행할 수 있게 — OCR 실패가 파이프라인을 막으면
    안 됨)."""
    try:
        resp = requests.get(url, timeout=timeout)
        resp.raise_for_status()
        return ocr_image_bytes(resp.content)
    except Exception:
        return ""
