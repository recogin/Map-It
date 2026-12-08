"""
core/regex_utils.py
Map-It — 날짜/건물코드/행사 여부 판별용 정규식 유틸리티

원본: mapit-test/fetch_notices.py 에서 분리.
crawler.py(공개 API 필터링)와 extractor_regex.py(엔티티 추출) 둘 다 이 모듈을 공유한다.
"""

import re
from datetime import date, datetime, timedelta

from .geocoder import _load_buildings_db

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

# 영문 공지("◎ Date: August 24~28, 2026" 같은 KAIST 국제 컨퍼런스 공지 형식,
# 2026-08-22 Day 9 피드백으로 발견 — 이전엔 영문 월 이름을 아예 인식 못 해서
# 날짜 추출 자체가 실패했음) 대비 월 이름 → 숫자 매핑. 약어(Aug)와 전체
# 이름(August) 둘 다 지원.
_EN_MONTHS = {
    "january": 1, "jan": 1,
    "february": 2, "feb": 2,
    "march": 3, "mar": 3,
    "april": 4, "apr": 4,
    "may": 5,
    "june": 6, "jun": 6,
    "july": 7, "jul": 7,
    "august": 8, "aug": 8,
    "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10,
    "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}
_EN_MONTH_ALTERNATION = "|".join(sorted(_EN_MONTHS, key=len, reverse=True))

# "August 24~28, 2026" / "Aug. 24-28, 2026" (범위, 연도 포함)
_EN_DATE_RANGE_RE = re.compile(
    rf"\b({_EN_MONTH_ALTERNATION})\.?\s+(\d{{1,2}})\s*[~\-–]\s*(\d{{1,2}}),?\s+(\d{{4}})\b",
    re.IGNORECASE,
)

# "August 24, 2026" (단일 날짜, 연도 포함)
_EN_DATE_SINGLE_RE = re.compile(
    rf"\b({_EN_MONTH_ALTERNATION})\.?\s+(\d{{1,2}}),?\s+(\d{{4}})\b",
    re.IGNORECASE,
)


def extract_event_dates(text: str) -> list[date]:
    """
    본문/제목에서 날짜를 추출한다.

    1단계: 연도가 명시된 날짜/범위부터 찾는다
      - "2026년 5월 27일" / "2026-05-27" / "2026.05.27" 같은 단일 날짜
      - "2025.5.26(월)~5.27(화)" 같은 범위 (뒤쪽 날짜가 연도를 이어받음 —
        이걸 안 하면 뒤쪽 날짜에 오늘 연도가 잘못 붙는 버그가 있었음.
        실제 공지 데이터로 재현/확인함)
      연도가 명시된 날짜를 하나라도 찾으면 그걸로 확정하고 2단계는 건너뜀.
      (실제 공지에서 제목엔 "5.26-27"처럼 연도 없이 짧게, 본문엔
      "2025.5.26(월)~5.27(화)"처럼 연도 포함해서 같은 행사를 두 번 언급하는
      경우가 있었음 — 둘 다 그대로 인정하면 같은 행사인데 날짜가 2025년/2026년
      두 해에 걸쳐 뒤섞여 나오는 문제가 생김. 연도가 있는 언급이 항상 더
      정확하다고 보고 그쪽을 우선한다.)

    2단계: 연도 정보가 전혀 없을 때만 연도 없는 날짜/범위를 오늘 연도 기준으로 채움
      - "5.26-27", "5/11~15" 같은 day-only 범위
      - "5월 27일" / "5/27" / "5.27" 같은 낱개 날짜

    중복 및 불가능한 날짜는 무시.
    """
    this_year = date.today().year
    found: set[date] = set()

    # ── 0단계-z: "Upcoming Events" 같은 "다음 행사 예고" 트레일러는 통째로
    # 잘라낸다(2026-10-25, 사용자 제보 — KAIST 공연관 리사이틀 공지 #515로
    # 재현. 본문 맨 아래 "Upcoming Events"란에 전혀 다른 공연 두 건의 날짜
    # (11/12, 11/17)가 적혀 있는데, 이게 이번 공연의 날짜(10/29)와 같이
    # 주워져서 10/29~11/17 가짜 범위가 됨). 날짜 추출에만 영향 — 장소/시간
    # 추출은 별도 함수라 여기서 자른다고 해서 지장 없음.
    text = re.split(r"\bUpcoming Events\b", text, maxsplit=1, flags=re.IGNORECASE)[0]

    # ── 0단계-y: "(~11/8)"처럼 열린 괄호가 "~" 바로 앞에 붙은 표기는 거의 항상
    # "그 날짜까지"라는 마감 표시 관례라서 지운다(2026-10-25, 사용자 제보 —
    # NAVER D2SF 창업 토크 공지 #519로 재현. 진짜 행사는 "11월 2일" 하루인데,
    # 같은 메일에 섞인 "다른 공모전" 소개 문단의 "(~11/8)"이 날짜로 주워져서
    # 11/2~11/8 가짜 범위가 됨). 진짜 날짜 범위는 "11/2~11/8"처럼 여는 괄호가
    # "~" 바로 앞에 안 붙으므로 이 패턴과 안 헷갈림.
    text = re.sub(r"\(\s*~\s*\d{1,2}[./]\d{1,2}\s*\)", "", text)

    # ── 0단계: "작성일"/"등록일"/"게시일" 뒤에 붙은 날짜는 행사 날짜가 아니라
    # 게시글 메타데이터라서 먼저 지워서 아래 단계들이 못 줍게 한다. "기간:"
    # 라벨이 없는 텍스트(예: 게시판 원문을 그대로 붙여넣은 경우)는 전체 텍스트를
    # 훑기 때문에, 실제로 "작성일: 2026.08.03"이 진짜 행사 날짜(2026.08.11)와
    # 같이 있으면 둘 다 후보로 주워서 date_start가 작성일로 잘못 잡히는 문제가
    # 있었음 (2026-08-20 Day 8 피드백, 실제 KAIST 세미나 공지로 재현).
    text = re.sub(
        r'(?:작성일|등록일|게시일)\*{0,2}\s*[:：]?\s*'
        r'\d{4}\s*[년.\-/]\s*\d{1,2}\s*[월.\-/]\s*\d{1,2}\s*일?'
        r'(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?',
        '',
        text,
    )

    # ── 0단계-b: 신청/접수 마감일도 행사 날짜가 아니라 지워야 함(2026-10-17,
    # 사용자 제보 — "유현준 교수 특강" 공지로 재현). "강의일시: 11월 13일"
    # (진짜 행사일)과 "신청기한: 10월 16일까지"(접수 마감일)가 같은 글에 둘 다
    # 있으면, 작성일과 달리 연도가 없는 경우가 많아서(위 0단계-a는 연도 필수라
    # 안 걸림) 둘 다 날짜 후보로 주워져 date_start~date_end 범위로 잘못
    # 합쳐짐 — 10/16(접수마감)이 날짜로 지워져야 11/13(진짜 행사일)만 남는다.
    text = re.sub(
        r'(?:신청\s*기한|접수\s*기한|등록\s*기한|신청\s*마감|접수\s*마감|마감\s*일?)\*{0,2}\s*[:：]?\s*'
        r'(?:\d{4}\s*[년.\-/]\s*)?\d{1,2}\s*[월.\-/]\s*\d{1,2}\s*일?'
        r'(?:\s*\([월화수목금토일]\))?'
        r'(?:\s*까지)?',
        '',
        text,
    )

    # 영문 공지도 같은 문제 — "*Registration Deadline: Friday, October 16" 같은
    # 표기(위 한글판과 같은 메일의 영문 본문, 2026-10-17 유현준 교수 특강 공지
    # 영문판으로 재현 — 한글 쪽만 지우고 끝났으면 영문 쪽에서 그대로 새어나갔음).
    text = re.sub(
        rf'(?:Registration\s+Deadline|Application\s+Deadline|Deadline)\s*[:：]?\s*'
        rf'(?:[A-Za-z]+,?\s+)?({_EN_MONTH_ALTERNATION})\.?\s+\d{{1,2}}(?:,?\s*\d{{4}})?',
        '',
        text,
        flags=re.IGNORECASE,
    )

    # "Deadline"이라는 단어 자체가 없이 "complete their registration by Friday,
    # October 23, 2026"처럼 평서문 속에 자연스럽게 녹아 있는 마감일 표기도
    # 있다(2026-10-25, 사용자 제보 — KAIST 심포지엄 공지 #405로 재현. 위
    # "Deadline" 라벨 strip 두 개를 다 통과하고도 이 문장만 유일하게 안 걸려서
    # 10/23이 진짜 행사일(10/30)과 같이 날짜 후보로 섞여 10/23~10/30 가짜
    # 범위가 됨). "register"류 단어 뒤 40자 이내에 "by <날짜>"가 오면 등록
    # 마감 표기로 보고 지운다.
    text = re.sub(
        rf'\bregist(?:er|ered|ering|ration)\b[^.\n]{{0,40}}?\bby\s+'
        rf'(?:[A-Za-z]+,?\s+)?({_EN_MONTH_ALTERNATION})\.?\s+\d{{1,2}}(?:,?\s*\d{{4}})?',
        '',
        text,
        flags=re.IGNORECASE,
    )

    # 영문 공지에서 "Deadline" 뒤에 날짜가 월 이름이 아니라 "2026. 10. 25 (Sun)"처럼
    # 숫자로 적히는 경우도 있다(2026-10-25, 사용자 제보 — KAIST 줄기세포연구센터
    # 심포지엄 공지 #377로 재현. "Registration deadline: 2026. 10. 25 (Sun)"·
    # "Abstract submission deadline: 2026. 10. 22 (Thu)" 둘 다 월 이름이 아니라
    # 안 지워져서, 진짜 행사일(10/29~30)과 같이 날짜 후보로 섞여 10/22~10/29
    # 가짜 범위가 됨 — 한글판 "등록 마감"/"초록 제출 마감"은 이미 위에서 지워짐,
    # 영문판만 이 패턴이 필요).
    text = re.sub(
        r'\bDeadline\s*[:：]?\s*'
        r'\d{4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}'
        r'(?:\s*\([A-Za-z]{3,9}\.?\))?',
        '',
        text,
        flags=re.IGNORECASE,
    )

    # 한글은 SOV 어순이라 "신청기한:" 같은 라벨 없이도 "날짜까지 [동작]해주세요"처럼
    # 날짜가 동사보다 먼저 나오는 자연스러운 문장으로 마감일을 표현함(2026-11-01,
    # 사용자 제보 — "KAI-MUN 모의유엔" 공지로 재현: "2026년 11월 3일(화)까지 아래
    # 링크를 통해 사전등록해 주시기 바랍니다"가 라벨이 없어서 기존 패턴들을 다
    # 통과하고, 진짜 행사일(11/4 하루)과 같이 날짜 후보로 섞여 11/3~11/4 가짜
    # 범위(is_multiday=true)가 됨. "날짜(요일)까지" 뒤 30자 이내에 신청/접수/등록
    # 동작이 나오면 마감 표기로 보고 지운다 — 영문 "by <날짜>"(이미 위에서 처리)의
    # 한글 어순 버전.
    text = re.sub(
        r'\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일(?:\s*\([월화수목금토일]\))?\s*까지'
        r'[^.\n]{0,30}?(?:신청|접수|등록)',
        '',
        text,
    )

    # ── 1단계-a: 연도 포함 범위 — "2025.5.26(월)~5.27(화)" 처럼 뒤쪽 날짜에
    # 연도가 없으면 앞쪽 연도를 그대로 이어받는다.
    # 요일 괄호는 한글("월화수목금토일")뿐 아니라 영문 요일 약어("Thu"/"Fri")도
    # 허용(2026-10-25, 사용자 제보 — KAIST 줄기세포연구센터 심포지엄 공지 #377로
    # 재현. "2026. 10. 29 (Thu) - 10. 30 (Fri)"가 영문 요일이라 이 패턴이 안
    # 걸려서 범위 자체를 못 찾고 10/29만 단일 날짜로 잡힘 — 10/30이 아예
    # 누락됨). 날짜 뒤 "일." 처럼 마침표가 붙는 격식 표기(한글 공문서 관례)도
    # 허용 — #505 "2026. 11. 21.(토) ~ 11. 22.(일)"처럼 숫자 뒤 마침표 때문에
    # 범위 패턴이 안 걸려서 뒤쪽 날짜(11/22)가 통째로 누락되던 문제.
    _WEEKDAY_PAREN = r'(?:\s*\((?:[월화수목금토일]|(?i:Mon|Tue|Wed|Thu|Fri|Sat|Sun))\.?\))?'
    range_full_re = re.compile(
        r'(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?\.?'
        + _WEEKDAY_PAREN +
        r'\s*[~\-–]\s*'
        r'(?:(\d{4})\s*[년.\-/]\s*)?(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?\.?'
        + _WEEKDAY_PAREN
    )

    def _consume_range_full(m: re.Match) -> str:
        y1, mo1, d1 = int(m.group(1)), int(m.group(2)), int(m.group(3))
        y2 = int(m.group(4)) if m.group(4) else y1  # 뒤쪽에 연도 없으면 앞쪽 연도 이어받음
        mo2, d2 = int(m.group(5)), int(m.group(6))
        for y, mo, d in [(y1, mo1, d1), (y2, mo2, d2)]:
            try:
                found.add(date(y, mo, d))
            except ValueError:
                pass
        return "__DATE_RANGE__"

    remaining = range_full_re.sub(_consume_range_full, text)

    # ── 1단계-a2: 날짜 사이에 "종일"/"오전"/"오후" 같은 짧은 수식어가 끼어
    # 구분자 바로 앞에 붙는 범위 — "2026년 11월 24일(화) 종일–25일(수) 오전"
    # (2026-11-26 재현, AI철학연구센터 심포지엄 공지 — range_full_re는 구분자
    # 앞에 공백만 허용해서 "종일" 때문에 아예 안 걸렸고, 뒤쪽 날짜도 월 없이
    # "25일"만 있어서 range_full_re의 필수 월 그룹과도 안 맞았음. 뒤쪽 날짜는
    # 앞쪽 월을 이어받는다.)
    month_carry_range_re = re.compile(
        r'(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일'
        + _WEEKDAY_PAREN +
        r'\s*[가-힣]{0,4}\s*[~\-–]\s*(\d{1,2})\s*일'
        + _WEEKDAY_PAREN
    )

    def _consume_month_carry_range(m: re.Match) -> str:
        y, mo, d1, d2 = int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4))
        for d in (d1, d2):
            try:
                found.add(date(y, mo, d))
            except ValueError:
                pass
        return "__DATE_RANGE__"

    remaining = month_carry_range_re.sub(_consume_month_carry_range, remaining)

    # ── 1단계-b: 연도 포함 단일 날짜 (범위가 아닌 것들) ───────────
    full_re = re.compile(
        r'(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?'
    )
    for m in full_re.finditer(remaining):
        try:
            found.add(date(int(m.group(1)), int(m.group(2)), int(m.group(3))))
        except ValueError:
            pass

    # ── 1단계-c: 영문 월 이름 범위 — "August 24~28, 2026" (연도 포함) ──
    def _consume_en_range(m: re.Match) -> str:
        mo = _EN_MONTHS[m.group(1).lower()]
        d1, d2, y = int(m.group(2)), int(m.group(3)), int(m.group(4))
        for d in (d1, d2):
            try:
                found.add(date(y, mo, d))
            except ValueError:
                pass
        return "__DATE_RANGE__"

    remaining = _EN_DATE_RANGE_RE.sub(_consume_en_range, remaining)

    # ── 1단계-d: 영문 월 이름 단일 날짜 — "August 24, 2026" (연도 포함) ──
    for m in _EN_DATE_SINGLE_RE.finditer(remaining):
        mo = _EN_MONTHS[m.group(1).lower()]
        try:
            found.add(date(int(m.group(3)), mo, int(m.group(2))))
        except ValueError:
            pass

    if found:
        # 연도가 명시된 날짜를 찾았으면 그걸로 확정. 연도 없는 "5.26-27" 같은
        # 짧은 언급은 보통 같은 행사를 제목 등에서 축약 언급한 것뿐이라 무시.
        return sorted(found)

    text_rest = full_re.sub("__DATE__", remaining)

    # ── 2단계-a: 연도·월 생략된 day-only 범위 — "5.26-27", "5/11~15"
    # (같은 달 안에서 날짜만 바뀌는 경우. 연도는 오늘 기준으로 채움.
    # 구분자를 점/슬래시로만 한정해서 "2026-05-27"처럼 하이픈으로 연-월-일을
    # 쓰는 단일 날짜와 안 헷갈리게 함 — 그런 건 위 1단계에서 이미 처리됨)
    range_day_only_re = re.compile(
        r'(?<!\d)(\d{1,2})\s*[./]\s*(\d{1,2})\s*[~\-–]\s*(\d{1,2})(?!\s*[.:/\d])'
    )

    def _consume_range_day_only(m: re.Match) -> str:
        mo, d1, d2 = int(m.group(1)), int(m.group(2)), int(m.group(3))
        for d in (d1, d2):
            try:
                found.add(date(this_year, mo, d))
            except ValueError:
                pass
        return "__DATE_RANGE__"

    text_rest = range_day_only_re.sub(_consume_range_day_only, text_rest)

    # ── 2단계-a2: 영문 월 이름, 연도 없는 범위 — "November 2-5 (Mon.-Thu.)"
    # (2026-10-16 KAIST 자연과학대학 "토크 콘서트" 공지로 재현 — 근시일 행사라
    # 연도를 안 적는 영문 공지가 실제로 있음. 숫자 day-only 범위와 같은 이유로
    # 오늘 연도로 채움. 여기 도달했다는 건 found가 비어 있다는 뜻이라, 연도
    # 포함 언급과 혼동될 일이 없음.)
    en_range_no_year_re = re.compile(
        rf"\b({_EN_MONTH_ALTERNATION})\.?\s+(\d{{1,2}})\s*[~\-–]\s*(\d{{1,2}})\b",
        re.IGNORECASE,
    )

    def _consume_en_range_no_year(m: re.Match) -> str:
        mo = _EN_MONTHS[m.group(1).lower()]
        for d in (int(m.group(2)), int(m.group(3))):
            try:
                found.add(date(this_year, mo, d))
            except ValueError:
                pass
        return "__DATE_RANGE__"

    text_rest = en_range_no_year_re.sub(_consume_en_range_no_year, text_rest)

    # ── 2단계-a3: 영문 월 이름, 연도 없는 단일 날짜 — "November 6 (Fri.)" ──
    for m in re.finditer(rf"\b({_EN_MONTH_ALTERNATION})\.?\s+(\d{{1,2}})\b", text_rest, re.IGNORECASE):
        mo = _EN_MONTHS[m.group(1).lower()]
        try:
            found.add(date(this_year, mo, int(m.group(2))))
        except ValueError:
            pass

    # ── 2단계-b: 5월 27일 / 5월27일 / 5 월 11일(숫자-월 사이 공백, 실제 공지에서
    # 확인됨 — "8 월 11일" 표기가 안 걸려서 텍스트 등록 자체가 거부되던 버그,
    # 2026-08-20 Day 8 피드백) ────────────────────────────
    for m in re.finditer(r'(\d{1,2})\s*월\s*(\d{1,2})일', text_rest):
        try:
            found.add(date(this_year, int(m.group(1)), int(m.group(2))))
        except ValueError:
            pass

    # ── 2단계-c: 5/27 또는 05/27 ────────────────────────────────
    for m in re.finditer(r'\b(\d{1,2})/(\d{1,2})\b', text_rest):
        try:
            found.add(date(this_year, int(m.group(1)), int(m.group(2))))
        except ValueError:
            pass

    # ── 2단계-d: 5.27 (점 구분, 연도 없음) — 점 뒤에 공백 허용
    # ("11. 3.(화)"처럼 격식체 한글 공문서 표기에 흔함, 2026-10-17 한밭대
    # 샘플 공지 "참여일자 : 11. 3.(화)"로 재현 — 공백 때문에 아예 매칭 안
    # 돼서 날짜 자체를 못 찾아 메일이 통째로 버려졌었음)
    for m in re.finditer(r'\b(\d{1,2})\.\s*(\d{1,2})\b', text_rest):
        try:
            found.add(date(this_year, int(m.group(1)), int(m.group(2))))
        except ValueError:
            pass

    return sorted(found)


