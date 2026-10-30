"""
scripts/ocr_portal_facility.py
Map-It — 포탈 시설(공사) 게시판 OCR 검증 리포트 (2026-10-30)

adm/107(시설) 게시판 공사 공지는 본문이 포스터 이미지뿐이라 extract_events_regex()가
텍스트에서 아무것도 못 건진다(2026-10-30 확인, 샘플 6건 전부 본문 텍스트 0자, 날짜·
장소는 이미지 안에만 있음). 로그인된 driver로 이미지를 받아 Tesseract OCR →
그 텍스트를 extract_events_regex()에 태운 결과를 사람이 검토할 md 리포트로 남긴다.

DB write 없음 — 테스트 단계(2026-10-30 사용자 결정). 결과가 괜찮으면 자동 반영으로
바꿀지는 그 뒤에 판단한다.

실행 (레포 루트, venv 활성화 상태):
  python -m scripts.ocr_portal_facility [--limit N]
"""

import argparse
import io
import os
from datetime import datetime

import pytesseract
import requests
from dotenv import load_dotenv
from PIL import Image
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from core.crawler import login_and_get_driver
from core.extractor_regex import extract_events_regex

load_dotenv()

BOARD_URL = "https://portal.kaist.ac.kr/kaist/portal/board/adm/107"

pytesseract.pytesseract.tesseract_cmd = os.getenv(
    "TESSERACT_CMD", r"C:\Program Files\Tesseract-OCR\tesseract.exe"
)


def list_posts(driver, limit: int) -> list[tuple[str, str]]:
    driver.get(BOARD_URL)
    seen: dict[str, str] = {}
    for a in driver.find_elements(By.CSS_SELECTOR, "a[data-pst-no]"):
        no = a.get_attribute("data-pst-no")
        title = a.text.strip()
        if no and title and no not in seen:
            seen[no] = title
        if len(seen) >= limit:
            break
    return list(seen.items())


def ocr_post(driver, cookies: dict, pst_no: str) -> tuple[str, str]:
    """해당 글을 열어 (본문 텍스트, OCR 텍스트 — 이미지 여러 장이면 이어붙임)을 반환."""
    driver.get(BOARD_URL)
    driver.execute_script(
        "arguments[0].click();",
        driver.find_element(By.CSS_SELECTOR, f'a[data-pst-no="{pst_no}"]'),
    )
    body_el = WebDriverWait(driver, 15).until(
        EC.presence_of_element_located((By.CSS_SELECTOR, "pre.pre-basic"))
    )
    body_text = body_el.text.strip()

    ocr_chunks = []
    for img in body_el.find_elements(By.TAG_NAME, "img"):
        src = img.get_attribute("src")
        if not src:
            continue
        resp = requests.get(src, cookies=cookies, timeout=30)
        image = Image.open(io.BytesIO(resp.content))
        ocr_chunks.append(pytesseract.image_to_string(image, lang="kor+eng").strip())
    return body_text, "\n---\n".join(ocr_chunks)


def build_report(rows: list[dict]) -> str:
    lines = [
        f"# 포탈 시설 게시판 OCR 검증 리포트 ({datetime.now():%Y-%m-%d %H:%M})",
        "",
        "DB에 반영 안 됨 — 사람이 검토용. 결과 괜찮으면 자동 반영 전환 여부를 판단한다.",
        "",
    ]
    for row in rows:
        lines.append(f"## {row['title']}")
        lines.append("")
        lines.append(f"- 원문 본문: {row['body_text'] or '(없음, 이미지만)'}")
        lines.append("- OCR 텍스트:")
        lines.append("```")
        lines.append(row["ocr_text"] or "(이미지 없음)")
        lines.append("```")
        lines.append("- extract_events_regex() 결과:")
        if row["events"]:
            for ev in row["events"]:
                lines.append(
                    f"  - 제목={ev.title!r} 날짜={ev.date_start}~{ev.date_end} "
                    f"시간={ev.time_start}~{ev.time_end} "
                    f"건물={ev.building_name}({ev.building_code}) "
                    f"장소={ev.location_raw!r} 호실={ev.room!r}"
                )
        else:
            lines.append("  - (추출 실패 — 이벤트 0건)")
        lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=10)
    args = parser.parse_args()

    driver = login_and_get_driver(os.environ["KAIST_ID"])
    try:
        posts = list_posts(driver, args.limit)
        cookies = {c["name"]: c["value"] for c in driver.get_cookies()}

        rows = []
        for pst_no, title in posts:
            body_text, ocr_text = ocr_post(driver, cookies, pst_no)
            combined = f"{title}\n{body_text}\n{ocr_text}"
            events = extract_events_regex(combined)
            rows.append(
                {"title": title, "body_text": body_text, "ocr_text": ocr_text, "events": events}
            )
            print(f"[ocr_portal_facility] {title} — 이벤트 {len(events)}건 추출")
    finally:
        driver.quit()

    os.makedirs("logs", exist_ok=True)
    out_path = f"logs/ocr_portal_facility_{datetime.now():%Y%m%d_%H%M%S}.md"
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(build_report(rows))

    print(f"\n리포트 저장: {out_path}")


if __name__ == "__main__":
    main()
