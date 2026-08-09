"""
core/regex_utils.py
Map-It — 날짜/건물코드/행사 여부 판별용 정규식 유틸리티

원본: mapit-test/fetch_notices.py 에서 분리.
crawler.py(공개 API 필터링)와 extractor_regex.py(엔티티 추출) 둘 다 이 모듈을 공유한다.
"""

import re
from datetime import date, datetime, timedelta

# ──────────────────────────────────────────────────────────────
# 이번 주 날짜 범위
# ──────────────────────────────────────────────────────────────

def get_this_week() -> tuple[date, date]:
    """실행일 기준 이번 주 월요일~일요일 반환"""
    today = date.today()
    monday = today - timedelta(days=today.weekday())
    sunday = monday + timedelta(days=6)
    return monday, sunday


# ──────────────────────────────────────────────────────────────
# 날짜 추출
# ──────────────────────────────────────────────────────────────

def extract_event_dates(text: str) -> list[date]:
    """
    본문/제목에서 날짜를 추출한다.
    처리 순서:
      1) 연도 포함 전체 날짜 (2026년 5월 27일 / 2026-05-27 / 2026.05.27)
      2) 월.일만 있는 날짜 (5월 27일 / 5/27 / 5.27)
    중복 및 불가능한 날짜는 무시.

    TODO (Day 3): "5.11-15" 같은 범위 표기를 date_start/date_end로 바로
    분리하는 패턴 추가 (지금은 개별 날짜 나열만 지원).
    """
    this_year = date.today().year
    found: set[date] = set()

    # ── 패턴 1: 연도 포함 ─────────────────────────────────────
    full_re = re.compile(
        r'(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?'
    )
    for m in full_re.finditer(text):
        try:
            found.add(date(int(m.group(1)), int(m.group(2)), int(m.group(3))))
        except ValueError:
            pass

    # 연도 포함 부분을 제거한 뒤 나머지 패턴 적용 (중복 방지)
    text_rest = full_re.sub("__DATE__", text)

    # ── 패턴 2: 5월 27일 / 5월27일 ────────────────────────────
    for m in re.finditer(r'(\d{1,2})월\s*(\d{1,2})일', text_rest):
        try:
            found.add(date(this_year, int(m.group(1)), int(m.group(2))))
        except ValueError:
            pass

    # ── 패턴 3: 5/27 또는 05/27 ────────────────────────────────
    for m in re.finditer(r'\b(\d{1,2})/(\d{1,2})\b', text_rest):
        try:
            found.add(date(this_year, int(m.group(1)), int(m.group(2))))
        except ValueError:
            pass

    # ── 패턴 4: 5.27 (점 구분, 연도 없음) ─────────────────────
    for m in re.finditer(r'\b(\d{1,2})\.(\d{1,2})\b', text_rest):
        try:
            found.add(date(this_year, int(m.group(1)), int(m.group(2))))
        except ValueError:
            pass

    return sorted(found)


def is_event_this_week(item: dict, week_start: date, week_end: date) -> bool:
    """
    공지에서 추출한 날짜 중 하나라도 이번 주(week_start~week_end)에 있으면 True.
    날짜를 전혀 파싱 못한 경우 → reg_date가 이번 주 이내면 포함
    (최근 등록된 공지는 곧 있을 행사일 가능성이 높음).
    """
    subject = item.get("subject", "")
    plain = item.get("contents_plain", "")
    dates = extract_event_dates(subject + " " + plain)

    if dates:
        return any(week_start <= d <= week_end for d in dates)

    reg_str = item.get("reg_date", "")
    try:
        reg = datetime.strptime(reg_str, "%Y-%m-%d").date()
        return week_start <= reg <= week_end
    except ValueError:
        return False


# ──────────────────────────────────────────────────────────────
# 장소·행사 필터
# ──────────────────────────────────────────────────────────────

# 주의: \b(단어 경계)는 파이썬에서 유니코드 인식이라 한글도 "단어 문자"로 취급함.
# 그래서 "E3-2에서"처럼 건물코드 뒤에 공백 없이 한글이 바로 붙으면 \b가 경계로
# 안 잡혀서 "-2"가 잘려나가는 버그가 있었음 (예: "E3-2" → "E3"만 매칭).
# ASCII 영숫자([A-Za-z0-9])만 기준으로 하는 lookaround로 교체해서 해결.
_BUILDING_RE = re.compile(
    r"(?<![A-Za-z0-9])([ENSW]\d{1,2}(?:-\d+)?)(?![A-Za-z0-9])"
    r"|KI\s*빌딩"
    r"|창의학습관|학술문화관|대강당|카이스트홀"
    r"|산업경영학동|인문사회과학동|스포츠컴플렉스",
    re.IGNORECASE,
)
_LOCATION_RE = re.compile(
    r"장소\s*[:：]|위치\s*[:：]"
    r"|강당|강의실|세미나실|회의실|로비|홀\b|층\b"
    r"|온라인|zoom|웨비나",
    re.IGNORECASE,
)
_EVENT_RE = re.compile(
    r"세미나|특강|강연|강의|발표|포럼|워크숍|심포지엄"
    r"|설명회|간담회|행사|이벤트|기념식|시상식|졸업식|입학식"
    r"|모집|선발|참가|신청|참여|지원"
    r"|컨퍼런스|conference|seminar|workshop|lecture|talk\b",
    re.IGNORECASE,
)
_ADMIN_RE = re.compile(
    r"제출|서류|신청서|증명서|학적|등록금|장학|환급|공문|지침|규정"
)

# ★장소변경★ 류 플래그 (mapit-v2_3.html 시나리오에서 검증됨)
_LOCATION_CHANGED_RE = re.compile(
    r"★?\s*장소\s*변경\s*★?|변경\s*안내.*장소|장소.*변경\s*안내",
)


def is_map_worthy(combined: str) -> bool:
    has_building = bool(_BUILDING_RE.search(combined))
    has_location = bool(_LOCATION_RE.search(combined))
    has_event = bool(_EVENT_RE.search(combined))
    admin_only = bool(_ADMIN_RE.search(combined)) and not has_event and not has_building
    if admin_only:
        return False
    return has_building or (has_location and has_event)


def extract_building_code(text: str) -> str | None:
    m = _BUILDING_RE.search(text)
    return m.group(0).strip() if m else None


def has_location_changed_flag(text: str) -> bool:
    return bool(_LOCATION_CHANGED_RE.search(text))


# ──────────────────────────────────────────────────────────────
# HTML 처리
# ──────────────────────────────────────────────────────────────

def strip_html(html: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html or "")
    text = re.sub(r"&[a-zA-Z#0-9]+;", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()