# ──────────────────────────────────────────────────────────────
# 시간 추출
# ──────────────────────────────────────────────────────────────

# "**기간**: 2026.08.11 10:00:00 ~ 2026.08.11 12:00:00" 같은 구조화 필드.
# (포털 세미나 크롤러가 만드는 markdown이라 라벨 앞뒤에 "**"가 붙는 경우가
# 있어서 \*{0,2}로 허용. □ 같은 불릿이 붙는 경우도 있어서 [□\s]*로 허용.)
_TIME_RANGE_LABELED_RE = re.compile(
    r'[□\s]*기간\*{0,2}\s*[:：]\s*\d{4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\s+'
    r'(\d{1,2}):(\d{2})(?::\d{2})?'
    r'\s*[~\-–]\s*'
    r'(?:\d{4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\s+)?'
    r'(\d{1,2}):(\d{2})(?::\d{2})?'
)

# 라벨 없는 "16:00~18:00" / "16:00-18:00" / "15:00–17:00"(en-dash) 범위.
# en-dash(–)는 날짜 쪽 영문 월 패턴엔 이미 있었는데 시간 쪽엔 없어서 "15:00–17:00"
# 처럼 영문 공지에 흔한 en-dash 범위가 아예 안 걸리던 문제(2026-10-25, 사용자
# 제보 — KAIST 실패세미나 공지 #512, G-CODEs Talks 공지 #521로 재현).
_TIME_RANGE_BARE_RE = re.compile(
    r'(\d{1,2}):(\d{2})(?::\d{2})?\s*[~\-–]\s*(\d{1,2}):(\d{2})(?::\d{2})?'
)

