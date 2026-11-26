"""
eval/experiments/fetch_portal_images.py
실험 C 샘플 수집용 — 포탈 시설(공사) 게시판(adm/107)의 포스터 원본 이미지를
eval/experiments/ocr_gold/images/에 받아둔다. OCR은 안 돌린다(그건
ocr_compare.py가 Tesseract/Docling 양쪽으로 비교할 몫) — scripts/ocr_portal_facility.py의
로그인·목록·이미지 URL 추출 로직을 그대로 재사용하고 원본 바이트만 저장한다는
점만 다르다.

실행: python -m eval.experiments.fetch_portal_images [--limit N]
"""

import argparse
import io
import os
from pathlib import Path

import requests
from dotenv import load_dotenv
from PIL import Image
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

load_dotenv()

from core.crawler import login_and_get_driver
from scripts.ocr_portal_facility import BOARD_URL, list_posts

OUT_DIR = Path(__file__).parent / "ocr_gold" / "images"


def fetch_images(driver, cookies: dict, pst_no: str, title: str) -> list[bytes]:
    driver.get(BOARD_URL)
    driver.execute_script(
        "arguments[0].click();",
        driver.find_element(By.CSS_SELECTOR, f'a[data-pst-no="{pst_no}"]'),
    )
    body_el = WebDriverWait(driver, 15).until(
        EC.presence_of_element_located((By.CSS_SELECTOR, "pre.pre-basic"))
    )
    out = []
    for img in body_el.find_elements(By.TAG_NAME, "img"):
        src = img.get_attribute("src")
        if not src:
            continue
        resp = requests.get(src, cookies=cookies, timeout=30)
        out.append(resp.content)
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=10)
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    driver = login_and_get_driver(os.environ["KAIST_ID"])
    try:
        posts = list_posts(driver, args.limit)
        cookies = {c["name"]: c["value"] for c in driver.get_cookies()}

        for pst_no, title in posts:
            images = fetch_images(driver, cookies, pst_no, title)
            for i, data in enumerate(images):
                try:
                    fmt = (Image.open(io.BytesIO(data)).format or "png").lower()
                except Exception:
                    fmt = "png"
                path = OUT_DIR / f"portal-{pst_no}-{i}.{fmt}"
                path.write_bytes(data)
                print(f"[fetch_portal_images] {title} -> {path} ({len(data)} bytes)")
    finally:
        driver.quit()


if __name__ == "__main__":
    main()
