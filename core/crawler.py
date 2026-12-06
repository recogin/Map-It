"""
core/crawler.py
Map-It — 공지 크롤러

세 가지 경로를 제공한다:

  0. fetch_notice_text(url)  — POST /analyze(api/main.py)가 URL 입력을 받았을 때 씀.
                               로그인 불필요, 공지 상세 페이지 하나를 그대로 fetch해서
                               본문 텍스트만 뽑아낸다.
  1. crawl_public_boards()  — 로그인 불필요. KAIST 공개 API로 알림사항·학사공지 수집.
                               (PRD에서 "세미나/행사 게시판은 실패, 알림사항/학사공지는 성공"
                                으로 확인된 그 API)
  2. login_and_get_driver() + crawl_portal_seminars(driver, target_date=None)
                             — SSO 로그인 필요. 공개 API가 못 잡는 세미나/행사 캘린더용.
                               2단계 인증 번호는 실행할 때마다 휴대폰에서 수동 승인 필요
                               (완전 자동화 불가 — PRD 제약사항에 명시된 부분).
                               target_date(YYYY-MM-DD)를 주면 그 날짜가 속한 주로 범위를
                               옮길 수 있음(기본은 이번 주) — 방학 중 실제 행사 데이터
                               검증용으로 Day 8에서 추가.

원본: mapit-test/fetch_notices.py, login.py, crawl.py 를 통합·정리.
"""

import json
import os
import re
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime

import requests
from bs4 import BeautifulSoup

from .notify import notify_slack
from .regex_utils import (
    extract_building_code,
    extract_event_dates,
    get_this_week,
    has_location_changed_flag,
    is_event_this_week,
    is_map_worthy,
    strip_html,
)


class NoticeFetchError(Exception):
    """fetch_notice_text()가 URL을 못 가져오거나 파싱할 내용이 없을 때 던짐.
    api/main.py에서 이걸 잡아서 502/422 같은 구조화된 에러 응답으로 바꾼다."""


# ══════════════════════════════════════════════════════════════
# 0. 단일 URL fetch (POST /analyze 용)
# ══════════════════════════════════════════════════════════════

_NOISE_TAGS = ["script", "style", "nav", "header", "footer", "noscript", "iframe", "svg"]


_INSTAGRAM_POST_RE = re.compile(r"instagram\.com/(?:p|reel)/")

# 비공개 계정·로그인 유도 벽에 걸리면 인스타그램이 돌려주는 안내문 — 실측(2026-11-18)
# 기준 공개 게시글에는 안 나오는 문구라 이거로 "읽을 수 없는 글"을 바로 구분한다.
# 비공개 계정 자체를 열 방법은 없음(사용자 결정, 2026-11-26) — 명확한 사유만 알려준다.
_INSTAGRAM_LOGIN_WALL_MARKERS = (
    "이 계정은 비공개", "This Account is Private",
    "로그인해야 사진과 동영상을 볼 수 있어요", "Log in to see photos and videos",
)


def _is_instagram_login_wall(body_text: str) -> bool:
    return any(marker in body_text for marker in _INSTAGRAM_LOGIN_WALL_MARKERS)


def _fetch_instagram_text(url: str, timeout: int) -> str:
    """
    인스타그램 게시글 URL을 로그인 없이 Selenium으로 열어서 캡션 텍스트 +
    게시물 이미지(포스터) OCR 텍스트를 합쳐 반환한다(2026-11-18, 사용자 요청 —
    "자동 크롤링 말고 제보 들어왔을 때만 그때그때 처리"). requests.get()으로는
    로그인 유도 SPA 껍데기만 받아지는 걸 확인했고(2026-11-18 실측), 실제
    렌더링된 DOM에는 비로그인 상태에서도 캡션·게시물 이미지가 전부 있음.

    **로그인은 절대 안 함** — 매 호출마다 새 headless Chrome을 띄우고 끝나면
    바로 닫아서, 세션·쿠키가 하나도 안 남는다. 계정 자격증명 자체를 안 쓰므로
    계정 정지/잠김 리스크가 없음(로그인 자동화였다면 생겼을 리스크, 사용자와
    상의 후 이 방식으로 확정).

    이미지 판별: 게시물 본문 이미지는 naturalWidth가 커서(실측 ~3260px) 프로필
    사진(150px)·피드 썸네일(~480~512px)과 폭으로 구분된다 — alt 텍스트에
    "프로필 사진"이 있으면 추가로 제외.
    """
    from selenium import webdriver
    from selenium.webdriver.chrome.service import Service
    from webdriver_manager.chrome import ChromeDriverManager

    options = webdriver.ChromeOptions()
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--window-size=1920,1080")

    driver = webdriver.Chrome(service=Service(ChromeDriverManager().install()), options=options)
    try:
        driver.get(url)
        time.sleep(3)  # 이미지·로그인 유도 모달 로딩 대기
        body_text, image_urls = _extract_instagram_body_and_images(driver)
    finally:
        driver.quit()

    if _is_instagram_login_wall(body_text):
        raise NoticeFetchError(f"{url} 은 비공개 계정이거나 로그인이 필요해 읽을 수 없습니다.")

    return _build_instagram_text(url, body_text, image_urls, timeout)


