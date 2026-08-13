"""
KAIST 공개 API — 이번 주 지도 마커 후보 공지 수집기
API 문서: https://kaist.ac.kr/_module/api/json.php

로그인 불필요. 알림사항·학사공지를 대상으로,
① 장소 정보가 있는 행사성 공지 필터링
② 본문/제목에서 날짜 추출 → 이번 주(월~일) 해당 건만 보존
"""

import json
import re
import urllib.request
import urllib.parse
from datetime import date, datetime, timedelta

# ──────────────────────────────────────────────────────────────
# 설정
# ──────────────────────────────────────────────────────────────

API_URL = "https://kaist.ac.kr/_module/api/json.php"

BOARDS = {
    "알림사항": {"code": "0801", "site_dvs_cd": "kr"},
    "학사공지": {"code": "0802", "site_dvs_cd": "kr"},
}

# ──────────────────────────────────────────────────────────────
# 이번 주 날짜 범위
# ──────────────────────────────────────────────────────────────

def get_this_week() -> tuple[date, date]:
    """실행일 기준 이번 주 월요일~일요일 반환"""
    today = date.today()
    monday = today - timedelta(days=today.weekday())
    sunday = monday + timedelta(days=6)
    return monday, sunday

def get_test_week(target: str = "2026-06-01") -> tuple[date, date]:
    """테스트용 — target 날짜가 속한 주(월~일)를 반환. 운영 시 get_this_week()로 교체."""
    d = datetime.strptime(target, "%Y-%m-%d").date()
    monday = d - timedelta(days=d.weekday())
    return monday, monday + timedelta(days=6)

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
    plain   = item.get("contents_plain", "")
    dates   = extract_event_dates(subject + " " + plain)

    if dates:
        return any(week_start <= d <= week_end for d in dates)

    # 날짜 파싱 실패 → 공지 등록일로 대체 판단
    reg_str = item.get("reg_date", "")
    try:
        reg = datetime.strptime(reg_str, "%Y-%m-%d").date()
        return week_start <= reg <= week_end
    except ValueError:
        return False

# ──────────────────────────────────────────────────────────────
# 장소·행사 필터
# ──────────────────────────────────────────────────────────────