# "오전 10시~12시" / "오후 2시~오후 4시" 같은 한글 시각 범위.
# 날짜 범위와 마찬가지로 뒤쪽에 오전/오후가 생략되면 앞쪽 것을 이어받는다.
# "~"/"-" 대신 "부터...까지"로 잇는 경우도 지원(2026-10-25, 사용자 제보 — KAIST
# 심포지엄 공지 #405 "오전 10시 30분부터 오후 2시 30분까지"로 재현. 구분자가
# 없어서 범위 패턴이 안 걸리고 단일 패턴이 앞쪽 시작 시각만 주워서 종료 시각이
# 통째로 사라짐).
_TIME_KOREAN_RANGE_RE = re.compile(
    r'(오전|오후)\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?'
    r'\s*(?:[~\-–]|부터)\s*'
    r'(?:(오전|오후)\s*)?(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?'
    r'(?:\s*까지)?'
)

# "오후 4:00-5:00" 같은 한글 오전/오후 + 콜론 시각 범위("시" 단어 없음).
# _TIME_KOREAN_RANGE_RE는 "시" 단어가 필수라 이 표기를 못 잡았고, 그러면 아래
# _TIME_ENGLISH_RANGE_RE/_TIME_RANGE_BARE_RE가 "오후"를 못 읽는 채로 "4:00-5:00"을
# 먼저 매치해버려(이 둘은 re.search라 왼쪽에서 처음 걸리는 자리를 그대로 씀,
# 뒤에 같은 글에 영문 "4:00-5:00 PM" 중복 표기가 있어도 안 쓰임) 04:00-05:00으로
# 저장되는 버그(2026-12-02, map-it-backend 발견 — production id=797 "Rochelle
# Buffenstein 교수 초청 강연" 공지 "일시: 12월 9일(수), 오후 4:00-5:00"으로 재현).
# 뒤쪽 오전/오후 생략 시 앞쪽 것을 이어받는 관례는 _TIME_KOREAN_RANGE_RE와 동일.
_TIME_KOREAN_COLON_RANGE_RE = re.compile(
    r'(오전|오후)\s*(\d{1,2}):(\d{2})\s*(?:[~\-–]|부터)\s*'
    r'(?:(오전|오후)\s*)?(\d{1,2}):(\d{2})(?:\s*까지)?'
)

