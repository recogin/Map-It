"""
scripts/push_dept_info_sessions.py
Map-It — 2026년 11월 학과 설명회 22건 일괄 등록 (2026-10-30, Feedback/학과설명회 일정.md)

새내기과정 학부생 대상 학과 설명회 공지(포탈 acd/31)를 손으로 정리한 표를
그대로 마커로 올린다. 크롤러가 아니라 사람이 공지를 읽고 확인한 데이터라
source_url 없이 (title, date_start) upsert로 들어간다(ttl_manager.save_event
기본 동작) — 단, 장소가 2곳인 행사는 아래 설명대로 source_url을 합성해서
구분한다.

2026-11-01 사용자 지시(통일성 — 큰 행사라 전부 똑같은 모양이어야 함):
  - 제목 "[학부/학과] 학과 설명회"로 통일(`DEPT_TITLE`) — 단과대학 이름은 안 씀.
  - category "학과 설명회"로 전부 고정(`CATEGORY`) — LLM 분류(enrich_categories.py)에
    맡기지 않음. `/admin/ingest`(push_to_d1.py)는 category를 안 받는 필드라
    (PATCH 전용) push 후 apply_post_push_fixups()로 일괄 PATCH.

항공우주공학과·산업디자인학과는 원문에 장소가 2곳(순차 이동) — `event_group_id`
(2026-10-30 map-it-backend 구현, 커밋 `d0d0ecc`)로 마커 2개를 한 행사로 묶는다.
`core.schema.Event`/`core.db.MarkerRecord`/push_to_d1.py 어디에도
event_group_id가 없음(zone_id도 마찬가지로 없음 — 둘 다 Worker 쪽 admin 전용
필드라는 기존 패턴과 같음) 그대로 두고, 로컬 저장까지는 평소처럼 하되, 2곳인
항공우주공학과/산업디자인학과만 location 2개를 각각 다른 synthetic
source_url로 저장해서 local dedup(title+date_start)이 서로 덮어쓰지 않게 한
다음, D1에 push된 뒤 같은 apply_post_push_fixups()가 두 마커의 event_group_id도
같은 값으로 맞춘다.

실행 (레포 루트, venv 활성화 상태):
  python -m scripts.push_dept_info_sessions          # 로컬 저장
  python -m scripts.push_to_d1                       # (별도) D1 푸시
  python -m scripts.push_dept_info_sessions --post-push  # 푸시 후 category·group_id 고정
"""

import os
import sys

import requests
from dotenv import load_dotenv

from core.extractor_regex import extract_events_regex
from core.ttl_manager import save_event

load_dotenv()

YEAR = 2026