_BUILDING_RE = re.compile(
    r"\b([ENSW]\d{1,2}(?:-\d+)?)\b"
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


def is_map_worthy(combined: str) -> bool:
    has_building = bool(_BUILDING_RE.search(combined))
    has_location = bool(_LOCATION_RE.search(combined))
    has_event    = bool(_EVENT_RE.search(combined))
    admin_only   = bool(_ADMIN_RE.search(combined)) and not has_event and not has_building
    if admin_only:
        return False
    return has_building or (has_location and has_event)


def extract_building_code(text: str) -> str | None:
    m = _BUILDING_RE.search(text)
    return m.group(0).strip() if m else None

# ──────────────────────────────────────────────────────────────
# HTML 처리
# ──────────────────────────────────────────────────────────────

def strip_html(html: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html or "")
    text = re.sub(r"&[a-zA-Z#0-9]+;", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()

# ──────────────────────────────────────────────────────────────
# API 호출
# ──────────────────────────────────────────────────────────────

def fetch_board(code: str, site_dvs_cd: str = "kr",
                display: int = 100, start: int = 1) -> list[dict]:
    params = {
        "code": code,
        "site_dvs_cd": site_dvs_cd,
        "display": display,
        "start": start,
    }
    url = API_URL + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        raw = resp.read().decode("utf-8")
    data = json.loads(raw)
    return data if isinstance(data, list) else []

# ──────────────────────────────────────────────────────────────
# 메인 파이프라인
# ──────────────────────────────────────────────────────────────

def fetch_this_week(display: int = 100, target_date: str | None = None) -> list[dict]:
    """
    이번 주 지도 마커 후보 공지 수집:
      수집 → 행사/장소 필터 → 이번 주 날짜 필터 → 날짜순 정렬
    target_date가 None이면 실행일 기준 이번 주, 아니면 해당 날짜가 속한 주.
    """
    week_start, week_end = get_test_week(target_date) if target_date else get_this_week()
    print(f"📅 이번 주 범위: {week_start} (월) ~ {week_end} (일)\n")

    candidates: list[dict] = []

    for board_name, params in BOARDS.items():
        print(f"📥 [{board_name}] 불러오는 중... (최대 {display}건)")
        try:
            items = fetch_board(params["code"], params["site_dvs_cd"], display=display)
        except Exception as e:
            print(f"   ❌ 오류: {e}")
            continue

        n_map = n_week = 0
        for item in items:
            item["board"]           = board_name
            item["contents_plain"]  = strip_html(item.get("contents", ""))
            combined                = item.get("subject", "") + " " + item["contents_plain"]
            item["building_code"]   = extract_building_code(combined)
            item["event_dates"]     = [
                str(d) for d in extract_event_dates(combined)
            ]

            if not is_map_worthy(combined):
                continue
            n_map += 1

            if not is_event_this_week(item, week_start, week_end):
                continue
            n_week += 1
            candidates.append(item)

        print(f"   → 전체 {len(items)}건 | 장소/행사 필터 {n_map}건 | 이번 주 {n_week}건 통과")

    # 추출된 이벤트 날짜 기준 정렬 (없으면 reg_date 사용)
    def sort_key(x):
        dates = x.get("event_dates", [])
        return dates[0] if dates else x.get("reg_date", "")

    candidates.sort(key=sort_key)
    return candidates

# ──────────────────────────────────────────────────────────────
# 저장
# ──────────────────────────────────────────────────────────────

def save_markdown(items: list[dict], path: str = "map_candidates.md", target_date: str | None = None) -> None:
    week_start, week_end = get_test_week(target_date) if target_date else get_this_week()
    lines = [
        f"# KAIST 이번 주 지도 마커 후보",
        f"> 기간: {week_start} (월) ~ {week_end} (일) | 총 {len(items)}건\n",
    ]
    for item in items:
        subject    = item.get("subject", "제목 없음")
        board      = item.get("board", "")
        plain      = item.get("contents_plain", "")
        link       = item.get("view_link", "")
        building   = item.get("building_code") or "미추출"
        evt_dates  = ", ".join(item.get("event_dates", [])) or item.get("reg_date", "")

        lines.append(f"## {subject}")
        lines.append(f"- **게시판**: {board}")
        lines.append(f"- **행사 날짜**: {evt_dates}")
        lines.append(f"- **건물 코드**: {building}")
        if plain:
            preview = plain[:300] + ("..." if len(plain) > 300 else "")
            lines.append(f"- **내용**: {preview}")
        if link:
            lines.append(f"- **링크**: {link}")
        lines.append("")

    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"\n📄 마크다운 저장: {path}")


def save_json(items: list[dict], path: str = "map_candidates.json") -> None:
    clean = []
    for item in items:
        clean.append({
            "ntt_no":        item.get("ntt_no"),
            "board":         item.get("board"),
            "subject":       item.get("subject"),
            "reg_date":      item.get("reg_date"),
            "event_dates":   item.get("event_dates", []),
            "building_code": item.get("building_code"),
            "contents_plain": item.get("contents_plain", "")[:500],
            "view_link":     item.get("view_link"),
        })
    with open(path, "w", encoding="utf-8") as f:
        json.dump(clean, f, ensure_ascii=False, indent=2)
    print(f"📦 JSON 저장: {path}")

# ──────────────────────────────────────────────────────────────
# 실행
# ──────────────────────────────────────────────────────────────

if __name__ == "__main__":
    print("=" * 55)
    print("KAIST 공지 → 이번 주 지도 마커 후보 필터링")
    print("=" * 55)

    candidates = fetch_this_week(display=100)

    save_markdown(candidates, "map_candidates.md")
    save_json(candidates,     "map_candidates.json")

    print(f"\n✅ 완료 — 이번 주 지도 마커 후보: {len(candidates)}건")