# "오후 4:00" 같은 단일 한글 오전/오후 + 콜론 시각 ("시" 단어 없음, 종료 시각 없음).
_TIME_KOREAN_COLON_SINGLE_RE = re.compile(r'(오전|오후)\s*(\d{1,2}):(\d{2})')

# "16~18시" / "16시~18시" 같은 오전/오후 표시 없는 bare 24시간제 "시" 범위.
# 끝쪽은 "시"가 필수라서 "11~13일" 같은 날짜 범위와 안 헷갈림(2026-10-25,
# 사용자 제보 — 경영공학부 URP 설명회 공지 #408 "16~18시"로 재현. 기존
# _TIME_KOREAN_RANGE_RE는 오전/오후가 필수라 이 표기를 못 잡았음).
_TIME_BARE_HOUR_RANGE_RE = re.compile(
    r'(\d{1,2})\s*시?(?:\s*(\d{1,2})\s*분)?\s*[~\-–]\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?'
)

# "**시간**: 10:00" 같은 단일 라벨 (종료 시각 없음).
_TIME_SINGLE_LABELED_RE = re.compile(
    r'[□\s]*시간\*{0,2}\s*[:：]\s*(\d{1,2}):(\d{2})(?::\d{2})?'
)

# "오전10시", "오후 2시 30분" 같은 단일 한글 시각.
_TIME_KOREAN_SINGLE_RE = re.compile(
    r'(오전|오후)\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?'
)

# "4:00~8:00 PM" / "10:00 AM~2:00 PM" 같은 영문 AM/PM 시각 범위. AM/PM은 한쪽에만
# 붙어도(끝에만 붙는 게 흔함) 없는 쪽이 있는 쪽 값을 이어받는다 — 한글 범위
# 패턴과 같은 관례. 2026-09-30, Dooray 메일 "4:00~8:00 PM"이 AM/PM 인식 없이
# 라벨 없는 24시간제 범위(_TIME_RANGE_BARE_RE)로 잘못 매치돼 16~20시가
# 4~8시로 저장되던 버그를 고치며 추가.
_TIME_ENGLISH_RANGE_RE = re.compile(
    r'(\d{1,2}):(\d{2})\s*(am|pm)?\s*[~\-–]\s*(\d{1,2}):(\d{2})\s*(am|pm)?',
    re.IGNORECASE,
)

# "4:00 PM" 같은 단일 영문 AM/PM 시각. AM/PM이 없으면 이 패턴 자체가 매치
# 안 되므로(그런 경우는 라벨 없는 순수 24시간제로 간주) 오탐 위험이 적다.
_TIME_ENGLISH_SINGLE_RE = re.compile(
    r'(\d{1,2}):(\d{2})\s*(am|pm)', re.IGNORECASE
)

# 라벨도 범위도 AM/PM도 없는 bare "16:00" 단일 시각 — 최후 수단이라 맨 끝
# 우선순위로만 씀(2026-10-25, #402). \b 대신 숫자 전후 lookaround를 쓰는 이유:
# Python re는 한글 음절도 \w로 취급해서 "16:00장소"처럼 공백 없이 한글이
# 바로 붙으면 숫자-한글 사이에 \b가 안 생겨 "00\b" 매치가 실패함 — 직접
# 확인해서 재현.
_TIME_BARE_SINGLE_RE = re.compile(r'(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)')

# "12시부터 시작!"처럼 오전/오후도 콜론도 없이 "N시부터"로만 끝나는 단일 시각
# (2026-11-09, 사용자 제보 — 창업원 보물찾기 이벤트 #729). "부터"를 요구해서
# "3시간 소요"처럼 무관한 "시" 언급과 구분 — "시간"은 "시"+"부터"가 아니라
# "시"+"간"이라 애초에 안 걸림.
_TIME_BARE_HOUR_SINGLE_RE = re.compile(r'(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?\s*부터')


def _korean_to_24h(ampm: str, hour: int, minute: int) -> tuple[int, int]:
    """'오전/오후 N시' → 24시간제 (시, 분). 오전 12시=0시, 오후 12시=12시 관례 적용."""
    hour = hour % 12
    if ampm == "오후":
        hour += 12
    return hour, minute


def _english_to_24h(meridiem: str | None, hour: int, minute: int) -> tuple[int, int]:
    """'AM/PM N:MM' → 24시간제 (시, 분). 12 AM=0시, 12 PM=12시 관례 적용."""
    hour = hour % 12
    if meridiem and meridiem.lower() == "pm":
        hour += 12
    return hour, minute


def _hhmm(hour: int, minute: int) -> str | None:
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        return None
    return f"{hour:02d}:{minute:02d}"


