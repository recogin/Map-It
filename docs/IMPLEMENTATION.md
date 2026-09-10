# Map-It — 구현 문서

> 이 문서는 두 가지를 다룹니다.
>
> 1. **현재 구현** — 파이프라인 각 단계의 동작, 코드 구조, 설계 결정 (§1–3)
> 2. **이번 학기 작업 항목** — 우선순위, 마일스톤, 열린 질문 (§4–6)
>
> 프로젝트 개요는 [README.md](../README.md), 원본 기획은
> [Map-It_PRD.md](../Map-It_PRD.md), 정확도 측정 방법은
> [docs/EVALUATION.md](./EVALUATION.md)를 참고하세요.

---

## 1. 파이프라인 — 실제 동작 방식

입력 텍스트 한 덩어리가 지도 마커가 되기까지 6단계를 거칩니다. 모든 단계는
`core/schema.py`의 `Event` 모델을 주고받습니다 — 추출기가 이걸 만들고, 지오코더가
좌표 필드를 채우고, 저장소가 영속화하고, API가 직렬화합니다.

### 1-1. 크롤러 — `core/crawler.py`

| 함수 | 소스 | 인증 | 자동화 |
| --- | --- | --- | --- |
| `crawl_public_boards()` | KAIST 공개 알림 API (`kaist.ac.kr/_module/api/json.php`) | 없음 | 완전 자동 (cron 가능) |
| `crawl_portal_seminars()` | 포털 세미나/행사 캘린더 (FullCalendar) | SSO + 2FA | 반자동 — 2FA는 사람이 폰으로 승인 |
| `fetch_notice_text(url)` | 임의의 단일 공지 페이지 | 없음 | `POST /analyze`의 URL 모드에서 호출 |

**세미나 캘린더는 URL 입력으로 수집 불가.** 포털 캘린더는 개별 행사를 클릭해도
주소창 URL이 안 바뀌는 팝업 UI라, `POST /analyze`의 URL 모드로는 개별 공지를
가져올 수 없습니다. 그래서 세미나는 "미리 크롤링해서 지도에 깔아두는"
`scripts/ingest_seminars.py` 경로로만 들어옵니다. URL/텍스트 입력 모드는 사용자가
KAIST 바깥 링크(교수 개인 페이지 등)를 붙여넣는 경우와, URL이 진짜 개별 페이지인
다른 환경으로 일반화할 때를 위해 유지합니다.

크롤링 범위는 "오늘 ~ 이번 주 일요일"입니다. 이미 지나간 요일까지 긁으면
저장하자마자 TTL이 만료 처리해버리기 때문입니다.

### 1-2. 엔티티 추출기 — `core/extractor.py` (스위치) + `extractor_regex.py`

`extract_events(text, source_url=None) -> list[Event]` 하나의 계약. `EXTRACTOR_MODE`
환경변수로 `regex`(현재) / `claude`(보류) 구현체를 고릅니다.

정규식 추출기가 원문에서 뽑는 것:

- **날짜** — `2025.5.26(월)~5.27(화)`(범위, 뒤 날짜가 앞 연도 이어받음),
  `5.26-27`(day-only 범위), `5월 27일` / `5월27일`, `8 월 11일`(숫자-월 사이 공백),
  `August 24~28, 2026`(영문 월). `작성일:` / `등록일:` / `게시일:`은 행사 날짜로
  줍지 않습니다.
- **시간** — 라벨(`시간:`), 한글 범위(`오후 2시~4시`), bare 범위(`14:00-16:00`).
- **건물 코드** — `E11`, `E3-2` 같은 정식 코드. 이름과 코드가 같이 있으면
  (`중앙분석센터(W8-2)`) 코드를 우선합니다.
- **건물 이름** — `buildings.json`의 모든 이름/별칭을 정규식 alternation으로
  자동 생성해서 매칭 (하드코딩 목록 아님 — 사전에 있으면 다 잡힘).
- **호실** — `2201호`, `#1501`, `4층 1433호` 등 표기 다양성 처리.
- **제목** — `Event Title:` / `제목:` 라벨이 있으면 그 값, 없으면 URL/웹사이트
  라벨 줄을 건너뛰고 첫 실질 줄. 120자에서 단어 경계 절단.
