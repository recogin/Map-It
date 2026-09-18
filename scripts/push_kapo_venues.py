"""
scripts/push_kapo_venues.py
Map-It — 카포전(POKA WAR 2026, POSTECH 개최) 손 큐레이션 마커 → D1 업로드

POSTECH은 Building Dictionary(maps/kaist/) 대상이 아니라서 크롤러·지오코딩
파이프라인을 안 탄다. 공식 사이트(pokawar.postech.ac.kr) 시간표 + OSM Overpass로
직접 찾은 POSTECH 캠퍼스 지명 좌표를 손으로 입력해서 D1에 바로 올린다.
(`docs/DEPLOYMENT.md` 카포전 스코프, `KAPO WAR/` 참고 자료)

좌표 출처:
  - 2026-09-14, 카카오 로컬 API(키워드 검색, `KAKAO_REST_API_KEY`)로 전체
    재확인·교체함. OSM보다 실제 명칭·좌표가 더 정확했음(특히 e-Sports COLOSSEUM은
    OSM 대비 20m 이상 차이). 전부 "포항공과대학교 XXX" 형태로 정식 등록된 POI.
  - **대운동장은 더 이상 추정치가 아님** — 카카오에 "포항공과대학교 운동장"으로
    정식 등록돼 있었고(청암로 77), 기존 OSM 기반 추정 좌표(36.0130, 129.3194,
    학생회관 옆 트랙+필드로 짐작했던 것)와 거의 정확히 일치해서 그대로 확정.
  - (참고, 이전 출처였음) OSM Overpass — POSTECH 캠퍼스 bbox
    (36.0076,129.3103,36.0284,129.3290) 내 named way/node. OSM Nominatim — 포항야구장.

같은 장소(POSPLEX 앞)에서 열리는 여러 행사는 natural_key만 다르고 좌표가 같아서
Worker가 "핀 겹침" 처리(개수 뱃지 → 목록)로 자동 묶는다.

2026-09-15 갱신: 사용자가 `KAPO WAR/`에 무대 시간표·부스 배치도·부스 상세 설명을
채워 넣어서 반영. ①전야제(9/17, 대강당) 추가 ②개막식/교류공연/폐막식 요약에 세부
라인업 추가 ③"학생 부스 (1일차/2일차)" 뭉뚱그린 마커 2개를 부스 6개 × 2일 = 12개
개별 마커로 교체. 장소 사진(6장)은 프론트에서 building_name 매칭으로 반영 완료.

2026-09-15 저녁 정정: 사용자가 부스는 마커를 따로 안 찍고, 핀 하나(마커 = 학생 부스
당일치)를 눌렀을 때 6개 부스 내용이 한꺼번에 보이는 게 낫다고 판단 — 위 ③을 되돌려서
다시 마커 2개로 합침(부스별 요약을 그 2개 마커의 summary에 다 넣음, 아래 BOOTHS/
build_booth_summary 참고). 이미지도 장소 사진(POSPLEX) 대신 부스 배치도로 바꿔달라고
해서, `KAPO WAR/카포전 부스 배치도.png`를 프론트에 전달 — 마커 판별은 building_name만
으론 POSPLEX 공용 이벤트(개막식 등)와 안 구분되니 title에 "학생 부스" 들어간 것으로
구분해달라고 요청함.

2026-09-16 가독성 정정: " · "로 한 줄에 다 이어붙인 라인업/부스 요약이 폰에서 읽기
힘들다는 피드백 — 줄바꿈("\n")을 실제 구분자로 바꿈. 라인업은 `_lineup()`으로
"HH:MM 이벤트명" 형태를 한 줄씩(시간이 먼저 오게, 프론트에서 표처럼 정렬하기 쉽도록),
부스는 카테고리 제목 한 줄 + 부스 각각 한 줄 + 그룹 사이 빈 줄로 KAPO WAR/카포전
무대 시간표.txt·부스 상세 설명.txt 원본 레이아웃을 그대로 따라간다.

2026-09-16 정정: 폐막식 구토스 시각을 20:45가 아니라 21:45로 잘못 옮겨적었던 오타
발견(프론트 세션이 txt 재대조해서 잡아줌) — 20:45로 수정. 애초에 순서 문제가
아니라 이 시각 하나가 틀렸던 것("오탈자로 보여서 재정렬" 했던 이전 판단은 틀림 —
원본 txt 나열 순서 자체가 처음부터 시간순이었음).

2026-09-19 밤 버그 수정: 9/18 푸드트럭(경기 아님, 정상 만료 대상)이 자정 넘어서도
지도에서 안 사라진다는 제보 — OPEN_ITEMS에 "문제 없음"으로 적어뒀던 KST/UTC
naive 타임스탬프 문제가 실제로 터진 사례. expires_at을 `f"{date}T{t_end}:00"`
(KST 벽시계 시간을 UTC인 척 저장)으로 만들던 걸, `to_utc_iso()`로 실제 UTC
인스턴트로 변환해서 저장하도록 고침 — Worker의 `now = new Date().toISOString()`
과 같은 기준(UTC)이라야 `WHERE expires_at > now` 비교가 문자열 비교로도 맞게
나온다. 원인: naive 문자열은 우연히 같은 날짜 안에서는 시(時) 자릿수 비교만으로
맞는 것처럼 보이다가(예: AI 15:00 종료 판정은 우연히 맞았음), 자정을 넘기는
순간(day-1 23:00 KST = day-1 14:00 UTC인데, 그 시각 이후~자정 전 UTC 시각과
비교하면 "23" > "1X~"로 아직 안 끝난 것처럼 보임) 실제로 9시간 늦게 만료돼서
드러남.

2026-09-19 정정: "경기"(GAME_INFO 대상, 결과 태그가 붙는 마커)는 예정 시간이
지나도 지도에서 사라지지 않게 함(GAME_EXPIRES_AT="2026-10-01"로 만료 연장) —
AI가 종료 시각을 넘겨 지도에서 빠진 걸 사용자가 발견, "경기는 끝나도 결과를
계속 보여주고 싶다"는 요청 반영. 무대 행사(개막식 등)·부스·푸드트럭은 기존대로
시간 지나면 사라짐(대상 아님). expires_at만 바꾼 거라 hasEnded()(프론트,
date_end/time_end 기준)는 그대로 동작 — "종료된 행사에요" 안내는 계속 뜨고,
지도/일정/검색에서 안 사라지기만 함.

2026-09-18 오후 정정: POSPLEX 앞 행사들이 실제로는 건물 안이 아니라 "앞 무대"와
"앞 광장" 두 별도 공간에서 열린다는 장소변경 제보(학생 부스, id 71)가 들어와서
사용자가 실측 GPS 2개를 현장에서 따서 줌 — 앞 무대 (36.0187379, 129.3244406),
앞 광장 (36.0186568, 129.3239571), 서로 약 45m 떨어져 있음. `POSPLEX_SCATTER`를
이 두 실측 좌표 기준으로 재배치: room이 "앞 무대"인 개막식/교류공연/과학퀴즈,
room이 "앞 광장"인 푸드트럭/학생 부스로 다시 묶음. 같은 앞 무대/앞 광장 안에서
겹치는 것들은 예전처럼 근사치로 살짝 흩뿌림(사용자 확정) — 여전히 실제 정밀
위치는 아니고 시각적 근사치. location_changed는 재업로드 시 자동으로 0으로
초기화되니(MARKER_COLS가 그 컬럼도 덮어씀) 따로 처리 안 해도 학생 부스의
⚠ 장소변경 배지가 풀린다.

2026-09-18 저녁 정정: 위에서 폐막식을 앞 광장으로 분리했었는데, 사용자가 다시
확인해보니 폐막식도 개막식·교류공연과 같은 앞 무대가 맞음 — STAGE 좌표로
되돌리고, room도 "앞 광장"→"앞 무대"로 수정.

2026-09-18 정정: "AI e-Sports 결승"은 정식 명칭이 아니었음(사용자 확인, 경기
이미 종료된 뒤 발견) — 정식 명칭 "AI"로 수정. natural_key가 title을 그대로
포함하는 구조라, 스케줄 재업로드 전에 D1에서 기존 행(id 14)의 natural_key·title을
새 값에 맞게 먼저 손으로 맞춰서 재업로드가 새 행을 만들지 않고 기존 행(이미
admin이 설정해둔 result="kaist" 포함)을 그대로 갱신하게 함.

2026-09-16 경기별 설명 추가: `KAPO WAR/경기별 한줄 설명과 공식 사이트 링크
정리본.txt`(사용자 제공) 반영 — DEFAULT_SUMMARY만 쓰던 경기 7개(해킹/e-Sports/
AI/축구/야구/농구/과학퀴즈)에 한 줄 설명 + 경기별 공식 소개 페이지
링크(`source_url`)를 넣음(`GAME_INFO`). 링크를 원문 URL 그대로 노출하지 않고
"OO 소개 보기" 같은 라벨 텍스트로 걸어달라고 프론트에 요청함 — `source_url`
필드 자체는 원래 있었지만(모든 마커가 카포전 홈페이지로 통일) 지금까지 화면에
렌더링된 적은 없었음. 프론트가 반영 완료(sourceLinkLabel(), 6b259ac).

2026-09-16 무대/부스 링크 추가: `KAPO WAR/부스 및 무대 인스타 링크들.txt`(사용자
제공) 반영 — 무대 프로그램 4개(전야제/개막식/교류공연/폐막식)와 학생 부스 2개는
경기가 아니라 GAME_INFO 대상이 아니었어서 지금까지 `source_url`이 카포전 홈페이지
그대로였는데, 각각 인스타그램 게시물(무대 시간표, 부스 소개) 링크로 교체함
(`STAGE_SOURCE_URL`/`BOOTH_SOURCE_URL`). summary는 안 건드림 — 이미 라인업/부스
목록이 들어있어서.

2026-09-16 밤 정정: `BOOTH_SOURCE_URL`을 인스타그램 링크에서 공식 사이트 프로그램
소개 페이지(program-introduction.do)로 재교체(사용자가 파일 갱신). `STAGE_SOURCE_URL`
(무대, 인스타그램)은 그대로.

2026-09-16 밤 추가(프론트 세션 경유, 사용자 확정): 푸드트럭 마커 추가(9/18·9/19
이틀 다 11:00–23:00, POSPLEX 앞 광장) — 학생 부스와 같은 패턴으로 날짜별 2개 마커.
카테고리 키워드("푸드트럭")는 프론트 categories.js에 이미 반영·배포됨.

같은 타이밍에 POSPLEX 앞 이벤트(개막식/교류공연/과학퀴즈/폐막식/푸드트럭/학생 부스)
6종이 전부 정확히 같은 좌표라 지도에서 한 뭉치로 겹쳐 리스트가 길어지는 문제 —
사용자가 "핀을 살짝 흩뿌리기"로 확정. **`POSPLEX_SCATTER`는 실제 정밀 위치가
아니라 시각적으로 안 겹치게 하려는 근사치**다(대운동장 추정치 건과 같은 맥락 —
정확도를 부풀리지 않으려고 명시). POSPLEX 중심에서 반경 ~18m 육각형 배치, 위도
1도=111,320m·이 위도에서 경도 1도≈90,058m 기준으로 계산(프론트 세션 산출).

2026-09-16 밤 추가: 교류공연·폐막식 라인업 팀 이름에 소속 캠퍼스 표기 추가(사용자가
`KAPO WAR/카포전 무대 시간표.txt`에서 발견해서 알려줌) — "종강 후 티타임 (POSTECH)"
식으로 이름 뒤에 괄호. 영상제 1부/2부(PBS & VOK 공동 진행)와 연예인 공연, 폐막식·
개막식 본행사는 소속 정보가 따로 없어서 그대로 둠.

2026-09-17 명칭 정정: 마커 제목 접두사를 "[포카전]"에서 "[카포전]"으로 통일.
올해는 POSTECH이 주최라 정식 명칭이 "카포전"(사용자 확인) — 각 학교가 자기
쪽을 앞에 붙여 부르는 관례(`KAPO WAR/카포전 관련 링크들.txt` 참고)라 지금까지
혼용돼 있었음.

실행 (레포 루트, .env 에 MAPIT_WORKER_URL/MAPIT_INGEST_SECRET 필요):
  python -m scripts.push_kapo_venues
"""