def extract_event_time(text: str) -> tuple[str | None, str | None]:
    """
    본문에서 (time_start, time_end)를 추출한다. 우선순위:
      1) "기간: YYYY.MM.DD HH:MM:SS ~ YYYY.MM.DD HH:MM:SS" 구조화 필드 (가장 신뢰도 높음)
      2) "오전 10시~12시" 같은 한글 시각 범위
      3) "오후 4:00-5:00" 같은 한글 오전/오후 + 콜론 시각 범위("시" 단어 없음,
         2026-12-02, id=797로 재현 — 이게 없으면 "오후"를 못 읽는 bare 범위가
         먼저 걸려 04:00으로 잘못 저장됨)
      4) "4:00~8:00 PM" 같은 영문 AM/PM 시각 범위 (AM/PM이 한쪽에도 없으면 이 단계는
         건너뛰고 5번으로 — 순수 24시간제 표기와 구분하기 위함)
      5) 라벨 없는 "HH:MM~HH:MM" 범위 (24시간제로 간주)
      6) "16~18시" 같은 오전/오후 없는 bare "시" 범위
      7) "시간: HH:MM" 단일 라벨 (종료 시각 없음 → time_end는 None)
      8) "오전 10시" 같은 단일 한글 시각 (종료 시각 없음)
      9) "오후 4:00" 같은 단일 한글 오전/오후 + 콜론 시각 (종료 시각 없음)
      10) "4:00 PM" 같은 단일 영문 AM/PM 시각 (종료 시각 없음)
      11) 라벨 없는 bare "HH:MM" 단일 시각 (종료 시각 없음, 최후 수단 — 2026-10-25,
         사용자 제보 — KAIST 포용성위원회 영화 상영 공지 #402 "16:00"으로 재현.
         앞 단계 전부 라벨이나 범위/오전오후/AM·PM을 요구해서, "16:00"처럼
         아무 표시 없이 날짜 뒤에 바로 붙는 단일 시각은 끝까지 못 찾고 버려졌음)
      12) "12시부터 시작!"처럼 콜론·오전오후 없이 "N시부터"로만 끝나는 단일 시각
         (2026-11-09, 사용자 제보 — 창업원 보물찾기 이벤트 #729)
    아무것도 못 찾으면 (None, None).
    """
    m = _TIME_RANGE_LABELED_RE.search(text)
    if m:
        return _hhmm(int(m.group(1)), int(m.group(2))), _hhmm(int(m.group(3)), int(m.group(4)))

    m = _TIME_KOREAN_RANGE_RE.search(text)
    if m:
        ampm1, h1, m1 = m.group(1), int(m.group(2)), int(m.group(3) or 0)
        ampm2 = m.group(4) or ampm1  # 뒤쪽에 오전/오후 생략되면 앞쪽 것 이어받음
        h2, m2 = int(m.group(5)), int(m.group(6) or 0)
        sh, sm = _korean_to_24h(ampm1, h1, m1)
        eh, em = _korean_to_24h(ampm2, h2, m2)
        return _hhmm(sh, sm), _hhmm(eh, em)

    m = _TIME_KOREAN_COLON_RANGE_RE.search(text)
    if m:
        ampm1, h1, m1 = m.group(1), int(m.group(2)), int(m.group(3))
        ampm2 = m.group(4) or ampm1
        h2, m2 = int(m.group(5)), int(m.group(6))
        sh, sm = _korean_to_24h(ampm1, h1, m1)
        eh, em = _korean_to_24h(ampm2, h2, m2)
        return _hhmm(sh, sm), _hhmm(eh, em)

    m = _TIME_ENGLISH_RANGE_RE.search(text)
    if m:
        h1, m1, mer1 = int(m.group(1)), int(m.group(2)), m.group(3)
        h2, m2, mer2 = int(m.group(4)), int(m.group(5)), m.group(6)
        if mer1 or mer2:  # 둘 다 없으면 순수 24시간제 표기이니 아래 bare 범위에 맡김
            mer1, mer2 = mer1 or mer2, mer2 or mer1  # 없는 쪽이 있는 쪽 값을 이어받음
            sh, sm = _english_to_24h(mer1, h1, m1)
            eh, em = _english_to_24h(mer2, h2, m2)
            return _hhmm(sh, sm), _hhmm(eh, em)

    m = _TIME_RANGE_BARE_RE.search(text)
    if m:
        return _hhmm(int(m.group(1)), int(m.group(2))), _hhmm(int(m.group(3)), int(m.group(4)))

    m = _TIME_BARE_HOUR_RANGE_RE.search(text)
    if m:
        sh, sm = int(m.group(1)), int(m.group(2) or 0)
        eh, em = int(m.group(3)), int(m.group(4) or 0)
        return _hhmm(sh, sm), _hhmm(eh, em)

    m = _TIME_SINGLE_LABELED_RE.search(text)
    if m:
        return _hhmm(int(m.group(1)), int(m.group(2))), None

    m = _TIME_KOREAN_SINGLE_RE.search(text)
    if m:
        h, mi = _korean_to_24h(m.group(1), int(m.group(2)), int(m.group(3) or 0))
        return _hhmm(h, mi), None

    m = _TIME_KOREAN_COLON_SINGLE_RE.search(text)
    if m:
        h, mi = _korean_to_24h(m.group(1), int(m.group(2)), int(m.group(3)))
        return _hhmm(h, mi), None

    m = _TIME_ENGLISH_SINGLE_RE.search(text)
    if m:
        h, mi = _english_to_24h(m.group(3), int(m.group(1)), int(m.group(2)))
        return _hhmm(h, mi), None

    m = _TIME_BARE_SINGLE_RE.search(text)
    if m:
        return _hhmm(int(m.group(1)), int(m.group(2))), None

    m = _TIME_BARE_HOUR_SINGLE_RE.search(text)
    if m:
        return _hhmm(int(m.group(1)), int(m.group(2) or 0)), None

    return None, None


# ──────────────────────────────────────────────────────────────
# 장소/호실 추출
# ──────────────────────────────────────────────────────────────

# "**장소**: E6-1 Rm 1504" / "□ 장소 : KI 빌딩(E4) 1층 로비 강연무대 / 2층 K-Lounge"
# 처럼 라벨로 명시된 장소 필드를 통째로 뽑는다. (같은 줄 끝까지, "□"로 시작하는
# 다음 필드가 나오면 거기서도 끊음 — 알림사항 게시판 글은 여러 "□ 라벨 : 값"이
# 개행 없이 한 줄에 죽 이어지는 경우가 있어서 "\n"만으로는 안 끊김.)
# 콜론 뒤 공백은 [ \t]*로만 건너뛴다 — \s*를 쓰면 개행까지 먹어버려서 "장소" 필드가
# 비어있을 때("- **장소**: \n- **내용**:") 다음 줄까지 값으로 잘못 캡처하는 버그가 있었음.
#
# "장소" 라벨만 보던 것에 영문 라벨(Venue/Location/Place)도 추가(2026-10-16,
# 영문 공지 전수 점검) — _LOCATION_RE(is_map_worthy용 존재 여부 판정)만 영문을
# 먼저 알아서 is_map_worthy는 통과하는데, 실제 값을 뽑는 이 정규식은 못 알아서
# location_raw가 None으로 남는 반쪽 수정이 될 뻔했음("KAI-X ... Distinguished
# Lecture Series"의 "◎ Venue: L104, KAIST Munji Campus"로 재현).
_LOCATION_FIELD_RE = re.compile(
    r'[□\s]*(?:(?<!상담)장소|venue|location|place)\*{0,2}\s*[:：][ \t]*([^\n□]+)',
    re.IGNORECASE,
)


# "장소:" 값이 과도하게 길면 실제 장소가 아니라 다음 필드(참가비·준비물 등)까지
# 통째로 삼킨 것으로 본다(2026-10-12, map-it-c8 보고 — id=332 "몰입캠프 겨울학기
# 모집": 개행·"□" 없이 이어진 HTML이라 "장소:" 뒤에 참가비·노트북 사양 문단이
# 그대로 캡처돼서, building_code/room이 둘 다 없어도 location_raw가 비어있지
# 않다는 이유로 85행 가드를 통과해 빈 마커가 생성됨). 실제 장소 값은
# parsed_weekly_events.json 골든 데이터 기준 최장 43자 — 80자를 넉넉한 상한으로 둠.
_LOCATION_RAW_MAX_LEN = 80


# 라벨들이 줄바꿈 없이 쭉 이어진 공지("장소: 학술문화관(E9) 2층 양승택
# 오디토리움영화 제목: 딸에 대하여..."처럼 "장소:" 값과 다음 라벨이 공백 하나
# 없이 바로 붙음)에서는 "\n이나 □에서 끊기" 규칙이 다음 라벨까지 통째로
# 삼켜버려서 80자 제한에 걸려 location_raw 전체가 None으로 버려짐
# (2026-10-29, 사용자 제보 — "건물만 있고 세부 장소가 없는 행사들" 조사 중
# #402로 발견). 다음 라벨이 보이면 그 앞까지만 잘라서 쓴다.
_NEXT_LABEL_RE = re.compile(r'(?:제목|대상|일시|주최|주관|문의|신청|접수|참가|참석)\s*[:：]')


def extract_location_raw(text: str) -> str | None:
    """'장소:' 라벨이 붙은 줄을 그대로 뽑는다. 라벨 자체가 없거나 값이 비어있거나,
    너무 길어서 실제 장소로 보기 어려우면(_LOCATION_RAW_MAX_LEN 참고) None."""
    m = _LOCATION_FIELD_RE.search(text)
    if not m:
        return None
    value = m.group(1).strip()
    if len(value) > _LOCATION_RAW_MAX_LEN:
        next_label = _NEXT_LABEL_RE.search(value)
        if next_label:
            value = value[:next_label.start()].strip()
    if not value or len(value) > _LOCATION_RAW_MAX_LEN:
        return None
    return value