def _extract_instagram_body_and_images(driver) -> tuple[str, list[str]]:
    """렌더링된 driver에서 본문 텍스트와 게시물 이미지(포스터) URL 목록을 뽑는다.
    driver 생성·정리와 분리해서 가짜 driver로 단위 테스트할 수 있게 함.

    이미지 판별: 게시물 본문 이미지는 naturalWidth가 커서(실측 ~3260px) 프로필
    사진(150px)·피드 썸네일(~480~512px)과 폭으로 구분된다 — alt 텍스트에
    "프로필" 사진이 있으면 추가로 제외.
    """
    # body 전체를 쓰면 로그인 유도 네비게이션 바("Log In" 등)가 캡션보다 먼저
    # DOM에 나와서 extract_title()이 그걸 제목으로 집었음(2026-11-26, F29 실제
    # 테스트 제보 — 날짜·시간·장소는 정상 추출됐지만 제목만 "Log In"으로 나옴).
    # 게시물 캡션은 <article> 안에 있어서 그쪽을 먼저 시도하고, 레이아웃이
    # 바뀌어 못 찾으면 기존처럼 body 전체로 안전하게 되돌아간다.
    try:
        body_text = driver.find_element("tag name", "article").text
    except Exception:  # noqa: BLE001 — Selenium NoSuchElementException 등, 레이아웃 변경 대비
        body_text = driver.find_element("tag name", "body").text

    image_urls = []
    for img in driver.find_elements("tag name", "img"):
        try:
            if img.size.get("width", 0) < 1000:
                continue
            alt = img.get_attribute("alt") or ""
            if "프로필" in alt or "profile" in alt.lower():
                continue
            src = img.get_attribute("src")
            if src:
                image_urls.append(src)
        except Exception:  # noqa: BLE001 — 개별 이미지 하나 실패로 전체를 죽이지 않음
            continue
    return body_text, image_urls


def _build_instagram_text(url: str, body_text: str, image_urls: list[str], timeout: int) -> str:
    """본문 텍스트 + 이미지들의 OCR 텍스트를 합친다. 이미지 다운로드·OCR 호출
    부분만 분리해서 테스트에서 requests.get/ocr_image_bytes를 가짜로 바꿀 수
    있게 함."""
    from .ocr import ocr_image_bytes

    ocr_chunks = []
    for src in image_urls:
        try:
            resp = requests.get(src, headers={"User-Agent": "Mozilla/5.0"}, timeout=timeout)
            resp.raise_for_status()
            ocr_chunks.append(ocr_image_bytes(resp.content))
        except Exception as e:  # noqa: BLE001 — 이미지 하나 실패해도 나머지는 계속
            print(f"[crawler] 인스타 이미지 다운로드/OCR 실패: {e}")

    text = body_text + "\n" + "\n".join(filter(None, ocr_chunks))
    if not text.strip():
        raise NoticeFetchError(f"{url} 에서 텍스트를 추출하지 못했습니다 (빈 본문).")
    return text


def fetch_notice_text(url: str, timeout: int = 10) -> str:
    """
    공지 상세 페이지 URL 하나를 fetch해서 본문으로 추정되는 텍스트를 반환한다.

    crawl_public_boards()가 쓰는 strip_html()은 API가 주는 짧은 'contents' HTML
    조각(공지 본문만)을 대상으로 정규식으로 태그만 벗기는 방식이라, 메뉴/스크립트/
    스타일까지 다 들어있는 완전한 웹페이지에 그대로 쓰면 노이즈(예: <script> 안의
    JS 코드)가 텍스트에 그대로 섞여 들어간다. 그래서 여기서는 BeautifulSoup으로
    script/style/nav/header/footer 태그를 먼저 제거한 뒤 get_text()를 쓴다.

    get_text(separator="\\n")로 줄바꿈을 보존하는 이유: regex_utils의 "기간:"/"장소:"
    라벨 필드 추출이 같은 줄 안에서만 값을 캡처하도록 설계되어 있어서(extract_period_raw,
    extract_location_raw), 줄바꿈이 뭉개지면 다음 필드 내용까지 한 줄로 이어붙여져
    엉뚱한 값을 캡처할 위험이 있다.

    인스타그램 게시글 URL은 일반 requests.get()으로 안 되는 걸 확인해서(로그인
    유도 SPA 껍데기만 받아짐) _fetch_instagram_text()로 분기한다.
    """
    if _INSTAGRAM_POST_RE.search(url):
        return _fetch_instagram_text(url, timeout)

    try:
        resp = requests.get(
            url,
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=timeout,
        )
        resp.raise_for_status()
    except requests.exceptions.RequestException as e:
        raise NoticeFetchError(f"{url} 요청 실패: {e}") from e

    soup = BeautifulSoup(resp.text, "html.parser")
    for tag_name in _NOISE_TAGS:
        for tag in soup.find_all(tag_name):
            tag.decompose()

    text = soup.get_text(separator="\n")
    # 각 줄 앞뒤 공백(레이아웃용 들여쓰기/탭)을 정리하고 빈 줄은 통째로 제거한다.
    # 줄 자체(라벨 필드 경계)는 그대로 보존해서 "기간:"/"장소:" 같은-줄 캡처가
    # 안 깨지게 함.
    lines = [line.strip() for line in text.splitlines()]
    lines = [line for line in lines if line]
    text = "\n".join(lines)

    if not text.strip():
        raise NoticeFetchError(f"{url} 에서 텍스트를 추출하지 못했습니다 (빈 본문).")

    return text