- **장소변경 플래그** — `★장소변경★` 류 감지 시 `location_changed=True`.

`is_map_worthy()`가 지도에 올릴지 판정합니다: `has_building or (has_location and
has_event)`. **이 규칙의 알려진 약점은 §3-4와 §4-4 참고.**

### 1-3. Building Dictionary — `maps/kaist/`

- `buildings.json` (102개) — OSM Overpass에서 KAIST bbox 내 `building=*` + `name`
  태그를 통째로 받아 생성한 **파생 파일. 손으로 고치면 안 됨** (`core.geocoder
  --all`로 재생성하면 날아감).
- `building_aliases.json` — 수작업 별칭·오버라이드. **별칭의 실제 소스.**
  `manual: true` 항목은 재생성돼도 유지됩니다.
- `skipped_buildings.json` — OSM에서 이름은 찾았지만 코드가 없어 `buildings.json`에
  못 들어간 후보들. 개강 전 작업에서 이 중 행사 장소가 될 법한 7개(키움관,
  카이라운지, 벤처동 등)를 별칭으로 승격했습니다.

### 1-4. 지오코더 — `core/geocoder.py`

`resolve_building(text)` → 코드/이름/별칭 3단계 매칭 → `geocode_building_code(code)`
→ 좌표. **출입구(entrance) 노드가 있으면 우선 사용**, 없으면 건물 폴리곤의
centroid로 fallback. `geocode_source` 필드에 `osm_entrance` / `osm_centroid` /
`manual` 중 무엇으로 좌표를 얻었는지 기록합니다.

### 1-5. TTL 마커 저장소 — `core/db.py` + `core/ttl_manager.py`

- `save_event(event)` — `source_url`(있으면) 또는 `title + date_start`(없으면)를
  키로 **upsert**. 같은 공지를 여러 번 크롤링해도 마커가 중복 생성되지 않습니다.
- `get_active_markers()` — 만료 마커를 **SQL WHERE 절에서** 제외하고 반환.
  만료 기준: `date_end`(없으면 `date_start`) + `time_end`가 현재 시각을 지났는가.
  멀티데이는 기간 내내 활성, 당일 행사는 `time_end`까지 활성.
- `core/db.py`는 `DATABASE_URL` 환경변수로 SQLite ↔ PostgreSQL 전환 가능하게
  설계돼 있습니다 (§4-1에서 사용).

### 1-6. 백엔드 API — `api/main.py` (FastAPI)

| 엔드포인트 | 역할 |
| --- | --- |
| `GET /markers` | 활성 마커 전체 (`date_start`/`time_start` 순) |
| `GET /markers/search?q=` | `title`/`building_name`/`room`/`location_raw` 부분 일치 |
| `POST /analyze` | `url` 또는 `text` → 파이프라인 실행 → 저장 → 저장된 마커 반환 |
| `PATCH /markers/{id}` | 좌표를 못 찾은 마커에 사용자가 건물명/코드를 직접 입력 |

에러 코드는 "누구 책임인가"로 나눕니다: 400(요청 누락) / 422(형식은 맞으나 처리
결과 없음) / 502(외부 URL 접근 실패) / 500(서버 내부, 스택트레이스 비노출).

### 1-7. 프론트엔드 — `frontend/` (React + Vite + Kakao Maps SDK)

| 컴포넌트 | 화면 |
| --- | --- |
| `MapView.jsx` | 지도(첫 화면), 프리페치 마커, 빈 상태 카드, 에러 토스트 |
| `MarkerDetailSheet.jsx` | 마커 클릭 시 바텀시트 — 제목/장소/일시/⚠장소변경/길찾기 |
| `SearchPanel.jsx` | 검색창(300ms 디바운스) + 결과 → 클릭 시 지도 이동 + 시트 |
| `InputScreen.jsx` | "+ 공지 등록" — 텍스트/URL 입력, 좌표 실패 시 수동 위치 폼 |