# 장소 라벨도 건물도 전혀 못 찾았을 때의 최후 수단 — "OO 앞/에서 집결·출발"처럼
# 시작 지점만 적힌 공지(건강달리기 대회류, 2026-11-11 사용자 요청). 건물로 확정
# 짓지 않고 "그 지점에서 모인다"는 문구 자체를 location_raw로만 쓴다 — 지어낸
# 건물 좌표를 핀으로 찍으면 더 틀리므로, scripts/fill_missing_location.py가
# 이 결과를 room/building_code 없이 location_raw 전용으로만 PATCH한다.
_START_POINT_RE = re.compile(
    r'([가-힣A-Za-z0-9]+(?:\([가-힣A-Za-z0-9\-]+\))?)\s*(?:앞에서|앞|에서)\s*(?:집결|출발|모임|모여)'
)


def extract_start_point(text: str) -> str | None:
    """건물/장소를 하나도 못 찾았을 때만 호출하는 최후 수단. "OO 앞에서 출발"
    같은 집결 지점 문구를 찾으면 그 구절 전체를 돌려주고, 없으면 None."""
    m = _START_POINT_RE.search(text)
    if not m:
        return None
    return m.group(0).strip()


# "**기간**: 2026.04.15 00:00:00 ~ 2026.04.15 00:00:00" 처럼 라벨로 명시된 기간
# 필드를 통째로 뽑는다. (장소 필드와 동일한 이유로 "□"에서도 끊음)
_PERIOD_FIELD_RE = re.compile(r'[□\s]*기간\*{0,2}\s*[:：][ \t]*([^\n□]+)')


def extract_period_raw(text: str) -> str | None:
    """'기간:' 라벨이 붙은 줄을 그대로 뽑는다. 라벨 자체가 없거나 값이 비어있으면 None."""
    m = _PERIOD_FIELD_RE.search(text)
    if not m:
        return None
    value = m.group(1).strip()
    return value or None


# "호" 뒤에 괄호 없이 바로 방/연구실 이름이 붙는 경우 — "2253호 데이터 전략 연구실",
# "2201호 우리별 세미나실", "1501호 공동강의실" 같은 실제 학기 중 공지 사례로 확인됨.
# 아무 "-실"로 끝나는 글자에 다 걸리면 "확인하실"처럼 관계없는 동사 활용형까지
# 잘못 잡을 수 있어서, 실제 방 종류를 나타내는 명사로만 한정한다.
_ROOM_SUFFIX = r'(?:연구실|세미나실|강의실|회의실|사무실|실습실|전산실|센터)'
_ROOM_TRAILING = rf'(?:\s+[가-힣][가-힣\s]{{0,14}}{_ROOM_SUFFIX})?'

# room/호실 표기 패턴. parsed_weekly_events.json + 실제 학기 중 공지 기준으로 설계함:
#   "#1501" / "#1125, #1220 / 양승택 오디토리움" / "Room #103"
#   "2201호(우리별세미나실)" / "301호" / "2253호 데이터 전략 연구실"(괄호 없는 버전)
#   "4층 1433호" / "1층 1501호 공동강의실" / "1층 생명과학과 복도공간"
#   "대세미나실" 같은 이름 있는 방 (번호 없음)
# 주의: "제2024-15호" 같은 공문서 번호도 "\d+호" 패턴에 걸릴 수 있음 — 정규식
# 한계로 인정하고 넘어감 (is_map_worthy가 순수 행정 공지는 먼저 걸러줌).
_ROOM_RE = re.compile(
    r'#\d+(?:\s*,\s*#\d+)*(?:\s*/\s*[^,\n]{1,30})?'                          # #1501 / #1125, #1220 / 양승택 오디토리움
    rf'|\d+층\s*[A-Z]?\d+호(?![관선]){_ROOM_TRAILING}'                                  # 4층 1433호 / 1층 1501호 공동강의실
    rf'|[A-Z]?\d+호(?![관선])(?:\s*\([^)]{{1,30}}\))?{_ROOM_TRAILING}'   # '1호관'(건물)·'1호선'(지하철)은 호실 아님(2026-12-07 골드셋)                  # 2201호(우리별세미나실) / L507호(문지캠퍼스 강의동 동 구분자)
    r'|Room\s*#?[A-Z]?\d+'                                                    # Room #103 / Room L104(문지캠퍼스 동 구분자, 2026-11-26)
    r'|Rm\.?\s*#?[A-Z]?\d+'                                                   # Rm 3130 / Rm. 3130(영문 공지, 2026-10-29)
    r'|\d+층\s*[가-힣][가-힣\s]{0,18}(?:공간|복도|홀|실|오디토리움)'              # 1층 생명과학과 복도공간 / 2층 양승택오디토리움
    r'|[가-힣]{1,10}오디토리움'                                                # 층 표기 없이 "양승택오디토리움"만 있는 경우
    r'|대세미나실|소세미나실|중세미나실|대강당|소강당|세미나실|회의실|로비|시청각실|컨퍼런스룸'
    r'|(?<![가-힣])[가-힣]{2,10}홀(?![가-힣])'                                # 층 표기 없이 "터만홀"/"퓨전홀"만 있는 경우(2026-11-01, 학과설명회 데이터 8건 중 7건 재현)
    r'|\d+층\s*[A-Za-z가-힣][A-Za-z가-힣\s\-]{1,30}\s*Hall\b'                   # 2층 Matrix Hall(2026-11-26 — 층 숫자가 누락되던 버그, 아래 줄보다 먼저 와야 함)
    r'|[A-Za-z가-힣][A-Za-z가-힣\s\-]{1,30}\s*Hall\b',                         # Fusion Hall / Matrix Hall / Concert Hall 등 이름 있는 홀 전부(2026-10-29)
    re.IGNORECASE,
)


def extract_room(text: str) -> str | None:
    """room/호실 표기를 뽑는다. 여러 패턴 중 텍스트에서 가장 먼저(왼쪽) 매치되는 것을 사용."""
    if not text:
        return None
    m = _ROOM_RE.search(text)
    return m.group(0).strip() if m else None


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
_TRAILING_CODE_PAREN_RE = re.compile(r"\s*\([^)]*\)\s*$")  # geocoder._norm()과 같은 목적


def _load_named_building_alternation() -> str:
    """
    buildings.json의 name/aliases를 정규식 alternation 문자열로 만든다.

    이전엔 "창의학습관"/"학술문화관" 등 소수의 건물명을 여기 직접 하드코딩해뒀는데,
    실제 공지("KAIST Distinguished Lecture..." 8/25 다음 주 행사, Day 8 검증 중
    발견)에서 "자연과학동"처럼 buildings.json엔 있지만 이 목록엔 없는 건물명이
    나오면 위치를 아예 못 찾는 문제가 있었다. buildings.json이 이미 80~150개
    건물의 정식 이름+별칭을 갖고 있는 진짜 소스이므로, 그걸 그대로 정규식으로
    반영해서 하드코딩 목록이 낡는 문제 자체를 없앤다.

    긴 이름부터 매칭을 시도해야 짧은 이름이 긴 이름의 부분 문자열일 때
    (예: "공학동"이 "정보전자공학동" 안에서 먼저 걸리는 것) 오매칭을 피할 수 있다.
    """
    try:
        db = _load_buildings_db()
    except Exception:
        return ""

    names: set[str] = set()
    for entry in db.values():
        name = entry.get("name")
        if name:
            names.add(_TRAILING_CODE_PAREN_RE.sub("", name).strip())
        name_en = entry.get("name_en")
        if name_en:
            names.add(_TRAILING_CODE_PAREN_RE.sub("", name_en).strip())
        for alias in entry.get("aliases") or []:
            if alias:
                names.add(alias.strip())

    names_sorted = sorted((n for n in names if n), key=len, reverse=True)
    return "|".join(_bounded_if_short(n) for n in names_sorted)