# ══════════════════════════════════════════════════════════════
# 1. 공개 API 크롤러 (로그인 불필요)
# ══════════════════════════════════════════════════════════════

API_URL = "https://kaist.ac.kr/_module/api/json.php"

BOARDS = {
    "알림사항": {"code": "0801", "site_dvs_cd": "kr"},
    "학사공지": {"code": "0802", "site_dvs_cd": "kr"},
}


FETCH_TIMEOUT_SEC = 30  # GitHub 러너(해외)에서 10초 timeout으로 간헐 실패(2026-10-06)
FETCH_RETRIES = 3


def fetch_board(code: str, site_dvs_cd: str = "kr",
                 display: int = 100, start: int = 1) -> list[dict]:
    params = {"code": code, "site_dvs_cd": site_dvs_cd, "display": display, "start": start}
    url = API_URL + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT_SEC) as resp:
        raw = resp.read().decode("utf-8")
    data = json.loads(raw)
    return data if isinstance(data, list) else []


_IMG_SRC_RE = re.compile(r'<img[^>]+src=["\']([^"\']+)["\']', re.IGNORECASE)


def extract_poster_image_url(html: str) -> str | None:
    """
    공지 본문 HTML에서 포스터 이미지(첫 번째 <img> 태그)의 절대 URL을 뽑는다
    (2026-10-16, 사용자 요청). KAIST 공지는 이미지가 자체 서버의 상대 경로로
    박혀있어서(예: "/_prog/download/?editor_image=/images/000140/poster.jpg")
    이미 공개 URL이라 재호스팅 없이 그대로 쓸 수 있음 — 앞에 도메인만 붙이면 됨.
    """
    m = _IMG_SRC_RE.search(html or "")
    if not m:
        return None
    src = m.group(1)
    return src if src.startswith("http") else f"https://www.kaist.ac.kr{src}"


def crawl_public_boards(display: int = 100, this_week_only: bool = True) -> list[dict]:
    """
    알림사항·학사공지 게시판을 수집해서:
      ① 장소/행사 관련성 필터 (is_map_worthy)
      ② (옵션) 이번 주 날짜 필터
    를 거친 후보 리스트를 반환한다. 각 item은 extractor 입력으로 바로 쓸 수 있는
    'contents_plain' 필드를 포함한다.
    """
    week_start, week_end = get_this_week()
    candidates: list[dict] = []

    errors = []
    for board_name, params in BOARDS.items():
        items = None
        for attempt in range(FETCH_RETRIES):
            try:
                items = fetch_board(params["code"], params["site_dvs_cd"], display=display)
                break
            except Exception as e:
                print(f"[crawler] {board_name} 크롤링 실패 (시도 {attempt + 1}/{FETCH_RETRIES}): {e}")
                if attempt + 1 < FETCH_RETRIES:
                    time.sleep(2 * (attempt + 1))
        if items is None:
            errors.append(board_name)
            continue

        for item in items:
            item["board"] = board_name
            item["contents_plain"] = strip_html(item.get("contents", ""))
            item["image_url"] = extract_poster_image_url(item.get("contents", ""))
            combined = item.get("subject", "") + " " + item["contents_plain"]
            item["building_code"] = extract_building_code(combined)
            item["event_dates"] = [str(d) for d in extract_event_dates(combined)]
            item["location_changed"] = has_location_changed_flag(combined)

            if not is_map_worthy(combined):
                continue
            if this_week_only and not is_event_this_week(item, week_start, week_end):
                continue
            candidates.append(item)

    def sort_key(x):
        dates = x.get("event_dates", [])
        return dates[0] if dates else x.get("reg_date", "")

    if len(errors) == len(BOARDS):
        # 전부 실패한 건 "이번 주 행사 0건"과 구분해야 함 — 0건으로 성공 처리하면
        # 워크플로가 조용히 초록불로 끝남(2026-10-06 실제로 그렇게 됨).
        raise RuntimeError(f"공개 게시판 전부 실패: {', '.join(errors)}")

    candidates.sort(key=sort_key)
    return candidates