import os
import sys
from datetime import datetime, timedelta, timezone

import requests
from dotenv import load_dotenv

load_dotenv()

# 장소: (표시 이름, 위치 상세, lat, lng) — 전부 카카오 로컬 API 좌표(2026-09-14 확정,
# 대강당은 2026-09-15 추가 확정)
POSPLEX = ("POSPLEX", None, 36.0192115, 129.3242901)
ESPORTS = ("e-Sports COLOSSEUM", None, 36.0156900, 129.3227316)
LIBRARY = ("박태준학술정보관 (T.J. Park Digital Library)", None, 36.0127974, 129.3251707)
GYM = ("대학체육관 (POSTECH Gymnasium)", None, 36.0187932, 129.3231864)
BASEBALL = ("포항야구장", None, 36.0077145, 129.3593577)
FIELD = ("포항공과대학교 운동장", None, 36.0130063, 129.3194101)
AUDITORIUM = ("포항공과대학교 대강당", None, 36.0114550, 129.3213519)

# 경기(GAME_INFO에 있는 것들: 해킹/e-Sports/AI/축구/야구/농구/과학퀴즈)는 예정
# 시간이 지나도 지도에서 안 사라지게 — 최종 결과 태그(카이스트 승/포스텍 승)를
# 카포전 기간 내내 볼 수 있어야 한다는 요청(2026-09-19). 다른 마커(무대 행사·
# 부스·푸드트럭)는 기존대로 시간이 지나면 사라짐 — "경기"만 예외.
GAME_EXPIRES_AT = "2026-10-01T00:00:00"