Kakao SDK는 `<script autoload=false>` + `kakao.maps.load()` 패턴으로 동적 로드.
레이어 토글(FR-09)은 v2 설계에서 검색 기반 UX로 대체됐습니다 — 현재 스키마에
카테고리 필드가 없기 때문 (§4-4에서 다시 도입).

### 2. 코드 구조

```text
core/
  crawler.py          공개 게시판 API + SSO 세미나 크롤러 + 단일 URL fetch
  extractor.py        EXTRACTOR_MODE 스위치 (regex | claude)
  extractor_regex.py  정규식 기반 추출 (사용 중)
  extractor_claude.py Claude 구조화 출력 추출 (연동됨, 비활성)
  regex_utils.py      날짜/시간/건물코드/호실/제목 정규식 헬퍼
  geocoder.py         building_code → GPS (출입구 우선, centroid fallback)
  db.py               SQLAlchemy 모델 (DATABASE_URL로 SQLite/Postgres)
  ttl_manager.py      save_event() upsert, get_active_markers() TTL 필터
  schema.py           Event / EventList — 전 단계 공통 계약
  telemetry.py        파이프라인 텔레메트리 — 공지 1건 처리마다 logs/pipeline.jsonl
api/
  main.py             FastAPI 엔드포인트
scripts/
  ingest_public_boards.py  공개 게시판 크롤 → 추출 → 저장 (완전 자동화 가능)
  ingest_seminars.py       SSO 로그인 → 크롤 → 합성 텍스트 → 추출 → 저장
  debug_db.py              TTL 필터 전 markers.db 원본 진단
  telemetry_report.py      logs/pipeline.jsonl 요약 (소스별·실패·지오코딩 미스)
maps/kaist/
  buildings.json           생성 파일 — 손대지 말 것
  building_aliases.json    수작업 별칭 — 별칭의 소스
  skipped_buildings.json   코드 없어 제외된 건물 후보
tests/                      pytest 44개 (DB 격리 — conftest.py가 임시 DB로 치환)
docs/
  IMPLEMENTATION.md   (이 문서)
  EVALUATION.md       정확도 측정 방법
  PROJECT_LOG.md      Day별 상세 이력 (로컬 전용)
```

---

## 3. 핵심 설계 결정

### 3-1. 렌더링 엔진 역산 설계

`Event` 스키마(렌더링에 필요한 필드)를 먼저 정의하고, 추출기는 그 계약을 채우기만
하도록 설계했습니다. 그래서 정규식 → Claude 전환이 백엔드 나머지에 영향을 주지
않습니다.

### 3-2. 정규식은 임시 구현, 인터페이스가 최종형

Anthropic API 키를 아직 쓸 수 없어(결제 문제, 곧 해결 예정) LLM 추출 대신 정규식
추출기를 씁니다. `extractor_claude.py`를 동일 시그니처로 유지하므로 키가 생기면
`.env` 한 줄로 전환됩니다. 정규식은 제목·행정 공지 판별 등에서 LLM보다 정확도가
낮을 것으로 보고 있으며, 그래서 §4-2(측정)와 §4-3(전환)을 함께 진행합니다.

### 3-3. 주력 입력은 "미리 깔아두기", URL 입력이 아님

§1-1 참고. KAIST 소스 전체에 대해 URL 모드는 자동 수집 경로로 사실상 안 쓰입니다.
사용자에게 링크를 붙여넣게 시키지 않고, 크롤러가 미리 채웁니다.

### 3-4. `is_map_worthy()`의 약점 — 행정 공지 오탐

현재 규칙은 "본문에 건물 코드가 있으면 무조건 지도에 올림"입니다. "복학 안내",
"수강신청 관련 사항"처럼 온라인으로 처리하는 행정 공지도, 문의처 주소에 건물
코드가 있으면(`정보전자공학동(E3)`) 마커가 생성됩니다. **정규식으로는 "진짜 행사
장소 언급"과 "그냥 주소 언급"을 구분 못 합니다.** §4-3(Claude 전환) + §4-4(고정/변동
분류)에서 함께 개선합니다.

### 3-5. TTL은 조회 시점 계산, 별도 만료 잡(job) 없음

`get_active_markers()`가 매 조회마다 현재 시각 기준으로 WHERE 절 필터링을 합니다.
크론으로 도는 만료 처리기가 없어서 배포 환경이 단순해집니다.