# ══════════════════════════════════════════════════════════════
# 2. 포털 세미나 캘린더 크롤러 (SSO 로그인 필요)
# ══════════════════════════════════════════════════════════════

def login_and_get_driver(kaist_id: str):
    """
    KAIST 포털 SSO 로그인.
    2단계 인증 번호가 뜨면 콘솔에 출력 + Slack 전송되고, 휴대폰에서 수동으로
    승인해야 함(완전 자동화 불가 — PRD 8. 제약 조건 참고). KAIST 포털 자체
    타이머가 승인번호 유효 시간 3분이라(2026-10-01 확인), 승인 대기는 그보다
    넉넉히 짧게 잡은 190초로 둔다 — 그 전 단계(사람이 준비될 때까지 기다리는
    것)는 이 함수 호출 전에 GitHub Actions 이슈 승인 게이트가 이미 처리하고
    왔다는 전제라, 여기 도달했을 땐 이미 핸드폰을 보고 있을 거라고 가정한다.
    """
    from selenium import webdriver
    from selenium.webdriver.chrome.service import Service
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support.ui import WebDriverWait
    from selenium.webdriver.support import expected_conditions as EC
    from webdriver_manager.chrome import ChromeDriverManager

    # GitHub Actions 러너는 디스플레이가 없어서 headless 필수(2026-10-01, 포털
    # 세미나 캘린더 수집을 CI로 옮기며 추가). --no-sandbox/--disable-dev-shm-usage
    # 는 컨테이너 환경에서 Chrome이 흔히 요구하는 플래그.
    options = webdriver.ChromeOptions()
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    # 헤드리스 기본 창(800x600)에선 포털 반응형 레이아웃이 메뉴 버튼을 숨길 수 있음
    # (2026-10-06 실패 — Cowork 확인 결과 셀렉터는 로그인 후 메인에 그대로 존재).
    options.add_argument("--window-size=1920,1080")

    # Chrome은 떴는데 로컬 chromedriver와의 통신 자체가 간헐적으로 멎는 사례가
    # 있음(2026-10-06, 2026-10-11 재발 — driver.get()이 urllib3 ReadTimeoutError로
    # 실패, MFA 번호가 뜨기도 전이라 사람 승인이 허비됨). 이 시점까진 아직 사람이
    # 할 일이 없으므로(승인은 이미 끝났고 번호는 아직 안 뜸) 새 Chrome으로 1회
    # 재시도 — 그래도 안 되면 진짜 문제라 그대로 올림.
    driver = None
    last_error = None
    for attempt in range(2):
        driver = webdriver.Chrome(service=Service(ChromeDriverManager().install()), options=options)
        try:
            driver.get("https://portal.kaist.ac.kr")
            break
        except Exception as e:
            last_error = e
            print(f"[crawler] 포털 접속 실패(시도 {attempt + 1}/2): {e}")
            driver.quit()
            driver = None
    if driver is None:
        raise last_error

    wait = WebDriverWait(driver, 20)
    approval_wait = WebDriverWait(driver, 190)  # KAIST 자체 제한 3분(180초) + 여유

    # KAIST_LOGIN_MODE=email_otp — 2026-10-16부터 진행 중인 1주 무인화 실험.
    # 기본값은 폰 승인 로그인이고, 실험 결과를 본 뒤 기본 경로를 결정한다.
    if os.getenv("KAIST_LOGIN_MODE") == "email_otp":
        _login_via_email_otp(driver, wait, kaist_id)
    else:
        _login_via_phone_mfa(driver, wait, approval_wait, kaist_id)

    if _dismiss_new_device_notice(driver):
        print("ℹ️ 새 기기 알림 화면 건너뜀 (Do Not Register)")

    return driver