KST = timezone(timedelta(hours=9))


def to_utc_iso(date: str, hhmm: str) -> str:
    """KST 벽시계 시간(date="YYYY-MM-DD", hhmm="HH:MM")을 실제 UTC ISO 문자열로
    변환. Worker가 만료 판정에 쓰는 `new Date().toISOString()`(UTC)과 같은
    인스턴트를 가리켜야 `WHERE expires_at > now` 문자열 비교가 맞게 나온다 —
    naive 타임스탬프를 그대로 쓰면 9시간 늦게 만료되는 버그가 있었다(위 2026-09-19
    밤 버그 수정 참고)."""
    naive = datetime.strptime(f"{date}T{hhmm}", "%Y-%m-%dT%H:%M").replace(tzinfo=KST)
    return naive.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

DEFAULT_SUMMARY = "제23회 포스텍-카이스트 학생대제전(POKA WAR 2026), POSTECH 개최"
DEFAULT_SOURCE_URL = "https://pokawar.postech.ac.kr/pokawar/index.do"

# 경기 제목(SCHEDULE의 title과 정확히 일치) → (한 줄 설명, 공식 경기 소개 페이지 URL).
# KAPO WAR/경기별 한줄 설명과 공식 사이트 링크 정리본.txt(2026-09-16 사용자 제공).
GAME_INFO: dict[str, tuple[str, str]] = {
    "해킹": (
        "CTF Jeopardy와 Live CTF 두 방식에서 획득한 점수를 합산",
        "https://pokawar.postech.ac.kr/pokawar/game/match-introduction.do?mode=view&articleNo=28732&article.offset=0&articleLimit=10",
    ),
    "e-Sports": (
        "League of Legends(LoL) 3판 2선승제",
        "https://pokawar.postech.ac.kr/pokawar/game/match-introduction.do?mode=view&articleNo=28728&article.offset=0&articleLimit=10",
    ),
    "AI": (
        "Mario Kart Wii(MKWii) 3판 2선승제",
        "https://pokawar.postech.ac.kr/pokawar/game/match-introduction.do?mode=view&articleNo=30130&article.offset=0&articleLimit=10",
    ),
    "축구": (
        "11 대 11 정통 필드 축구 대결",
        "https://pokawar.postech.ac.kr/pokawar/game/match-introduction.do?mode=view&articleNo=28726&article.offset=0&articleLimit=10",
    ),
    "야구": (
        "정규 이닝 야구 대결",
        "https://pokawar.postech.ac.kr/pokawar/game/match-introduction.do?mode=view&articleNo=28731&article.offset=0&articleLimit=10",
    ),
    "농구": (
        "실내 정규 농구 대결",
        "https://pokawar.postech.ac.kr/pokawar/game/match-introduction.do?mode=view&articleNo=28730&article.offset=0&articleLimit=10",
    ),
    "과학퀴즈": (
        "가위바위보 체스",
        "https://pokawar.postech.ac.kr/pokawar/game/match-introduction.do?mode=view&articleNo=28733&article.offset=0&articleLimit=10",
    ),
}