---

## 4. 이번 학기 작업 항목

우선순위 순.

### 4-1. 배포

캠퍼스 이벤트 현장 검증(§4-6)을 하려면 공유 가능한 배포본이 필요합니다.

1. **배포 플랫폼 결정** — 후보: Render(무료 티어 Postgres 포함, 슬립 있음),
   Fly.io(무료 티어 관대, CLI 설정), 프론트=Vercel + 백엔드=별도 조합. NFR-08(비용)
   고려해 무료 티어로 시작.
2. **SQLite → PostgreSQL 전환** — `requirements.txt`에 `psycopg2-binary` 추가,
   `DATABASE_URL`을 Postgres 연결 문자열로. `core/db.py` 코드 변경 없음.
   pytest 스위트를 Postgres 연결로도 돌려서 44개 통과 확인.
3. **CORS** — `api/main.py`의 `allow_origins`에 프론트 배포 URL 추가.
4. **Kakao Developers 배포 도메인 등록** — Web 플랫폼에 배포 URL 추가 (안 하면
   `401 domain mismatched`로 지도가 안 뜸).
5. **세미나 프리페치 운영** — 2FA 때문에 완전 자동화 불가. 배포 직후엔 사람이
   주기적으로 직접 실행. 공개 게시판(`ingest_public_boards.py`)은 로그인 불필요라
   cron으로 바로 자동화.

### 4-2. 추출 정확도 측정 체계

PRD의 정확도 목표(NFR-01~03)에는 데이터셋·채점 방식이 정의돼 있지 않고, 현재
`tests/`의 44개는 회귀 검사지 정확도 측정이 아닙니다. 측정 가능한 지표로 만듭니다.

- 실제 KAIST 공지 30~50건에 대해 **필드별 정답을 라벨링**한 골드 데이터셋 구성.
- 필드별(건물코드/호실/날짜범위/시간/제목) **precision·recall·exact-match**를
  내는 채점 스크립트 (`python -m eval.run`). 부분 점수 규칙 포함.
- 정규식 기준선 수치를 측정하고, 그 결과를 근거로 NFR 목표치를 확정.
- 상세 설계는 [docs/EVALUATION.md](./EVALUATION.md). 문서(설계)가 먼저,
  스크립트 구현은 그다음.
- 파이프라인 텔레메트리(`core/telemetry.py`)가 공지 1건 처리마다
  `logs/pipeline.jsonl`에 추출 결과·지오코딩 미스·실패를 남기므로, 실사용 중
  발생하는 실패 케이스가 골드셋 후보로 자동으로 모입니다.

### 4-3. Claude 추출기 전환 (API 결제 해결 시)

- `.env`의 `ANTHROPIC_API_KEY` 채우고 `EXTRACTOR_MODE=claude`로 전환.
- §4-2 골드셋을 Claude 경로로 다시 돌려서 정규식 대비 개선폭을 수치로 산출.
- 특히: (a) 제목 추출(정규식은 라벨/첫 줄 휴리스틱이라 구조적 한계), (b) §3-4의
  "진짜 행사 장소 vs 문의처 주소" 판단.

### 4-4. 고정 정보 vs 변동 정보 분류

호실·시설 같은 고정 정보와 행사·공사 같은 변동 정보를 같은 마커 모델로 다루고
있어, TTL·필터링·오탐 처리가 뒤섞입니다.

- `Event` 스키마에 `category` / `layer` 필드 도입 (행사 · 공사 · 공지 · 시설).
- 변동 레이어(행사·공사)는 TTL 적용, 고정 레이어(시설 정보)는 만료 없음.
- §3-4의 행정 공지 오탐도 여기서 해결 — 행정 공지는 "공지" 레이어로 분류하고
  지도 마커에서 제외하거나 별도 취급.
- FR-09(레이어 토글) 재도입의 기반. 현재 검색 기반 UX 위에 카테고리 필터를 얹음.

### 4-5. 핀 겹침 처리

같은 건물의 여러 행사가 좌표가 같아 마커 1개로 합쳐지고, 뒤에 저장된 것만 보입니다.