def _login_via_phone_mfa(driver, wait, approval_wait, kaist_id: str) -> None:
    """간편 로그인(기본값) — ID 입력 뒤 휴대폰에서 번호 수동 승인."""
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support import expected_conditions as EC

    wait.until(EC.element_to_be_clickable((By.ID, "btn-sso-login"))).click()
    wait.until(EC.presence_of_element_located((By.ID, "login_id_mfa"))).send_keys(kaist_id)
    driver.find_element(By.CLASS_NAME, "btn_login").click()

    print("\n⏳ 인증 번호 대기 중...")
    wait.until(EC.presence_of_element_located((By.CLASS_NAME, "nember_wrap")))
    spans = driver.find_elements(By.CSS_SELECTOR, ".nember_wrap span")
    auth_number = "".join(s.text for s in spans)
    print(f"\n📱 핸드폰에서 이 번호를 선택하세요 → 【{auth_number}】\n")
    notify_slack(f"📱 Map-It 포털 로그인 — 핸드폰에서 이 번호를 선택하세요 → *{auth_number}* (3분 안에)")

    print("⏳ 핸드폰 승인 대기 중...")
    approval_wait.until(EC.url_changes("https://portal.kaist.ac.kr"))
    print("✅ 로그인 성공!")


def _login_via_email_otp(driver, wait, kaist_id: str) -> None:
    """
    ID/PW 로그인 → "외부 메일" 인증 선택 → Gmail(IMAP, GMAIL_USER와 동일 계정 —
    KAIST 계정 인증 메일 수신처를 이걸로 맞춰둠) 폴링으로 인증번호 받아서 자동
    입력. 사람 개입 없음 — 승인 게이트 없이 도는 걸 전제로 한 경로라 Slack
    알림도 안 보냄(2026-10-16, 사용자 지시: "알림은 우선 빼고 파이프라인
    구현만").
    """
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support import expected_conditions as EC

    kaist_pw = os.environ["KAIST_PW"]

    # 포털 홈 → SSO 로그인 폼까지는 간편 로그인과 같은 경로(_login_via_phone_mfa도
    # 똑같이 이 버튼을 먼저 누름) — 2026-10-16 첫 실 테스트에서 이 클릭을
    # 빼먹어서 바로 다음 줄(loginTab02 탭 전환)에서 타임아웃났었음.
    wait.until(EC.element_to_be_clickable((By.ID, "btn-sso-login"))).click()
    wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, "a[href='#loginTab02']"))).click()
    wait.until(EC.presence_of_element_located((By.ID, "login_id"))).send_keys(kaist_id)
    driver.find_element(By.ID, "login_pwd").send_keys(kaist_pw)
    driver.find_element(By.CSS_SELECTOR, "#loginTab02 .btn_login").click()

    # 외부 메일 인증 수단을 고르는 순간 KAIST 쪽 3분 타이머가 시작됨(승인번호
    # 선택과 같은 제한) — 그 전에 메일함 상태를 먼저 찍어서(baseline), 그
    # 시점 이후 새로 도착한 메일만 인증번호로 인정한다(이전에 받은 OTP 메일을
    # 잘못 재사용하지 않게).
    baseline_uids = _gmail_otp_uids()
    print("\n📧 외부 메일 인증번호 요청 중...")
    wait.until(EC.element_to_be_clickable((By.ID, "email"))).click()

    print("⏳ 인증 메일 도착 대기 중...")
    code = _poll_gmail_otp_code(baseline_uids, timeout_sec=150)
    # 공개 레포 Actions 로그에 남으므로 인증번호 값은 찍지 않는다(2026-12-06).
    print("✅ 인증번호 확인")

    driver.find_element(By.ID, "crtfc_no").send_keys(code)
    driver.find_element(By.ID, "proc").click()

    wait.until(EC.url_changes("https://portal.kaist.ac.kr"))
    print("✅ 로그인 성공!")


# KAIST 본인인증 메일 제목 — 에러 메시지 표시용. 실제 검색어는 아래
# _OTP_MAIL_SEARCH_TERM(ASCII만) 참고.
_OTP_MAIL_SUBJECT = "KAIST 본인인증번호"

# imaplib.uid()가 명령을 ASCII로만 인코딩해서, 검색어에 한글이 섞이면
# UnicodeEncodeError가 남(2026-10-16 첫 실 테스트에서 실제로 겪음) — 그래서
# X-GM-RAW 검색어 자체는 제목의 ASCII 부분만 쓴다. 이 계정에 "KAIST"가 들어간
# 다른 메일이 거의 없고, baseline UID 비교로 "이전부터 있던 메일"은 걸러내므로
# 느슨한 검색어로도 충분하다.
_OTP_MAIL_SEARCH_TERM = "KAIST"


def _gmail_all_mail_folder(imap) -> bytes:
    """RFC 6154 \\All 플래그로 전체보관함을 찾는다(scripts/ingest_dooray.py와 같은 방식)."""
    _, folders = imap.list()
    for entry in folders:
        if rb"\All" in entry:
            return entry.split(b' "/" ')[-1].strip()
    raise RuntimeError("전체보관함(All Mail) 폴더를 못 찾았습니다.")