# 무대 프로그램(전야제/개막식/교류공연/폐막식) 공통 소개 링크 — 인스타그램 무대
# 시간표 게시물. KAPO WAR/부스 및 무대 인스타 링크들.txt(2026-09-16 사용자 제공).
STAGE_SOURCE_URL = "https://www.instagram.com/p/Dc55jyGmQwh/?img_index=1"
STAGE_TITLES = {"전야제", "개막식", "교류공연 및 영상제", "폐막식"}

# 학생 부스 소개 링크 — 같은 파일의 "학생 부스" 행.
BOOTH_SOURCE_URL = "https://pokawar.postech.ac.kr/pokawar/event/program-introduction.do"

# POSPLEX 앞에 몰린 이벤트 좌표. 2026-09-18 오후부터는 사용자가 현장에서 실측한
# 앞 무대/앞 광장 GPS 2개가 기준점 — **이 둘 자체는 실측 정밀 위치**지만, 같은
# 기준점을 공유하는 이벤트끼리는 여전히 핀이 안 겹치게 살짝 흩뿌린 근사치다
# (§모듈 docstring 2026-09-18 오후 정정 참고).
#
# room("앞 무대"/"앞 광장", SCHEDULE 5번째 필드)이 실제 소속 공간이라 그걸 기준으로
# 묶었다 — 개막식·교류공연·폐막식·과학퀴즈는 앞 무대, 푸드트럭·학생 부스는 앞
# 광장. 개막식·교류공연·폐막식은 진짜 같은 자리라 좌표를 아예 동일하게 둬서
# 기존 핀 겹침 클러스터링(N건 뱃지)으로 묶이고, 나머지는 서로 10~20m씩
# 떨어뜨려 각자 따로 보이게 했다.
#
# 2026-09-18 저녁 정정: 폐막식을 앞 광장으로 분리했었는데, 사용자가 다시 확인해보니
# 폐막식도 앞 무대가 맞음(개막식·교류공연과 동일 공간) — STAGE로 되돌림.
STAGE = (36.0187379, 129.3244406)  # 포스플렉스 앞 무대(실측, 2026-09-18)
PLAZA = (36.0186568, 129.3239571)  # 포스플렉스 앞 광장(실측, 2026-09-18)
POSPLEX_SCATTER: dict[str, tuple[float, float]] = {
    "개막식": STAGE,
    "교류공연 및 영상제": STAGE,
    "폐막식": STAGE,
    "과학퀴즈": (36.0188457, 129.3245961),  # 앞 무대에서 약 18m
    "푸드트럭": (36.0187466, 129.3239571),  # 앞 광장에서 약 10m
    "학생 부스": (36.0186029, 129.3240570),  # 앞 광장에서 약 12m
    # e-Sports COLOSSEUM도 같은 이유로 추가(2026-09-18 밤) — AI(14:00-15:00)와
    # e-Sports(15:00-17:30)가 같은 좌표라 핀이 겹쳐 보인다는 요청. 이 두 개는
    # POSPLEX가 아니지만 "title이 이 dict에 있으면 좌표를 덮어쓴다"는 메커니즘이
    # 장소에 상관없이 재사용 가능해서 그대로 씀.
    "AI": (36.0157349, 129.3226650),  # e-Sports COLOSSEUM 중심에서 약 8m
    "e-Sports": (36.0156451, 129.3227982),  # 반대쪽으로 약 8m
}