def _bounded_if_short(name: str) -> str:
    """
    2글자 이하 별칭("전자"/"신학"/"물리"/"KI" 등 학생 약칭)은 앞뒤에 다른 글자가
    없을 때만 매칭한다. 그냥 부분 문자열로 찾으면 "전자금융"·"신학기"·"물리학"·
    "thkim@kaist" 안에서 다 걸려서, 공개 게시판 공지 200건 중 등록금·수강신청
    안내 같은 행정 공지 수십 건이 "건물 언급 있음"으로 통과했음(2026-10-02 확인).
    ponytail: "창학에서"처럼 조사가 바로 붙은 약칭은 놓침 — 실제로 놓치는 사례가
    나오면 뒤쪽에 흔한 조사(에서/에/의)만 허용하는 식으로 넓힐 것.
    """
    escaped = re.escape(name)
    if len(name) > 2:
        return escaped
    return rf"(?<![가-힣A-Za-z0-9]){escaped}(?![가-힣A-Za-z0-9])"


# 정식 코드(E3-2, W8-2 등)만 매칭 — "이름" 없이 코드만 있는지 확인할 때 씀.
_BUILDING_CODE_RE = re.compile(
    r"(?<![A-Za-z0-9])([ENSW]\d{1,2}(?:-\d+)?)(?![A-Za-z0-9])",
    re.IGNORECASE,
)

# 코드 없이 이름/별칭만으로 언급되는 건물.
_BUILDING_NAME_RE = re.compile(
    r"KI\s*(?:빌딩|Building|Bldg\.?)"  # 영문 공지("KI Building"/"KI Bldg.")도 있음 — 실제 확인됨
    # 아래 몇 개는 buildings.json에 없을 가능성을 대비한 안전망으로 남겨둠(있어도 무해).
    r"|창의학습관|학술문화관|대강당|카이스트홀"
    r"|산업경영학동|인문사회과학동|스포츠컴플렉스"
    + (f"|{alt}" if (alt := _load_named_building_alternation()) else ""),
    re.IGNORECASE,
)

# is_map_worthy()의 "건물 언급이 있는가" 판단용 — 코드/이름 어느 쪽이든 상관없이
# 존재 여부만 보면 되므로 둘을 합쳐서 씀.
_BUILDING_RE = re.compile(
    f"{_BUILDING_CODE_RE.pattern}|{_BUILDING_NAME_RE.pattern}",
    re.IGNORECASE,
)
# 온라인/zoom/웨비나는 장소 신호에서 뺐음 — 지도에 찍을 수 없는 데다, 공개 게시판
# 행정 공지 대부분이 "온라인 신청"을 언급해서 필터가 사실상 무력했음(2026-10-02,
# 게시판 200건 중 104건 통과 → 대부분 등록금·복학·학생증 안내).
_LOCATION_RE = re.compile(
    r"장소\s*[:：]|위치\s*[:：]"
    r"|강당|강의실|세미나실|회의실|로비|홀\b|층\b"
    # 영문 공지는 전부 한글 라벨이 없어서 안 걸렸음(2026-10-16, 사용자 지적으로
    # 전수 점검 — "KAI-X ... Distinguished Lecture Series" 실제 메일로 재현:
    # "◎ Venue: L104, KAIST Munji Campus"가 있어도 BUILDING/LOCATION 둘 다
    # 못 찾아서 is_map_worthy가 False).
    r"|venue\s*[:：]|location\s*[:：]|place\s*[:：]",
    re.IGNORECASE,
)
# "모집/선발/참가/신청/참여/지원/발표"는 행정 공지에 더 흔한 말이라 뺐음(같은 측정).
_EVENT_RE = re.compile(
    r"세미나|특강|강연|강의|발표회|포럼|워크숍|워크샵|심포지엄|콜로키움|콜로퀴움|토론회"
    r"|설명회|간담회|행사|이벤트|기념식|시상식|졸업식|입학식|개막식|초청"
    r"|축제|공연|전시|박람회|콘서트|대회|페어|오리엔테이션|세션"
    r"|컨퍼런스|콘퍼런스|conference|seminar|workshop|lecture|talk\b|symposium|colloquium|fair\b|festival|session",
    re.IGNORECASE,
)

# ★장소변경★ 류 플래그 (mapit-v2_3.html 시나리오에서 검증됨)
_LOCATION_CHANGED_RE = re.compile(
    r"★?\s*장소\s*변경\s*★?|변경\s*안내.*장소|장소.*변경\s*안내",
)


# "문의: 학사팀(E3)"처럼 담당 부서 주소에 붙은 건물코드를 행사 장소로 오인하는 문제
# — "복학 안내" 같은 순수 행정 공지가 마커가 됨(2026-09-02 발표 때 재현). 라벨(콜론)
# 붙은 형태만 지움: 공개 게시판은 strip_html()로 한 줄로 뭉쳐 들어와서, 라벨 없는
# "문의"까지 지우면 본문 대부분이 날아감. 같은 이유로 다음 필드 불릿(□■◎※▶)에서 멈춤.
_CONTACT_FIELD_RE = re.compile(
    r"(?:문의\s*처?|연락\s*처|담당\s*(?:자|부서)?|Contacts?|Inquir(?:y|ies))\s*[:：][^\n□■◎※▶]*",
    re.IGNORECASE,
)


def strip_contact_fields(text: str) -> str:
    return _CONTACT_FIELD_RE.sub(" ", text)


# "대상공간: 홍보실, 제1회의실, 기자실..." — 공사·설비 공지에서 "영향받는 공간"
# 목록이 실제 행사 장소로 오인됨(2026-10-30, 포탈 시설 공사 공지 OCR 검증 중 발견 —
# "국제교류관(영빈관) 빗물저류조 설치 공사": 실외기 이전 중 냉방 중단되는 사무실
# 목록의 "제1회의실"이 room으로 잘못 뽑혔음). 문의처와 같은 이유로 라벨 붙은
# 형태만 지운다.
_AFFECTED_SPACE_FIELD_RE = re.compile(
    r"대상\s*공간\s*[:：][^\n□■◎※▶]*",
)


def strip_affected_space_fields(text: str) -> str:
    return _AFFECTED_SPACE_FIELD_RE.sub(" ", text)


#  정기 뉴스레터/다이제스트는 "지난 2주 소식 모음"이라 본문 안에 실제 행사
# 하나를 소개하는 문단이 섞여 있을 때가 많음 — 거기서 건물명·"행사"·"세미나" 같은
# 단어가 다 나와서 is_map_worthy()를 그냥 통과해버림(2026-10-30, "KAIST 우주연구원
# 뉴스레터 2026-10월호" 실사례 — 본문에 흩어진 날짜들의 최소~최대를 건물=N7-2,
# 9/14~12/2 거의 3개월짜리 "행사"로 잘못 저장함). 뉴스레터 자신은 특정 날짜·장소
# 하나를 가리키는 공지가 아니므로, 제목(첫 줄)에 "뉴스레터"가 보이면 다른 신호와
# 무관하게 바로 제외한다.
_NEWSLETTER_SUBJECT_RE = re.compile(r"뉴스레터|newsletter", re.IGNORECASE)

# 행사 자체는 온라인인데, 본문에 세미나 종료 뒤 신청자만 가는 별도 1:1 상담
# 장소("상담장소: ...") 같은 후속 활동의 건물명이 섞여 있어서 이게 행사 장소로
# 오인되는 경우(2026-11-26 재현, ITVC 지식재산 세미나 공지). "운영방식:
# 온라인"처럼 행사 진행 방식 자체가 온라인으로 명시돼 있고, 하이브리드/현장
# 신호가 전혀 없으면 건물 언급과 무관하게 비행사로 본다. 하이브리드 행사(예:
# "하이브리드 포맷"이라고 밝힌 심포지엄)는 _HYBRID_SIGNAL_RE에 걸려 제외되지
# 않는다. "장소:"/"위치:" 라벨 값 자체가 "온라인 zoom"으로 시작하는 경우도
# 같이 잡는다(같은 날 ITM Colloquium 공지로 재현) — 값이 "현장 OOO / 온라인
# Zoom"처럼 오프라인을 먼저 쓰는 하이브리드 표기는 "온라인"으로 시작하지
# 않아서 안 걸린다.
_ONLINE_MODE_LABEL_RE = re.compile(
    r"(?:운영방식|진행방식|참여방식|장소|위치|venue|location)\s*[:：]\s*(?:온라인|zoom|비대면)",
    re.IGNORECASE,
)
_HYBRID_SIGNAL_RE = re.compile(r"오프라인|하이브리드|현장\s*참석|현장\s*진행", re.IGNORECASE)