def _gmail_otp_uids() -> set[bytes]:
    """지금 이 순간 존재하는 OTP 메일 UID 집합 — "새로 온 것"을 가리기 위한 기준선."""
    import imaplib

    user = os.environ["GMAIL_USER"]
    password = os.environ["GMAIL_APP_PASSWORD"]
    with imaplib.IMAP4_SSL("imap.gmail.com", 993) as imap:
        imap.login(user, password)
        imap.select(_gmail_all_mail_folder(imap))
        _, data = imap.uid("search", None, "X-GM-RAW", f'subject:{_OTP_MAIL_SEARCH_TERM}')
        return set(data[0].split())


def _poll_gmail_otp_code(baseline_uids: set[bytes], timeout_sec: int = 150, poll_interval: int = 5) -> str:
    """baseline_uids 이후 새로 도착한 OTP 메일에서 6자리 인증번호를 뽑는다."""
    import email
    import imaplib
    import re

    user = os.environ["GMAIL_USER"]
    password = os.environ["GMAIL_APP_PASSWORD"]
    deadline = time.time() + timeout_sec

    while time.time() < deadline:
        with imaplib.IMAP4_SSL("imap.gmail.com", 993) as imap:
            imap.login(user, password)
            imap.select(_gmail_all_mail_folder(imap))
            _, data = imap.uid("search", None, "X-GM-RAW", f'subject:{_OTP_MAIL_SEARCH_TERM}')
            new_uids = set(data[0].split()) - baseline_uids
            if new_uids:
                newest = max(new_uids, key=int)
                _, msg_data = imap.uid("fetch", newest, "(RFC822)")
                msg = email.message_from_bytes(msg_data[0][1])
                body = msg.get_payload(decode=True) if not msg.is_multipart() else b""
                if msg.is_multipart():
                    for part in msg.walk():
                        if part.get_content_type() == "text/plain":
                            body = part.get_payload(decode=True)
                            break
                text = (body or b"").decode("utf-8", errors="ignore")
                match = re.search(r"\b(\d{6})\b", text)
                if match:
                    return match.group(1)
        time.sleep(poll_interval)

    raise TimeoutError(f"{_OTP_MAIL_SUBJECT} 메일이 {timeout_sec}초 안에 안 도착함")


def _dismiss_new_device_notice(driver) -> bool:
    """
    GitHub Actions 러너는 매번 새 기기로 보여서(쿠키가 매 실행마다 새로 시작)
    "New Login Environment Notification" 중간 페이지가 뜰 수 있음(2026-10-11,
    5회 연속 실패 — crawl_portal_seminars가 그 페이지에서 멈춰서 셀렉터 못 찾음).
    안 뜨는 게 정상 경로라 있는지만 먼저 확인하고, 뜬 경우에만 "Do Not Register"를
    눌러서 건너뛴다. 건너뛰었으면 True, 원래 안 떴으면 False.

    타임아웃을 8초 → 20초로 늘림(2026-10-12 재발, 진단 artifact로 확인): 이
    페이지가 실제로 뜬 상황에서도 8초 안에 버튼이 clickable해지지 않으면
    "안 뜬 것"으로 오판, crawl_portal_seminars()로 그대로 진입해서 실패했음.

    url_changes()의 기준 URL은 클릭 *전*에 읽어야 한다(2026-10-12 재발, 타임아웃을
    몇 번 늘려도 그대로 재발해서 발견) — 클릭이 호출하는 nextProc()의
    location.replace()가 execute_script 호출 자체보다 빠르게 끝나버리면, 클릭
    *후*에 읽은 driver.current_url이 이미 새 URL이 되어 있어서 "변화"를 영원히
    감지 못 함(타임아웃 길이와 무관한 경쟁 조건 — 8초/10초/20초 전부 같은
    이유로 실패했었음). 회귀 테스트: tests/test_crawler.py.
    """
    from selenium.common.exceptions import TimeoutException
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support.ui import WebDriverWait
    from selenium.webdriver.support import expected_conditions as EC

    try:
        no_register = WebDriverWait(driver, 20).until(EC.element_to_be_clickable(
            (By.CSS_SELECTOR, "a.btn_basic.btn_easy.bg_dgray.mt5")))
    except TimeoutException:
        return False

    # 네이티브 .click()이 간헐적으로 막혀서(원인 미상 — 요소 자체는 존재) 안
    # 눌리는 사례가 있었음 — crawl_portal_seminars의 more_btn과 같은 방식으로
    # JS 클릭을 씀. 이 단계는 "알림이 떴는데도 못 넘어감"이라 진짜 실패로 보고
    # 조용히 넘기지 않는다(ingest_seminars.py가 예외를 잡아 진단 artifact 저장함).
    before_url = driver.current_url
    driver.execute_script("arguments[0].click();", no_register)
    WebDriverWait(driver, 20).until(EC.url_changes(before_url))
    return True