def _lineup(entries: list[tuple[str, str]]) -> str:
    """[(시간, 이름), ...] → "HH:MM 이름"을 한 줄씩 — 시간이 먼저 오고 줄바꿈으로
    나뉘어 있어야 프론트에서 표처럼(시간 칸 + 내용 칸) 정렬해서 보여줄 수 있다."""
    return "\n".join(f"{t} {name}" for t, name in entries)


# (제목, 날짜, 시작, 종료, 장소튜플, 세부위치, 요약(생략 시 DEFAULT_SUMMARY))
# 시간대별 세부 라인업은 KAPO WAR/카포전 무대 시간표.txt(2026-09-15/16 사용자 제공) 반영.
SCHEDULE = [
    ("전야제", "2026-09-17", "19:05", "23:00", AUDITORIUM, None, _lineup([
        ("19:05", "축사"),
        ("19:10", "선수단 소개"),
        ("20:20", "전야제 이벤트"),
        ("20:50", "CHEERO"),
        ("22:15", "BLUE PEANUTS"),
        ("22:40", "STEELER"),
    ])),
    ("개막식", "2026-09-18", "12:00", "13:40", POSPLEX, "앞 무대", _lineup([
        ("12:00", "개막식"),
        ("12:35", "응원제 (CHEERO & ELKA)"),
    ])),
    ("AI", "2026-09-18", "14:00", "15:00", ESPORTS, None, None),
    ("해킹", "2026-09-18", "14:00", "22:00", LIBRARY, None, None),
    ("e-Sports", "2026-09-18", "15:00", "17:30", ESPORTS, None, None),
    ("교류공연 및 영상제", "2026-09-18", "18:15", "20:15", POSPLEX, "앞 무대", _lineup([
        ("18:15", "영상제 1부 (PBS & VOK)"),
        ("18:30", "종강 후 티타임 (POSTECH)"),
        ("18:55", "강적 (KAIST)"),
        ("19:20", "영상제 2부 (PBS & VOK)"),
        ("19:35", "CarpeDiem (KAIST)"),
        ("20:00", "CTRL-D (POSTECH)"),
    ])),
    ("푸드트럭", "2026-09-18", "11:00", "23:00", POSPLEX, "앞 광장", None),
    ("푸드트럭", "2026-09-19", "11:00", "23:00", POSPLEX, "앞 광장", None),
    ("축구", "2026-09-18", "21:00", "23:00", FIELD, None, None),
    ("야구", "2026-09-19", "10:00", "12:30", BASEBALL, None, None),
    ("과학퀴즈", "2026-09-19", "14:00", "15:30", POSPLEX, "앞 무대", None),
    ("농구", "2026-09-19", "16:00", "18:00", GYM, None, None),
    ("폐막식", "2026-09-19", "19:00", "22:00", POSPLEX, "앞 무대", _lineup([
        ("19:00", "폐막식"),
        ("19:35", "BREMEN (POSTECH)"),
        ("20:00", "Twenties Dream (KAIST)"),
        ("20:25", "VOCES (POSTECH)"),
        ("20:45", "구토스 (KAIST)"),
        ("21:05", "P-FUNK (POSTECH)"),
        ("21:30", "연예인 공연"),
    ])),
]