# (학부/학과, [(날짜 MM.DD, 시간, 장소, 비고), ...]) — 장소가 2곳 이상인 건만 리스트 길이 2+.
# "&"·","로 이어진 장소는 둘 다 "장소가 더 있다"는 신호(2026-11-01 사용자 지적 —
# 1번 물리학과의 ","를 처음엔 놓쳤음, 전체 22건을 다시 훑어서 "&"/","가 든 건
# 1·7·12번 셋뿐임을 확인함).
ROWS: list[tuple[str, list[tuple[str, str, str, str]]]] = [
    ("물리학과", [
        ("11.24", "17:00~20:00", "KI빌딩(E4) 퓨전홀", "치킨, 피자 제공 (1부, 설명회)"),
        ("11.24", "17:00~20:00", "동측식당(E5) 2층", "치킨, 피자 제공 (2부, 식사)"),
    ]),
    ("수리과학과", [("11.23", "17:00~19:00", "자연과학동(E6) 공동강의실 1501호", "한국어 진행")]),
    ("화학과", [("11.24", "18:30~20:30", "자연과학동(E6) 공동강의실 1501호", "식사 및 추첨을 통한 기념품 제공")]),
    ("생명과학과", [("11.18", "18:30~20:30", "창의학습관(E11) 터만홀", "식사 제공, 경품 추첨 / 학과 소개 자료 제공")]),
    ("뇌인지과학과", [("11.11", "17:30~19:30", "메타융합관(W13) 컨퍼런스룸", "영문자료 제공 / 햄버거와 기념품 제공")]),
    ("기계공학과", [("11.09", "16:20~18:00", "기계공학동(N7) 중앙회의동 대회의실", "16:20~18:00 학과설명회 / 18:00~20:00 BBQ PARTY")]),
    ("항공우주공학과", [
        ("11.19", "17:30~19:10", "기계공학동(N7) 대회의실(1601호)", "도시락 및 경품 제공 (1부)"),
        ("11.19", "17:30~19:10", "해동정보실(2602호)", "도시락 및 경품 제공 (2부, 이동)"),
    ]),
    ("전기및전자공학부", [("11.16", "16:30~18:00", "대강당(E15)", "도시락 및 기념품 제공")]),
    ("전산학부", [("11.10", "17:30~19:00", "창의학습관(E11) 터만홀", "영문자료 제공 / 간식 제공")]),
    ("건설및환경공학과", [("11.23", "18:00~19:30", "창의학습관(E11) 304호", "식사 및 경품 제공 예정")]),
    ("바이오및뇌공학과", [("11.16", "17:00~18:30", "양분순빌딩(E16-1) 207호", "영문자료 제공 / 음식 및 기념품 제공")]),
    ("산업디자인학과", [
        ("11.16", "17:30~19:00", "디지털인문사회과학부동(N4) 시청각실", "간단한 저녁 제공 예정 (1부)"),
        ("11.16", "17:30~19:00", "산업디자인학과동(N25)", "간단한 저녁 제공 예정 (2부, 이동)"),
    ]),
    ("산업및시스템공학과", [("11.11", "17:30~19:00", "KI빌딩(E4) 1층 서남표 Fusion Hall", "경품 및 간식 제공")]),
    ("생명화학공학과", [("11.19", "17:00~18:30", "디지털인문사회과학부동(N4) 시청각실", "")]),
    ("신소재공학과", [("11.18", "18:30~20:00", "응용공학동(W1-1) 영상강의실(1502호)", "디너박스 및 경품 제공")]),
    ("원자력및양자공학과", [("11.23", "18:00~19:30", "기계공학동(N7) 1501호", "초밥도시락 및 기념품, 경품 제공")]),
    ("AI컴퓨팅학과", [("11.18", "18:00~19:00", "E7 기초융합과학동 1111호", "다과, 도시락 및 경품 제공")]),
    ("AI시스템학과", [("11.25", "18:00~19:00", "KI빌딩(E4) 1층 퓨전홀", "다과, 도시락 및 경품 제공")]),
    ("AX학과", [("11.17", "18:00~19:00", "KI빌딩(E4) 1층 퓨전홀", "다과, 도시락 및 경품 제공")]),
    ("AI미래학과", [("11.23", "18:00~19:00", "KI빌딩(E4) 1층 퓨전홀", "다과, 도시락 및 경품 제공")]),
    ("기술경영학부", [("11.11", "18:30~20:30", "창의학습관(E11) 터만홀", "대면/비대면(줌) 동시 진행 / 영문자료 제공 / 초밥 및 기념품 제공")]),
    ("융합인재학부", [("11.18", "16:30~18:00", "대강당(E15) 대세미나실", "영문 학부소개 리플렛 제공 / 석식(케이터링) 및 기념품 제공")]),
]


DEPT_TITLE = "[{dept}] 학과 설명회"  # 2026-11-01 사용자 지시 — 제목 형식 통일
CATEGORY = "학과 설명회"  # 2026-11-01 사용자 지시 — LLM 분류에 맡기지 않고 전부 고정


def build_text(dept: str, date: str, time: str, loc: str, note: str) -> str:
    return (
        f"{DEPT_TITLE.format(dept=dept)}\n"
        f"일시: {YEAR}.{date} {time}\n"
        f"장소: {loc}\n"
        f"비고: {note}"
    )


def _source_url(dept: str, index: int) -> str | None:
    """장소가 2곳인 행사만 — local dedup(title+date_start)이 두 장소를 같은
    마커로 뭉개지 않게 synthetic source_url로 구분. 장소가 1곳이면 None(평소처럼
    title+date_start로 upsert)."""
    return f"dept-info-session-2026-11:{dept}:{index}" if index > 0 or dept in _MULTI_LOCATION_DEPTS else None