def _get_this_week_date_list() -> list[str]:
    """
    오늘부터 이번 주 일요일까지의 날짜 목록을 반환한다 (오늘이 일요일이면 오늘 하루뿐).

    원래는 "이번 주" 전체를 월요일부터 잡았는데, 그러면 이미 지나간 요일의 행사까지
    긁어오게 되고 — 그 행사들은 crawl_portal_seminars() → ingest_seminars.py로
    저장되자마자 TTL 로직이 (정상적으로) 즉시 만료 처리해버려서 프리페치 결과가
    텅 비어 보이는 문제가 있었다 (2026-08-16, 일요일에 실제로 스크립트를 돌려서
    발견 — 8/11(화) 행사가 저장은 됐는데 저장 시각 기준으로 이미 만료 상태였음).
    지도에 미리 깔아둘 건 앞으로 다가올 행사뿐이라, 지나간 요일은 애초에 크롤링
    범위에서 뺀다.
    """
    from datetime import timedelta
    today = datetime.today()
    days_until_sunday = 6 - today.weekday()  # weekday(): Mon=0 ... Sun=6
    return [(today + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(days_until_sunday + 1)]


def _get_week_date_list(target_date: str) -> list[str]:
    """
    target_date(YYYY-MM-DD)가 속한 주의 월~일 날짜 목록을 반환한다.

    _get_this_week_date_list()는 "오늘부터"만 잡아서 이미 지나간 요일 행사가
    저장 즉시 만료되는 걸 막는데, 여기서는 그 걱정이 없다 — target_date로
    명시적으로 미래(또는 과거) 특정 주를 지정하는 용도라 그 주 전체(월~일)가
    이미 다 그 시점 기준 범위 안에 있다. archive/legacy/mapit-test/crawl.py의
    get_test_week_dates()(방학 중 테스트 데이터 확보용으로 먼저 만들었던 기능)를
    그대로 옮겨온 것 — Day 1 통합 때 core/로 안 옮겨졌던 걸 Day 8에서 실제로
    "다음 주" 데이터를 검증하려고 다시 필요해져서 포팅함.
    """
    from datetime import timedelta
    monday = datetime.strptime(target_date, "%Y-%m-%d")
    monday -= timedelta(days=monday.weekday())
    return [(monday + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]


def _navigate_to_month(driver, wait, target_ym: tuple[int, int]) -> None:
    """포털 세미나 캘린더(FullCalendar)를 target_ym(year, month)에 해당하는 달로 이동시킨다."""
    from selenium.webdriver.common.by import By

    target_year, target_month = target_ym

    def current_ym():
        title = driver.find_element(By.CSS_SELECTOR, ".fc-toolbar-title").text.strip()
        # "2026년 8월" 형태
        year_str, month_str = title.replace("년", "").replace("월", "").split()
        return int(year_str), int(month_str)

    while True:
        cy, cm = current_ym()
        if (cy, cm) == (target_year, target_month):
            return
        selector = ".fc-prev-button" if (cy, cm) > (target_year, target_month) else ".fc-next-button"
        driver.execute_script("arguments[0].click();", driver.find_element(By.CSS_SELECTOR, selector))
        time.sleep(0.8)


def _scrape_panel(driver, wait) -> dict:
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support import expected_conditions as EC

    info: dict = {}
    try:
        wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, ".dv-tbl-detail-info")))
        for dl in driver.find_elements(By.CSS_SELECTOR, ".dv-tbl-detail-info dl"):
            try:
                dt = dl.find_element(By.TAG_NAME, "dt").text.strip()
                dd = dl.find_element(By.TAG_NAME, "dd").text.strip()
                if "Period" in dt:
                    info["period"] = dd
                elif "Location" in dt:
                    info["location"] = dd
            except Exception:
                continue
    except Exception:
        pass

    try:
        info["body"] = driver.find_element(By.CSS_SELECTOR, "pre.pre-basic").text.strip()
    except Exception:
        info["body"] = ""

    return info


def _retry_on_connection_timeout(fn, retries: int = 2, label: str = "명령"):
    """
    로컬 chromedriver와의 HTTP 연결이 간헐적으로 120초+ 응답을 안 주는 문제가
    있음(2026-10-06, 2026-10-11 재발 — urllib3.exceptions.ReadTimeoutError,
    KAIST 포털이 아니라 Selenium↔chromedriver 통신 레이어). Selenium 메인테이너
    공식 입장도 "이런 타임아웃은 그 자리에서 복구가 안 되니 새로 시도하라"임
    (SeleniumHQ/selenium#15626, titusfortner 코멘트). 로그인된 같은 드라이버
    세션으로 같은 명령을 다시 시도하는 것만으로 충분 — 로그인을 다시 할 필요는
    없다(그 전에 실패하는 경우는 login_and_get_driver() 쪽 별도 재시도가 처리).
    """
    last_error = None
    for attempt in range(retries):
        try:
            return fn()
        except Exception as e:
            last_error = e
            print(f"[crawler] {label} 실패(시도 {attempt + 1}/{retries}): {e}")
    raise last_error