- **1단계 (구현됨):** 좌표를 소수점 5자리로 묶어 그룹화. 1건이면 기존 마커,
  2건 이상이면 개수 뱃지 핀 하나로 표시하고, 클릭하면 바텀시트가 "이 위치의
  행사 N건" 목록으로 열림 → 항목 선택 시 상세 (`MapView.jsx`
  `groupEventsByLocation`/`renderMarkerGroups`, `MarkerDetailSheet.jsx` 목록/상세 분기).
- **2단계:** 좌표가 겹치는 마커를 지도에서 약간씩 오프셋 / 클러스터링(줌 레벨 연동).

### 4-6. 캠퍼스 이벤트 현장 검증 + 정성 설문

- 캠퍼스 이벤트 2회에서 실제 사용자에게 써보게 하고 관찰.
- **오픈엔디 정성 설문**을 사전 개발 — 4월 설문(41명)의 불편 3가지(건물 단위
  위치 모호 / 팝업·부스 위치 / 공지-지도 왕복)를 후속 질문으로 잇습니다. 실제
  사용 맥락에서 무엇이 되고 무엇이 부족한지를 파악하는 것이 목적.

### 4-7. 개인화 (후순위)

관심 카테고리/키워드 기반 마커 정렬·강조. §4-4의 카테고리 필드가 선행 조건.
계정 없이 로컬 저장으로 시작.

### 4-8. 건물 출입문 번호 데이터 (탐색)

지오코더는 이미 출입구 노드를 우선하지만 OSM 커버리지에 의존합니다. 캠퍼스
시설/안전 담당 부서에서 출입문 번호 데이터를 받을 수 있으면
`building_aliases.json` 수준의 오버라이드 레이어로 붙일 수 있습니다. 데이터 확보
가능성부터 확인.

### 4-9. 수집 소스 확대 (탐색)

- **Dooray 채널** — 세미나 캘린더에 없는 공지가 KAIST Dooray 채널로 옵니다.
  Dooray도 SSO라 직접 크롤은 어렵고, Dooray 메일을 개인 메일함으로 포워딩한 뒤
  메일함에서 읽어 기존 `extract_events()` 파이프라인에 태우는 방식을 검토합니다.
  구현 시점은 카포전 현장 검증 이후.
- **인스타그램**(FR-10) — 기술 리스크가 커 11월 이후.

---

## 5. 마일스톤 (9–12월)

수업 부담과 실데이터 디버깅 버퍼를 감안한 계획.

| 시기 | 목표 |
| --- | --- |
| **9월** | 프로젝트 소개·문서 정리, 정성 설문 개발, 배포 플랫폼 결정 + Postgres 전환, 1차 캠퍼스 이벤트 검증 |
| **10월** | 첫 배포, 2차 캠퍼스 이벤트 검증, 평가 하니스 구현 + 정규식 기준선 측정 + 목표치 확정, 핀 겹침 1단계 |
| **11월** | (결제 해결 시) Claude 전환 + 개선폭 측정, 고정/변동 레이어 모델, 개인화 착수 |
| **12월** | 두 번째 환경 실험(일반화 실증), 문서 정리, 학기말 발표·제출 |

---

## 6. 열린 질문 / 리스크

| # | 질문 | 확인 방법 |
| --- | --- | --- |
| OQ-1 | 무료 티어 배포에서 세미나 프리페치를 어떤 주기로 사람이 돌릴 것인가 | 배포 후 운영하며 결정 |
| OQ-2 | Claude API 호출 비용이 주간 공지 규모에서 얼마인가 | 결제 해결 후 실측 (§4-2 골드셋으로) |
| OQ-3 | 안전팀 출입문 데이터를 실제로 받을 수 있는가 | 담당자 문의 |
| OQ-4 | 건물 코드가 없는 장소 표현("잔디밭", "오리연못 앞")을 어떻게 처리할 것인가 | 파싱 케이스 확장 + 수동 위치 폼 |
| OQ-5 | 인스타그램 크롤링(FR-10)을 공식 API 없이 안정적으로 할 수 있는가 | 기술 실험 (11월 이후) |