# 학생 기획 부스 6개 — KAPO WAR/카포전 부스 상세 설명.txt(2026-09-15 사용자 제공).
# 마커는 안 따로 찍고(사용자 판단, 2026-09-15 저녁) "학생 부스" 마커 하나의 summary에
# 6개를 전부 담는다. 부스별 정확한 개별 좌표도 없어서(배치도 이미지는 있지만 GPS
# 기준점이 없어 지도에 옮기면 없는 정밀도를 지어내는 꼴) 어차피 개별 마커는 못 찍음 —
# OPEN_ITEMS 대운동장 추정 건과 같은 실수를 반복하지 않기 위함이기도 함.
BOOTHS = [
    ("카포LAB을 건설하LAB", "포스텍-카이스트 합동 기획 부스"),
    ("메타 카멜레온 연구소 구출 작전", "포스텍-카이스트 합동 기획 부스"),
    ("배틀 로드", "포스텍 기획 부스"),
    ("소마큐브", "포스텍 기획 부스"),
    ("납두기 햄부기", "포스텍 기획 부스"),
    ("Code K: 카포전 테러 사건", "카이스트 기획 부스"),
]
BOOTH_DAYS = [
    ("1일차", "2026-09-18", "16:30", "21:30"),
    ("2일차", "2026-09-19", "12:00", "17:00"),
]