def crawl_portal_seminars(driver, target_date: str | None = None) -> list[dict]:
    """
    로그인된 driver로 세미나/행사 캘린더를 순회하며 상세 정보를 긁어온다.

    target_date(YYYY-MM-DD)를 주면 그 날짜가 속한 주(월~일) 전체를, 안 주면
    "오늘부터 이번 주 일요일까지"를 대상으로 한다. 방학 중이라 이번 주엔 실제
    행사가 거의 없을 때, 다음 주(또는 학기 중 임의의 주)로 범위를 옮겨서 실제
    데이터로 파이프라인을 검증하고 싶을 때 씀 (Day 8).
    """
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support.ui import WebDriverWait
    from selenium.webdriver.support import expected_conditions as EC

    wait = WebDriverWait(driver, 20)
    # 로그인 직후 URL만 바뀐 중간 페이지일 수 있어서 문서 로딩이 끝날 때까지 기다림
    WebDriverWait(driver, 60).until(
        lambda d: d.execute_script("return document.readyState") == "complete")
    time.sleep(2)

    more_btn = _retry_on_connection_timeout(
        lambda: wait.until(EC.presence_of_element_located(
            (By.CSS_SELECTOR, "a.btn-icon-more[href='/kaist/portal/board/ntc/23']"))),
        label="more_btn 대기",
    )
    driver.execute_script("arguments[0].click();", more_btn)
    time.sleep(2)
    calendar_url = driver.current_url

    week_dates = _get_week_date_list(target_date) if target_date else _get_this_week_date_list()
    target_year, target_month = (int(x) for x in week_dates[0].split("-")[:2])
    _navigate_to_month(driver, wait, (target_year, target_month))

    results = []

    for date_str in week_dates:
        driver.get(calendar_url)
        time.sleep(1.5)
        _navigate_to_month(driver, wait, (target_year, target_month))

        cell_els = driver.find_elements(By.CSS_SELECTOR, f"td.fc-daygrid-day[data-date='{date_str}']")
        if not cell_els:
            continue
        cell = cell_els[0]
        has_more = bool(cell.find_elements(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))

        if has_more:
            driver.execute_script("arguments[0].click();",
                                   cell.find_element(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))
            time.sleep(1)
            count = len(driver.find_elements(By.CSS_SELECTOR, ".fc-popover a.fc-event.fc-event-start"))
            selector = ".fc-popover a.fc-event.fc-event-start"
        else:
            count = len(cell.find_elements(By.CSS_SELECTOR, "a.fc-event.fc-event-start"))
            selector = f"td.fc-daygrid-day[data-date='{date_str}'] a.fc-event.fc-event-start"
        if count == 0:
            continue

        for i in range(count):
            driver.get(calendar_url)
            time.sleep(1.5)
            _navigate_to_month(driver, wait, (target_year, target_month))
            if has_more:
                cell = driver.find_element(By.CSS_SELECTOR, f"td.fc-daygrid-day[data-date='{date_str}']")
                driver.execute_script("arguments[0].click();",
                                       cell.find_element(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))
                time.sleep(1)

            ev = driver.find_elements(By.CSS_SELECTOR, selector)[i]
            title = ev.get_attribute("title") or ev.text.strip()
            try:
                time_text = ev.find_element(By.CSS_SELECTOR, ".fc-event-time").text.strip()
            except Exception:
                time_text = "N/A"

            driver.execute_script("arguments[0].click();", ev)
            info = _scrape_panel(driver, wait)
            info["date"] = date_str
            info["time"] = time_text
            info["title"] = title
            results.append(info)

    return results


def save_seminar_markdown(results: list[dict], path: str = "weekly_events.md") -> None:
    day_names = ["월", "화", "수", "목", "금", "토", "일"]
    grouped = defaultdict(list)
    for r in results:
        grouped[r["date"]].append(r)

    lines = ["# 이번 주 세미나/행사\n"]
    for date_str in sorted(grouped.keys()):
        weekday = datetime.strptime(date_str, "%Y-%m-%d").weekday()
        lines.append(f"## {date_str} ({day_names[weekday]})\n")
        for r in grouped[date_str]:
            lines.append(f"### {r.get('title', 'N/A')}")
            lines.append(f"- **시간**: {r.get('time', 'N/A')}")
            lines.append(f"- **기간**: {r.get('period', 'N/A')}")
            lines.append(f"- **장소**: {r.get('location', 'N/A')}")
            if r.get("body"):
                lines.append(f"- **내용**:\n{r['body'][:200]}...")
            lines.append("")

    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