def is_map_worthy(combined: str) -> bool:
    """행사 신호가 있고, 건물이나 장소 신호가 같이 있어야 함. 예전엔 건물 언급만
    있어도 통과였는데, 공사 공고·포상 공지 같은 비행사 글이 건물명을 언급해서 다 통과했음."""
    subject = combined.split("\n", 1)[0][:60]
    if _NEWSLETTER_SUBJECT_RE.search(subject):
        return False
    combined = strip_contact_fields(combined)
    if not _EVENT_RE.search(combined):
        return False
    if _ONLINE_MODE_LABEL_RE.search(combined) and not _HYBRID_SIGNAL_RE.search(combined):
        return False
    return bool(_BUILDING_RE.search(combined) or _LOCATION_RE.search(combined))


def extract_building_code(text: str) -> str | None:
    """
    명시적 코드(E3-2, W8-2 등)를 이름보다 우선한다. 둘 다 그냥 텍스트에서
    처음 나오는 순서로 찾으면, "중앙분석센터(W8-2)"처럼 이름이 코드보다 앞에
    적힌 문장에서 이름 매칭이 먼저 걸려버리는데, 그 이름이 buildings.json에서
    다른 코드(W8-1)로 등록돼 있으면 본문에 명시된 더 정확한 코드(W8-2)를
    무시하고 엉뚱한 코드를 반환하는 문제가 있었다 (실제 KAIST 공지로 재현,
    2026-08-20 Day 8 피드백). 코드는 이름과 달리 여러 건물이 공유할 일이 없는
    확실한 신호라 항상 우선한다.
    """
    m = _BUILDING_CODE_RE.search(text)
    if m:
        return m.group(0).strip()
    m = _BUILDING_NAME_RE.search(text)
    return m.group(0).strip() if m else None


def has_location_changed_flag(text: str) -> bool:
    return bool(_LOCATION_CHANGED_RE.search(text))


# ──────────────────────────────────────────────────────────────
# HTML 처리
# ──────────────────────────────────────────────────────────────

# 이전엔 80자에서 그냥 잘라서 "...Conference"가 "...Confer"처럼 단어 중간에서
# 끊기는 문제가 있었음 (실제 KAI-X 국제 컨퍼런스 공지로 재현, 2026-08-22 Day 9
# 피드백 — "[KAI-X Graduate School of Quantum] 26th Asian Quantum Information
# Science Conference"가 84자라 80자 제한에 걸림). 대괄호 접두사가 붙은 영문
# 제목이 실제로 이 정도 길이까지 흔하다는 걸 확인해서 한도를 넉넉하게 늘리고,
# 그래도 넘치면 단어 경계에서 잘라서 "…"을 붙인다.
_TITLE_MAX_LEN = 120


def truncate_title(text: str) -> str:
    text = text.strip()
    if len(text) <= _TITLE_MAX_LEN:
        return text
    cut = text[:_TITLE_MAX_LEN]
    last_space = cut.rfind(" ")
    if last_space > _TITLE_MAX_LEN * 0.6:  # 너무 앞쪽이면 단어 경계 대신 그냥 글자 단위로 자름
        cut = cut[:last_space]
    return cut.rstrip() + "…"


_BULLET_PREFIX_RE = re.compile(r"^[◎□•\-*]+\s*")
_TITLE_LABEL_RE = re.compile(r"^(?:Event\s*Title|제목|행사명)\s*[:：]\s*(.+)", re.IGNORECASE)
# 인사말 첫 줄("안녕하세요, ~입니다")이 제목이 되는 문제 — 텍스트 입력 공지 3건(KAMF/
# PwC/IT아카데미, 2026-09-09)에서 재현.
_SKIP_TITLE_LINE_RE = re.compile(
    r"^(?:WEBSITE|URL|링크)\s*[:：]|^https?://|^(?:안녕하세요|안녕하십니까|Dear\b|Hello\b)",
    re.IGNORECASE,
)


def extract_title(text: str) -> str:
    """
    첫 줄을 그냥 title로 쓰면 "◎ WEBSITE: https://..." 같은 URL 라벨 줄이
    먼저 나오는 공지 형식(◎ 라벨: 값, 여러 줄)에서 엉뚱한 줄이 제목으로 잡히는
    문제가 있었음 (실제 KAIST 국제 컨퍼런스 공지로 재현, 2026-08-22 Day 9
    피드백 검증 중 발견). "Event Title:"/"제목:" 라벨이 있으면 그 값을
    우선하고, 없으면 URL/웹사이트 라벨 줄을 건너뛰고 첫 실질적인 줄을 쓴다.
    """
    lines = [line.strip() for line in text.strip().splitlines() if line.strip()]
    if not lines:
        return "제목 미상"

    stripped_lines = [_BULLET_PREFIX_RE.sub("", line) for line in lines]

    for line in stripped_lines:
        m = _TITLE_LABEL_RE.match(line)
        if m:
            return truncate_title(m.group(1).strip())

    for line in stripped_lines:
        if not _SKIP_TITLE_LINE_RE.match(line):
            return truncate_title(line)

    return truncate_title(stripped_lines[0])


# "식사"/"간식" 둘 다 제공을 뜻하는 동사·명사와 붙어야만 매치 — "식사 장소"/
# "식사 후"처럼 제공이 아닌 말은 bare "식사"가 키워드 목록에 없어서 자동으로 빠짐
# (F21 자동화 몫, docs/OPEN_ITEMS.md §3).
_FOOD_MEAL_RE = re.compile(r"도시락|뷔페|피자|치킨|점심\s*제공|저녁\s*제공|식사\s*제공")
_FOOD_SNACK_RE = re.compile(r"간식|다과|커피|음료|떡")
_FOOD_NOTE_KEYWORD_RE = re.compile(r"신청|선착순")
_FOOD_NOTE_MAX_LEN = 80
# "신청"/"선착순" 앞뒤로 고정 폭만 떼어옴 — 공지 본문이 라벨들을 줄바꿈 없이
# 쭉 이어 쓴 경우(실제 사례: "행사명 : ...일시 : ...신청 링크 : ...") 문장
# 끝(마침표/줄바꿈)까지 긁으면 상관없는 앞부분 라벨까지 통째로 잡혀버림
# (2026-10-25, 백필 중 #520 STAR-MOOC 공지로 발견).
_FOOD_NOTE_BEFORE, _FOOD_NOTE_AFTER = 10, 40


def extract_food(text: str) -> tuple[str | None, str | None]:
    """공지 본문에서 식사·간식 제공 여부를 찾는다. 식사 키워드가 간식 키워드보다
    우선(식사 제공 행사는 보통 간식도 포함하므로)."""
    if _FOOD_MEAL_RE.search(text):
        food = "식사"
    elif _FOOD_SNACK_RE.search(text):
        food = "간식"
    else:
        return None, None

    note_match = _FOOD_NOTE_KEYWORD_RE.search(text)
    food_note = None
    if note_match:
        start = max(0, note_match.start() - _FOOD_NOTE_BEFORE)
        end = min(len(text), note_match.end() + _FOOD_NOTE_AFTER)
        snippet = re.sub(r"\s+", " ", text[start:end]).strip()
        food_note = snippet[:_FOOD_NOTE_MAX_LEN] or None
    return food, food_note


def strip_html(html: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html or "")
    text = re.sub(r"&[a-zA-Z#0-9]+;", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()