def build_booth_summary() -> str:
    """KAPO WAR/카포전 부스 상세 설명.txt와 같은 레이아웃 — 카테고리 제목 한 줄,
    그 아래 부스 하나씩 한 줄, 그룹 사이는 빈 줄로 띄운다(2026-09-16, 폰에서
    한 줄로 길게 이어붙이면 읽기 힘들다는 피드백 반영)."""
    groups: list[tuple[str, list[str]]] = []
    for i, (name, category) in enumerate(BOOTHS, start=1):
        label = f"[{i}] {name}"
        if groups and groups[-1][0] == category:
            groups[-1][1].append(label)
        else:
            groups.append((category, [label]))
    blocks = [cat + "\n" + "\n".join(names) for cat, names in groups]
    return "\n\n".join(blocks)


def build_markers() -> list[dict]:
    now = datetime.utcnow().isoformat()
    markers = []
    for title, date, t_start, t_end, (venue_name, venue_note, lat, lng), sub, summary in SCHEDULE:
        nk = f"kapowar-2026-{date}-{title}".replace(" ", "_")
        room = sub or venue_note
        game = GAME_INFO.get(title)
        if title in POSPLEX_SCATTER:
            lat, lng = POSPLEX_SCATTER[title]
        markers.append({
            "natural_key": nk,
            "title": f"[카포전] {title}",
            "date_start": date,
            "date_end": None,
            "time_start": t_start,
            "time_end": t_end,
            "is_multiday": False,
            "building_code": None,
            "building_name": venue_name,
            "room": room,
            "location_raw": f"{venue_name}{(' · ' + room) if room else ''}",
            "location_changed": False,
            "summary": summary or (game[0] if game else DEFAULT_SUMMARY),
            "lat": lat,
            "lng": lng,
            "geocode_source": "kakao_local_20260914",
            "source_url": (
                game[1] if game
                else STAGE_SOURCE_URL if title in STAGE_TITLES
                else DEFAULT_SOURCE_URL
            ),
            # 경기는 종료 후에도 결과 태그를 계속 보여주려고 만료를 멀리 미룸(§GAME_EXPIRES_AT).
            # 그 외엔 to_utc_iso()로 실제 UTC 인스턴트 저장(§2026-09-19 밤 버그 수정).
            "expires_at": GAME_EXPIRES_AT if game else to_utc_iso(date, t_end),
            "created_at": now,
            "updated_at": now,
        })

    venue_name, _, lat, lng = POSPLEX
    lat, lng = POSPLEX_SCATTER["학생 부스"]
    booth_summary = build_booth_summary()
    for day_label, date, t_start, t_end in BOOTH_DAYS:
        nk = f"kapowar-2026-{date}-학생_부스_({day_label})"
        markers.append({
            "natural_key": nk,
            "title": f"[카포전] 학생 부스 ({day_label})",
            "date_start": date,
            "date_end": None,
            "time_start": t_start,
            "time_end": t_end,
            "is_multiday": False,
            "building_code": None,
            "building_name": venue_name,
            "room": "앞 광장",
            "location_raw": f"{venue_name} · 앞 광장",
            "location_changed": False,
            "summary": booth_summary,
            "lat": lat,
            "lng": lng,
            "geocode_source": "kakao_local_20260914",
            "source_url": BOOTH_SOURCE_URL,
            "expires_at": to_utc_iso(date, t_end),
            "created_at": now,
            "updated_at": now,
        })
    return markers


def main() -> None:
    worker_url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    secret = os.getenv("MAPIT_INGEST_SECRET", "")
    if not worker_url or not secret:
        print("MAPIT_WORKER_URL / MAPIT_INGEST_SECRET 를 .env 에 채워주세요.")
        sys.exit(1)

    markers = build_markers()
    print(f"{len(markers)}개 카포전 마커를 {worker_url}/admin/ingest 로 업로드 중...")
    resp = requests.post(
        f"{worker_url}/admin/ingest",
        json={"markers": markers},
        headers={"Authorization": f"Bearer {secret}"},
        timeout=30,
    )
    if resp.ok:
        print(f"완료: {resp.json()}")
    else:
        print(f"실패 ({resp.status_code}): {resp.text[:300]}")
        sys.exit(1)


if __name__ == "__main__":
    main()