_MULTI_LOCATION_DEPTS = {"항공우주공학과", "산업디자인학과", "물리학과"}


def main() -> None:
    saved, failed = [], []
    for dept, locations in ROWS:
        for i, (date, time, loc, note) in enumerate(locations):
            text = build_text(dept, date, time, loc, note)
            events = extract_events_regex(text)
            if not events:
                failed.append(f"{dept}({i})")
                continue
            event = events[0]
            # synthetic_url("dept-info-session-...")은 save_event()의 로컬 dedup
            # 키로만 씀 — 2곳짜리 행사가 title+date_start만으로는 서로 구분 안 돼서
            # 둘째 저장이 첫째를 덮어쓰던 버그가 있었음(2026-11-01 커밋 e72d313).
            # 로컬 DB엔 이 값이 계속 남아 있어야 재실행(idempotent upsert)마다
            # 둘을 구분할 수 있음 — 저장 뒤에 지우면 안 됨(지우면 다음 실행 때
            # title+date_start로도 못 찾고 source_url로도 못 찾아서 매번 새 행이
            # 늘어남). 진짜 URL이 아닌 이 값이 D1까지 올라가면 프론트가 "원문
            # 보기" 공개 링크로 그대로 써서 깨진 링크가 됨(실사례로 발견 — id
            # 637/638/592/593/598/599, 직접 SQL로 교정함) — 그래서 D1에 올릴 때는
            # scripts/push_to_d1.py가 http(s)로 시작하지 않는 source_url을
            # None으로 걸러서 보낸다(이 파일이 아니라 거기서 막아야 다른 스크립트가
            # 비슷한 실수를 해도 같이 막힘).
            event.source_url = _source_url(dept, i)
            marker_id = save_event(event)
            saved.append((dept, i, marker_id))
            print(f"[push_dept_info_sessions] {dept} ({i}) -> marker id {marker_id}")

    print(f"\n완료: {len(saved)}건 저장됨 (장소 2곳인 2건은 마커 2개씩).")
    if failed:
        print(f"추출 실패: {failed}")


def apply_post_push_fixups() -> None:
    """D1에 push된 뒤 호출 — /admin/ingest(push_to_d1.py)는 category를 안 받으므로
    (PATCH 전용 필드) 전부 PATCH로 "학과 설명회" 고정. 그다음 장소 2곳인 행사의
    마커 2개를 찾아서 같은 event_group_id도 PATCH한다. 마커가 아직 D1에 없으면
    (push_to_d1 전) 그 건만 조용히 건너뜀."""
    worker_url = os.environ["MAPIT_WORKER_URL"].rstrip("/")
    secret = os.environ["MAPIT_INGEST_SECRET"]
    headers = {"Authorization": f"Bearer {secret}"}

    markers = requests.get(f"{worker_url}/admin/markers", headers=headers, timeout=20).json()
    dept_titles = {DEPT_TITLE.format(dept=dept) for dept, _ in ROWS}

    for m in markers:
        if m["title"] not in dept_titles:
            continue
        if m.get("category") == CATEGORY:
            continue
        resp = requests.patch(
            f"{worker_url}/admin/markers/{m['id']}",
            headers=headers, json={"category": CATEGORY}, timeout=15,
        )
        print(f"[apply_post_push_fixups] #{m['id']} {m['title']} -> category={CATEGORY} ({resp.status_code})")

    for dept in _MULTI_LOCATION_DEPTS:
        hits = [m for m in markers if m["title"] == DEPT_TITLE.format(dept=dept)]
        if len(hits) < 2:
            print(f"[apply_post_push_fixups] {dept}: D1에 마커 {len(hits)}개뿐 — 건너뜀(push_to_d1 먼저 실행했는지 확인)")
            continue
        group_id = f"dept-session-{dept}"
        for m in hits:
            resp = requests.patch(
                f"{worker_url}/admin/markers/{m['id']}",
                headers=headers, json={"event_group_id": group_id}, timeout=15,
            )
            print(f"[apply_post_push_fixups] {dept} #{m['id']} -> group_id={group_id} ({resp.status_code})")


if __name__ == "__main__":
    if "--post-push" in sys.argv:
        apply_post_push_fixups()
    else:
        main()
