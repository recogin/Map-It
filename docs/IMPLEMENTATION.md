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

`is_map_worthy()`가 지도에 올릴지 판정합니다: `has_event and (has_building or
has_location)`. 문의처 필드(`문의:`/`연락처:`/`담당자:`)의 건물은 무시하고, 2글자
이하 약칭(`전산`/`신학` 등)은 앞뒤에 다른 글자가 없을 때만 건물로 봅니다. 공개
게시판뿐 아니라 Dooray 메일·제출 큐도 이 필터를 거칩니다(2026-10-02 — 그 전엔
게시판 200건 중 104건이 통과했고 대부분 등록금·복학 같은 행정 공지였음, 조정 후 30건). **이 규칙의 알려진 약점은 §3-4와 §4-4 참고.**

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

### 4-1. 배포 — ✅ 완료, 실사용 중

캠퍼스 이벤트 현장 검증(§4-6)을 앞당겨서 **카포전(POKA WAR 2026, 9/18~19
POSTECH 개최)**을 첫 대상으로 실제 배포까지 마쳤습니다(결과는 §4-6 참고).
행사 종료 후(2026-09-22) 카포전 전용 마커·설문 진입점을 정리하고 일반
KAIST MVP 기본 상태로 복귀했습니다. 상세 아키텍처와 체크리스트는
[docs/DEPLOYMENT.md](./DEPLOYMENT.md).

- **아키텍처:** 프론트(정적 자산) + 읽기·제보 API(Cloudflare Worker) + DB(D1,
  SQLite 호환)로 라이브 운영 중. 크롤러는 SSO 2FA라 서버에서 상시 실행이
  안 되므로, FastAPI + 정규식 파이프라인은 로컬 "수집 도구"로 남기고 완성된
  마커만 D1으로 push하는 구조입니다(단발성 이벤트 데이터 push 스크립트
  예시는 `archive/events/push_kapo_venues.py` 참고 — 재사용 가능한 템플릿).
  이 결정으로 PostgreSQL 전환은 불필요해졌습니다 — D1이 이미 영구
  저장소입니다.
- **현장 스코프(카포전 기간 중):** 공지 입력(`POST /analyze`)은 배포
  환경에 없고, 사전 수집·검증한 경기·부스·공연 일정만 올렸습니다. 현장
  쓰기는 사용자 제보(종료/장소변경, `POST /markers/{id}/report`) + 의견
  보내기(`POST /feedback`) — 둘 다 관리자 페이지(`GET /admin`)에서 실시간
  확인·정리 가능하고, 경기 결과(카이스트/포스텍 승) 입력도 여기서
  했습니다. 이 기능들은 도메인 무관 코어 로직이라 다음 이벤트에도 그대로
  재사용됩니다 — 현재는 활성 마커가 없는 빈 지도 상태(KAIST MVP 기본값).
- **Kakao Developers** Web 플랫폼에 배포 도메인 등록 완료.
- 라이브: `https://mapit.dlszing13.workers.dev`

### 4-1a. 백오피스/범용성 아키텍처 — 3주차 교수 피드백 반영

3주차 수업에서 두 가지 구조적 지적이 있었습니다: ① "카포전 중심으로 정규화돼
있어 이벤트 앱처럼 보일 위험 — 범용성 레이어를 시스템적으로 설계할 것", ②
"운영 주체가 추가 입력하는 부분을 기본 베이스와 운영 레이어로 분리하는
백오피스 설계가 필요."

**② 베이스/운영 레이어 분리는 이미 구현돼 있습니다.** 스케줄 데이터
(제목·시간·장소·설명 — 카포전 때는 `archive/events/push_kapo_venues.py`로
재업로드했습니다)와
현장 운영 데이터(제보·경기 결과·장소변경 — 관리자 페이지에서만 입력)를
D1 컬럼 단위로 분리하고, 스케줄 재업로드 시 운영 데이터가 덮어써지지 않게
`MARKER_COLS` upsert 대상에서 `result`를 의도적으로 제외했습니다
(`deploy/worker/src/index.js`). 즉 "베이스 레이어"는 스크립트로, "운영
레이어"는 웹 UI(`GET /admin`)로 완전히 분리된 두 개의 쓰기 경로입니다.

**① 범용성 레이어는 부분적으로만 갖춰져 있고, 이번 학기 핵심 리팩터
대상입니다.** 원래 KAIST용으로 설계한 `core/`(정규식/지오코더/TTL 엔진,
범용) + `maps/<campus>/`(캠퍼스별 Building Dictionary) 구조 자체는 이미
일반화돼 있는데, **카포전은 시간에 쫓겨 이 패턴을 안 따르고
손 큐레이션 스크립트(현재 `archive/events/push_kapo_venues.py`)로 우회**했습니다 —
그래서 지금 배포판만 보면 "카포전 전용 앱"처럼 보이는 게 사실입니다. 다음
학기 방향: 카포전 스크립트의 구조(장소 상수 + 일정 리스트 + 카테고리별 링크
딕셔너리)를 `maps/<event>/config.yaml` 같은 **선언적 설정 파일**로 승격하고,
`core.geocoder --all` 같은 범용 명령으로 새 이벤트/캠퍼스를 온보딩할 수
있게 만드는 것 — 지금의 "코드로 짠 하나의 배포"에서 "설정으로 새 인스턴스를
찍어내는 플랫폼"으로 옮기는 게 목표입니다. 이슈 #16(타 캠퍼스 확장)에서
계속 추적.

**실증 계획 확정(6주차, 2026-10-07):** FR-16을 Won't→Could로 재분류하고, 이
가설을 실제로 검증할 두 현장을 확정했습니다 — **STadium**(POSTECH, 11/14 토,
과기원 연합 행사)과 **충남대**(10월 말~11월 초, 현지 친구가 현장 검증 협조).
충남대는 KAIST와 무관한 학교라 "Building Dictionary만 추가해서 코어 무수정"
주장(NFR-05)의 실질적 테스트베드입니다. 다음 주부터 2주 시험 기간이라 10월
중 신규 착수는 없고, 시험 끝난 뒤 두 현장에 맞춰 `maps/<env>/`를 준비합니다.

**NFR-05 실증 전 선행 작업 완료(2026-10-10~11):** `docs/OPERATOR_ONBOARDING.md`를
쓰면서 "다중 캠퍼스를 실제로 올리면 막히는 지점"이 코드로 드러나서, 메모만 남기지
않고 바로 풀었습니다 — ① `markers.environment`(캠퍼스 칸) 추가(백엔드, 기본값
`kaist`, API `?environment=` 필터, 하위 호환), ② `core/geocoder.py`의
`maps/kaist/` 경로 하드코딩을 `.env`의 `MAPIT_ENV`로 바꿔 캠퍼스별
`maps/<env>/`를 고르게 함(자동화), ③ 로컬 `MarkerRecord`·`markers.db`도 캠퍼스별
분리. 상세: `docs/PROJECT_LOG.md` §26~28. 남은 건 원격 D1 배포와 프론트의
`?environment=` 사용(여러 캠퍼스 동시 운영 시점에 필요) — STadium·충남대 각각
단독 기간에만 운영하면 지금 상태로도 충분합니다.

**성능/운영 사전 점검** (3주차 피드백 "사용자 증가 시 문제 가능성 확인"):
카포전 트래픽 규모에서 Cloudflare 무료 티어로 충분한지 확인했습니다 —
지도 화면이 45초 폴링(`GET /markers`)이라 계속 켜둔 사용자 1명당 하루
최대 ~1,900회 요청. 카포전 이틀간 동시 사용자가 수백 명 수준이어도
Workers 무료 티어(일 10만 요청) 안에서 여유 있게 처리됩니다. D1도 마커
15개·제보/의견 수백 건 규모라 무료 티어 용량에 크게 못 미침 — 이번 규모에서
운영 이슈는 없다고 판단했고, "다음 학기 KAIST 전체로 확장했을 때"는 별도로
재검토가 필요합니다(이슈 #13 geocoding fallback과 같은 결의 이슈).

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

**방향 정정(2026-09-30):** 결제 문제가 아직 안 풀려서 여전히 미착수지만,
해결되더라도 전부(`EXTRACTOR_MODE=claude`로 완전 전환)가 아니라 **정규식이
실패한 메일만 Claude로 재시도하는 fallback 방식**으로 갈 계획 — 비용을 실패
건수만큼만 쓰기 위함. 정규식 성공 건은 그대로 두고, 실패 건(현재 Gmail 라벨
`mapit-failed`로 분리되고 있음, §4-9-1)만 Claude 경로로 넘기는 구조. 아직
구현 전 — `extractor.py`의 모드 스위치를 "regex 우선, 실패 시 claude
fallback"으로 확장하는 작업이 필요(현재는 regex/claude 둘 중 하나 고정).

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
- **2단계 (부분 구현됨):** 겹친 마커가 전부 같은 카테고리(종목 필터 기준)면
  숫자 뱃지 대신 그 카테고리 아이콘으로 대표 표시(카포전 개막식/교류공연/폐막식
  클러스터에서 검증됨). 좌표가 정말 같은 지점(예: POSPLEX 앞 광장처럼 여러
  행사가 물리적으로 같은 곳에서 열리는 경우)은 시각적으로 약간 오프셋해서
  펼치는 것도 카포전 데이터에 적용 — 단, 이건 지도 데이터 자체를 살짝 흩뿌리는
  방식이라 **일반화된 알고리즘(줌 레벨 연동 등)으로는 아직 미구현**, 케이스별
  수작업입니다.

### 4-6. 캠퍼스 이벤트 현장 검증 + 정성 설문 — 완료 (카포전)

- **첫 현장 검증 대상을 카포전(2026-09-17 전야제~09-19)으로 확정**하고
  §4-1의 실배포를 앞당겼습니다.
- **3주차 교수 피드백("임의 문항만 늘리면 표준화가 어려우니 SUS·NASA-TLX 같은
  검증된 설문 뼈대를 근거와 함께 쓰라")을 반영**해 애초 계획했던 스크리너·
  과제관찰형 모더레이티드 인터뷰 대신, 표준화 척도 기반 셀프서브 설문으로
  전환했습니다: **System Usability Scale(Brooke, 1996, 10문항)** +
  **Raw NASA-TLX(Hart & Staveland, 1988; Hart, 2006, 6개 하위척도)**. 두 도구
  모두 원문 문항의 순서·극성·정의를 유지한 채 번역해 사용했고, 출처·번역·
  채점법 근거는 전부 `docs/SURVEY_INSTRUMENT.md`에 정리해 IRB·보고서에 인용
  가능하게 해뒀습니다.
- **`/survey` 페이지로 배포 완료** — 방문자 전원이 같은 단일 경로로 소속
  선택(세그멘테이션용) → SUS 10문항 → Raw TLX 6문항 → 자유 코멘트를 응답.
  지도 화면 하단 플로팅 배너("설문 참여하고 카포전 즐기기")로 유도하고,
  홍보는 별도 채널(에브리타임 등)에 공용 문구로 게시. 8~12명 대상 모더레이티드
  인터뷰 계획은 폐기 — 익명 방문자 전원 대상 셀프서브가 표본 확보에 더 유리하고
  표준 척도 채점과도 잘 맞는다고 판단했습니다. 운영 세부(문항 스펙·홍보
  문구·타임라인)는 `docs/FIELD_SURVEY.md`.
- **오픈엔디 정성 데이터**는 설문 자유 코멘트란 + (필요 시) 잘 아는 소수 인원
  대상 심화 인터뷰로 보완 — 4월 설문(41명)의 불편 3가지(건물 단위 위치 모호 /
  팝업·부스 위치 / 공지-지도 왕복)를 후속 질문 소재로 씁니다.
- 현장 운영을 위해 관리자 페이지·제보 기능(§4-1)을 먼저 구축 — 설문과 별개로,
  현장에서 발생하는 데이터 오류(부스 조기 종료, 장소 변경)를 실시간으로
  반영/정리할 수 있어야 검증 자체가 의미 있기 때문입니다. SUS/TLX 응답과
  평균 점수도 같은 관리자 페이지에서 실시간 확인됩니다.
- **결과(2026-09-22 집계):** 응답 5건 — 평균 SUS **82.0점**(문헌 평균
  벤치마크 68점 대비 상회), 평균 Raw TLX **36.3점**(100점 만점, 낮을수록
  부담 적음). 목표했던 것보다 표본이 적게 모여 통계적으로 일반화하기엔
  부족한 규모입니다 — 벤치마크 대비 상회한다는 점은 참고 지표로만 씁니다.
  원본 응답(자유 코멘트 포함)은 로컬에 CSV로 백업해 분석 원자재로 보관
  중입니다(개인 코멘트 포함 데이터라 레포에는 올리지 않음).
- **행사 종료 후 정리(2026-09-22~23):** 카포전용 마커 15건을 D1에서
  삭제하고, `/survey` 배너·진입점을 프론트에서 정리해 KAIST MVP 기본
  상태로 복귀했습니다. `push_kapo_venues.py`는 삭제하지 않고
  `archive/events/`로 옮겨서, 다음 캠퍼스 이벤트 현장 검증(§4-6 목표였던
  2회차) 때 참고 템플릿으로 재사용할
  계획입니다.

### 4-7. 개인화 (후순위)

관심 카테고리/키워드 기반 마커 정렬·강조. §4-4의 카테고리 필드가 선행 조건.
계정 없이 로컬 저장으로 시작.

### 4-8. 건물 출입문 번호 데이터 (탐색)

지오코더는 이미 출입구 노드를 우선하지만 OSM 커버리지에 의존합니다. 캠퍼스
시설/안전 담당 부서에서 출입문 번호 데이터를 받을 수 있으면
`building_aliases.json` 수준의 오버라이드 레이어로 붙일 수 있습니다. 데이터 확보
가능성부터 확인.

### 4-9. 수집 소스 확대 (탐색)

- **Dooray 메일 수집** — 세미나 캘린더에 없는 공지가 KAIST Dooray 메일로 옵니다.
  Dooray는 SSO라 직접 크롤이 어렵습니다. 재학생 계정은 IMAP이 차단돼 있고, 공식
  API에는 메일 조회 endpoint가 없습니다(2026-09-24 조사). 메일별 "분류 규칙"의
  외부 전달 액션도 내부 메일만 허용됩니다(2026-09-29 확인, 스크린샷 근거). 대신
  **계정 단위 "메일전달" 설정**(조건 없이 전체 전달 + 메일 인증)이 있어, 이걸로
  Map-It 전용 Gmail 계정에 모든 Dooray 메일을 보내고 **필터링은 Gmail 쪽에서
  전담**합니다. 상세는 아래 §4-9-1. GitHub 이슈 #14.
- **인스타그램**(FR-10) — 기술 리스크가 커 11월 이후.

#### 4-9-1. Dooray 메일 → Gmail 파이프라인

```text
Dooray 메일 ─(전체 자동 전달, 메일 인증)─▶ mapit 전용 Gmail ─(필터)─▶ 라벨 "mapit"
                                                                        │
                      scripts/ingest_dooray.py (GitHub Actions, 매시 자동 실행)
                                                                        │
    IMAP 조회 → 본문 정리 → extract_events() → save_event() → markers.db(임시)
                                                                        │
                                        scripts/push_to_d1.py ─▶ Worker/D1 ─▶ 지도
```

**단계 4 — 무인 자동화 (2026-09-30, `.github/workflows/ingest.yml`).** GitHub
Actions cron(매시 17분 — 정각은 실행 누락이 잦아 피함)이 `ingest_dooray` → `push_to_d1`을 순서대로 실행합니다.
러너가 매 실행마다 새로 뜨는 일회용 환경이라 `markers.db`는 영속화하지 않고
매번 새로 만듭니다 — 중복 처리 방지는 Gmail 라벨(`mapit-done`/`mapit-failed`)이,
중복 마커 방지는 D1의 `natural_key` upsert가 이미 담당하고 있어서 로컬 DB
파일 자체를 러너 간에 유지할 필요가 없습니다. 실패하면 Slack Incoming
Webhook으로 알림(`if: failure()`). GitHub Actions Secrets(`GMAIL_USER`,
`GMAIL_APP_PASSWORD`, `MAPIT_WORKER_URL`, `MAPIT_INGEST_SECRET`,
`SLACK_WEBHOOK_URL`) 등록 전까지는 스케줄이 있어도 매번 실패합니다 —
등록·수동 테스트 절차는 `docs/OPEN_ITEMS.md` §9 체크리스트.

**단계 1 — 사전 설정 (사람이 1회).** Dooray 쪽엔 조건을 못 걸므로, 걸러내기는
두 겹입니다.

1. *Dooray 메일전달* (조건 없음, 전체 전달) — 톱니(환경설정) → 설정 → **메일** →
   **메일전달** → Map-It 전용 Gmail 주소 입력 → 추가 → (선택) "사본 저장" 체크
   → 학교 메일로 온 인증번호 확인 후 입력 → 완료. 이 메뉴는 메일별 "분류
   규칙"과 다른 별도 계정 설정이라 외부 주소가 됩니다. **KAIST 테넌트에서 실제로
   동작 확인함(2026-09-30).**
2. *Gmail 필터* — 1차 키워드 필터(2차는 코드, 아래 3번). 제목/본문에 아래 키워드 포함 시
   라벨을 붙이고 받은편지함을 건너뜁니다(실제 라벨명은 `mapit`으로 만듦,
   2026-09-30). "포함 AND NOT 제외"는 검색어 필드에 `-단어`를 같이 적으면
   되므로(Gmail 검색 연산자), 필터 하나로 처리:

   현재 필터(2026-10-02 기준, 사용자 확인):

   ```text
   일치: (세미나 OR 특강 OR 강연 OR 설명회 OR 행사 OR 워크숍 OR 채용 OR 박람회 OR 공연 OR 축제 OR 대회 OR 오리엔테이션 OR 모집 OR 심포지엄) -{추첨 or 멤버십 or "신규 회원" or webzine or 개정 or 실내소독 or 휴무 or 소식지 or "흉부 X-ray" or 뉴스레터 or "Frontier Letter" or NEWSLETTER or 수요조사}
   ```

   - 포함: 세미나, 특강, 강연, 설명회, 행사, 워크숍, 채용, 박람회, 공연, 축제, 대회, 오리엔테이션, 모집, 심포지엄
   - 제외: 추첨, 멤버십, "신규 회원", webzine, 개정, 실내소독, 휴무 (2026-09-30) + 소식지, "흉부 X-ray", 뉴스레터, "Frontier Letter", NEWSLETTER, 수요조사 (~10-02)
   - **코드 필터(`is_map_worthy()` 행사 신호)와의 차이** — 로직 검수 시 참고:
     "채용"·"모집"은 Gmail에선 통과하지만 코드에선 행사 신호가 아님(채용 공고·
     모집 공고는 장소 있는 행사가 아니라서 의도적으로 뺌, "채용설명회"는
     "설명회"로 잡힘). "오리엔테이션"은 2026-10-02 코드에도 추가. 같은 행사의
     후속 메일(Q&A 접수 안내 등)은 필터로 못 거르고, 코드의 중복 검사
     (`find_duplicate()`, 날짜 같고 제목에 4글자+ 단어 공유 → `mapit-dup` 라벨 +
     Slack)가 거름.
   - **"모집"은 include에도 있어서** "신규 회원 모집"류를 "모집" 자체로는 못 거름 — 더 구체적인 문구("신규 회원", "추첨")로 제외.
   - **"행사"가 "대행사" 같은 무관한 단어에도 부분 매치됨** — Gmail의 한글 검색이
     단어 경계가 아니라 부분 문자열 기준으로 걸리는 걸로 보임(공백 없는 한글
     특성상). 짧고 일반적인 키워드일수록 이런 오탐이 계속 나올 것으로 예상 —
     발견할 때마다 제외어 추가하는 방식으로 대응(코드 쪽 정규식 패턴 계속
     패치해온 것과 같은 패턴, 별도 분류기 등은 지금 규모에 과함).
3. *코드* — `is_map_worthy()`와 추출 실패 처리(아래)가 마지막으로 거릅니다.

**Gmail 계정은 개인 계정과 분리** — 전체 무조건 전달이라 개인 메일·행정 메일도
같이 들어오므로, Map-It 전용 Gmail 계정을 새로 만들어 격리합니다(2026-09-29
결정). 2단계 인증을 켜고 앱 비밀번호를 발급해 `.env`에 `GMAIL_USER`,
`GMAIL_APP_PASSWORD`로 둡니다(레포에 커밋하지 않음, 전용 계정 자격증명이라도
동일).

**범위(known limitation, 2026-09-29).** 이 파이프라인은 "내 Dooray 수신함에 오는
메일"만 다룹니다. 확인된 수신 범위(대상별 발송 리스트, 소속에 따라 갈림):

1. 학생 전체
2. 학생(학부, 내국인)
3. 융합인재학부 재학생
4. 바이오및뇌공학과 부전공
5. 뇌인지과학과 부전공

내가 구독하지 않은 리스트(다른 전공·부전공 대상 공지)는 이 계정에 아예 안 오므로
필터로 해결 불가 — 소스 자체가 없는 문제입니다. 지금은 이 범위로 진행하고,
확장이 필요해지면 **다른 학생이 자기 Dooray → 같은 mapit 전용 Gmail(또는 각자
Gmail)로 같은 방식을 반복**하는 걸로 늡니다(공용 수집 시스템 새로 설계 안 함).

**Gmail API로 자동 수집 — 가능함, 지금은 IMAP으로 충분.** 포워딩된 메일은 일반
Gmail 계정에 그냥 쌓이므로 Gmail API든 IMAP이든 둘 다 프로그램으로 읽을 수
있습니다. IMAP(`imaplib`, 표준 라이브러리, 앱 비밀번호 인증)을 택한 이유는
Gmail API가 OAuth2 앱 등록·토큰 갱신·`google-api-python-client` 의존성 추가가
필요해 지금 규모엔 과합니다. IMAP이 막히거나(조직 정책 변경 등) OAuth가 꼭
필요해지면 그때 Gmail API로 바꿉니다.

**단계 2 — 수집.** `ingest_dooray.py`가 `imap.gmail.com:993`에 접속해
`label:mapit -label:mapit-done -label:mapit-failed`를 검색합니다(`X-GM-RAW`). 처리한 메일엔
`mapit-done`, 추출 실패 메일엔 `mapit-failed` 라벨을 붙입니다. 별도 상태 저장
없이 중복 처리와 무한 재시도를 막는 방식입니다. **주의:** Gmail 필터의
"받은편지함 건너뛰기"가 매칭 메일을 INBOX 밖(전체보관함)으로 옮기므로, IMAP
접속 시 INBOX가 아니라 전체보관함을 선택해야 합니다(RFC 6154 `\All` 플래그로
로케일 무관하게 찾음 — 한국어 Gmail은 폴더명이 Modified UTF-7로 인코딩돼
고정 문자열을 못 씀). 처음 INBOX만 보게 짰다가 실데이터로 0건이 나와서
발견·수정함(2026-09-30).

**검증 결과(2026-09-30, 실제 Dooray→Gmail 전달 메일로 첫 실행).** 6건 매칭,
3건 저장, 3건 추출 실패. 실패 3건 중 2건은 실제로 날짜·장소 정보가 부족한
메일이라 실패가 맞음. 나머지 1건("PIM반도체설계연구센터" 세미나)은 날짜·
장소가 본문에 멀쩡히 있었는데도 실패했음 — **원인 확인·수정함(2026-09-30)**:
HTML에서 기계적으로 만든 `text/plain` 파트가 "2026년&nbsp;10월&nbsp;16일"처럼
`&nbsp;`를 실제 공백으로 안 바꾸고 리터럴 텍스트로 남겨서, 숫자 사이에 진짜
공백 대신 6글자가 끼어 날짜 정규식이 못 잡았음(시각·건물코드는 콜론·괄호로
끊겨서 우연히 영향 안 받아 정상 추출됐던 것). `_extract_body()`가 반환하는
본문에 `html.unescape()`를 걸어서 해결 — HTML 파트는 BeautifulSoup이 이미
엔티티를 풀어주므로 영향 없고, 순수 텍스트에 걸어도 엔티티가 없으면 그대로라
안전함. 저장된 3건 중 "동문초청워크숍 안내 ... 오후4시"가 `time_start='04:00'
time_end='08:00'`으로 잘못 파싱됨. **원인 확인·수정함(2026-09-30)** — 한글
오전/오후 패턴 자체는 문제없었고, 실제 원인은 본문의 "일시: ... 4:00~8:00 PM"을
AM/PM 인식 없이 라벨 없는 24시간제 범위로 잘못 매치한 것. `core/regex_utils.py`
에 영문 AM/PM 지원 추가로 해결 — 상세는 `docs/OPEN_ITEMS.md` §1.

이 실행에서 `is_map_worthy()` 오탐(§1 "행정 공지 오탐")도 실제로 재현됨 —
Gmail 필터 적용 전 실행에서 "KAISTian Webzine" 뉴스레터가 본문에 우연히
언급된 건물코드(N14)로 마커 생성(id=14). 필터로 이제 Webzine은 안 들어오지만,
생긴 마커는 수동 삭제함(2026-09-30).

**과거 메일 수동 전달 검증하다 발견한 버그 2건(2026-09-30, 수정 완료).**
Dooray 메일전달은 신규 메일에만 적용돼 과거 메일은 소급 안 됨 — 사람이
Dooray 웹메일에서 직접 "전달" 눌러 옮기는 방식으로 메꾸는 중, 그 과정에서:

1. **Dooray 수동 전달 헤더가 안 걸러짐** — Gmail 자체 전달은 "Forwarded
   message" 형식이지만 Dooray 웹메일 "전달" 버튼은 "-----Original
   Message-----From: ...Sent: 2026-09-28...Subject: ..." 식으로 From/Sent/To/
   Subject가 줄바꿈 없이 한 줄로 뭉쳐 나옴(HTML→텍스트 변환 과정에서 그렇게
   됨). 기존 정규식이 "Forwarded message"/"전달된 메시지"만 찾아서 이 헤더를
   못 걸렀고, 그 안의 `Sent:` 날짜가 실제 행사 날짜로 잘못 추출됨(예: Stem
   Cell Symposium이 10/29~30인데 전달 시각인 9/28로 저장). `_FORWARD_HEADER_RE`
   에 "original message"/"원본 메시지"/"원본 메일" 추가해서 해결.
2. **`mapit-done`/`mapit-failed` 라벨이 전혀 안 붙던 버그** — `search()`/
   `fetch()`는 시퀀스 번호를 쓰는데 라벨 붙이는 `STORE`는 `imap.uid(...)`로
   호출해서 그 시퀀스 번호를 UID인 것처럼 넘기고 있었음 — 조용히 실패해서
   에러도 안 남고, 스케줄러가 10분마다 **같은 메일을 계속 재처리**하고
   있었음(`save_event()`가 `(title, date_start)`로 upsert해서 중복 행은 안
   생겼지만 불필요한 재처리가 계속 쌓임). `search()`/`fetch()`도 `imap.uid()`
   로 통일해서 끝까지 같은 값을 쓰게 고침. 겸사겸사 `SEARCH_QUERY`가
   `-label:mapit-failed`를 안 뺀 것도 같이 발견·수정 — 안 그러면 추출
   실패한 메일도 매번 무한 재시도됨.

두 버그 다 고친 뒤 그날 만든 마커 7건(id 15~21)을 지우고 재수집함 — 날짜
필드가 바뀌면 `(title, date_start)` upsert 키가 안 맞아서 새로 고친 코드로
다시 돌려도 기존 잘못된 행이 안 지워지고 새 행만 늘기 때문.

**단계 3 — 본문 정리.** `email` 표준 라이브러리로 파싱하고 `text/plain`을 우선
씁니다(없으면 HTML→텍스트). 포워딩 헤더, 인용 답장, 서명, 푸터를 제거하고
`Fwd:`·`[Dooray]` 같은 제목 접두어를 뗍니다. 합성 텍스트는 기존 소스와 같은
`f"{subject}\n{body}"` 형태입니다.

**단계 4 — 추출·저장.** 기존 코드를 재사용합니다: `extract_events()` →
`save_event()` → `record_extraction("ingest_dooray", ...)`.
`ingest_public_boards.ingest_board_candidates()`처럼 IMAP 접속과 처리를 분리해
`ingest_mail_candidates(list[dict])`만 단위 테스트합니다. `source_url`은 본문의
Dooray 링크, 없으면 `Message-ID` 기반 값을 써서 upsert 키로 삼습니다.

**단계 5 — 반영·테스트.** `push_to_d1`로 D1에 올립니다(`natural_key` upsert라
중복 없음). 처음엔 수동 실행, 안정되면 작업 스케줄러로 자동화합니다. 실제 포워딩
메일 2~3건을 마스킹해 `tests/fixtures/*.eml`로 두고 본문 정리와
`ingest_mail_candidates()`를 pytest로 검증합니다.

**단계 6 — 로컬 만료 마커 정리(`purge_expired_markers`, 2026-09-30 추가).**
`get_active_markers()`는 조회 시점에 만료된 마커를 걸러내기만 하고 행을 안
지우므로 `markers.db`가 무한히 쌓입니다. `core/ttl_manager.purge_expired_markers()`
가 만료 후 `PURGE_GRACE_DAYS`(기본 5일) 지난 행을 물리적으로 삭제합니다 —
`python -m scripts.debug_db --purge`로 실행. 5일 유예는 "방금 끝난 행사가 왜
없어졌지"를 확인할 여유를 두려는 것(D1은 3일 유예 — 배포판이 사용자에게 더
빨리 노출되니 로컬보다 짧게, 백엔드 세션 담당). **로컬 `markers.db` 전용**이고
배포된 D1 쪽 정리(Worker cron 등)는 이 스크립트가 안 건드립니다.

**단계 7 — 중복/실패 알림(2026-10-02).** 후속 메일(리마인드·설문·Q&A 사전접수
등)이 날짜·장소를 다시 완전히 적어서 보내면, §4-11에서 추가한 "장소 없으면
반환 []" 가드로는 못 거르고 추출은 성공합니다 — 이 경우를 위한 별도 장치:

- **중복 의심 감지** — `find_duplicate(event, existing)`가 같은 `date_start`에
  제목 토큰(4글자 이상, 조사·불용어류 제외)이 겹치는 기존 마커가 있으면 그걸
  반환합니다. 걸리면 **자동 병합은 안 하고** Gmail 라벨 `mapit-dup`만 붙이고
  건너뜁니다 — `building_code`까지 요구하지 않고 제목+날짜만 보는 이유는,
  후속 메일이 장소를 다르게 표현하거나(예: "같은 장소" 같은 대명사) 아예
  건물코드 인식이 또 실패할 수 있어서입니다. 대신 같은 날 같은 시리즈의
  다른 회차("[양자대학원 세미나] A" / "B")도 걸릴 수 있다는 트레이드오프를
  감수하고, **사람이 Slack 알림을 보고 판단**하게 합니다 — `existing`은
  로컬 DB뿐 아니라 배포 D1(`GET /markers`)도 같이 조회합니다(CI 러너는
  `markers.db`가 매 실행마다 새로 생겨서 로컬만 보면 의미가 없음).
  `building_code`+`date_start`만으로 자동 병합하는 방식은 같은 건물·같은
  날짜의 서로 다른 진짜 행사를 잘못 합칠 위험이 있어 보류했습니다(§4-11 "자동화를
  위해 필요한 작업" 참고) — 제목 토큰 겹침을 요구하는 지금 방식이 그 위험을
  줄이면서도 사람 확인을 요구해 더 안전합니다.
- **마커 미생성 Slack 알림** — `is_map_worthy()` 탈락이든 `extract_events()`
  빈 리스트(날짜/장소 부족)든, 마커가 안 만들어진 메일은 사유와 함께
  `core.notify.notify_slack()`으로 전송됩니다(실행마다 한 번, 실패 건수만큼
  모아서). CI 콘솔은 사람이 실시간으로 안 보기 때문에, id=293처럼 조용히
  빠지는 메일이 있는지 알 수 있게 하려는 목적(사용자 요청, 2026-10-02).
  `core/notify.py`로 분리된 `notify_slack()`을 재사용 — 원래
  `core/crawler.py`에만 있던 걸(포털 로그인 2단계 인증 번호 전송용) 공유
  모듈로 뺐습니다.

**열린 결정.**

- 공개 범위: Dooray 공지는 학내용일 수 있어, 공개 지도에 올려도 되는 채널만
  전달 조건에 포함해야 합니다. 담당자 확인 필요.
- 메일은 인사말 위주라 정규식 제목·위치 추출이 깨지기 쉽습니다(Claude 전환 전 한계).

### 4-10. 사용자 제출 큐 — `POST /analyze` 복구 (2026-09-30 착수)

**배경.** 5주차 교수 피드백에서 "Map-it의 본래 목적은 구조화되지 않은 텍스트
정보를 입력받아 지도에 시각화하는 것"이라는 지적을 받았는데, 정작 라이브
배포판에는 이 기능(로컬 FastAPI의 `POST /analyze`)이 없습니다 — 배포 당시
Worker에 미구현 상태로 남겨두고 프론트 입력 화면도 숨겨뒀던 것(`VITE_ENABLE_INPUT=false`).
최우선으로 복구합니다. 제품 관점 의사결정(제출 큐 방식 채택, SNS 로그인
기각 이유)은 `Map-It_PRD.md` §4.2 참고 — 여기는 기술 구현만 다룹니다.

```text
사용자(프론트 폼) ─(text/url/email)─▶ POST /submissions ─▶ D1 submissions(pending)
                                                                        │
                      scripts/process_submissions.py (GitHub Actions, 매시, 기존 ingest.yml에 체이닝)
                                                                        │
    GET /admin/submissions/pending → extract_events() → markers.db(임시) → push_to_d1.py ─▶ D1 ─▶ 지도
                                                                        │
                          POST /admin/submissions/:id/result (done/failed) + 이메일(있으면) 발송
```

**D1 스키마 — `submissions` 테이블(신규).**

```sql
CREATE TABLE submissions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  token        TEXT NOT NULL UNIQUE,  -- 조회용 랜덤 키(아이디 추측 방지)
  text         TEXT,
  url          TEXT,
  email        TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',  -- pending | done | failed
  result       TEXT,       -- done이면 반영된 제목(들), failed면 실패 사유
  client_hash  TEXT,
  created_at   TEXT NOT NULL,
  processed_at TEXT
);
```

**Worker 엔드포인트(신규).**

- `POST /submissions` — 공개(인증 불필요). `{ text?, url?, email? }`,
  text/url 중 하나 필수. 랜덤 토큰 생성해 저장, `{ token }` 반환.
- `GET /submissions/:token` — 공개. `{ status, result, created_at }` 반환.
  토큰이 32자리 랜덤 hex라 추측으로 남의 제출을 들여다볼 수 없음(기존
  `client_hash` 익명 패턴과 동일 사상).
- `GET /admin/submissions/pending` — Bearer. 대기 중인 제출 목록(오래된
  순, 최대 50건).
- `GET /admin/submissions` — Bearer. 최근 제출 전체(상태 무관) — admin
  페이지에서 큐 상태 모니터링용.
- `POST /admin/submissions/:id/result` — Bearer. `{ status, result }`로
  처리 결과 반영.

**`scripts/process_submissions.py`(신규) — `ingest_dooray.py`와 같은
패턴.** 대기 중인 제출을 가져와 `core.extractor.extract_events()`로
처리(URL만 있으면 `core.crawler.fetch_notice_text()`로 먼저 본문 확보),
성공하면 `core.ttl_manager.save_event()`로 로컬 임시 DB에 저장 후
`scripts/push_to_d1.py`를 그대로 재사용해 D1에 반영합니다 — natural_key
계산·직렬화 로직을 새로 만들지 않고 기존 걸 그대로 씁니다. 처리 결과를
Worker에 보고하고, 이메일이 있으면 Gmail SMTP(앱 비밀번호, `ingest_dooray.py`
와 같은 계정 재사용 — OAuth 불필요)로 완료/실패 메일을 보냅니다.

**GitHub Actions — 기존 `ingest.yml`에 스텝만 추가.** 별도 워크플로를
새로 만들지 않고, 매시 도는 Dooray 수집 작업 뒤에
`python -m scripts.process_submissions`를 이어 실행합니다 — 사용자가
"검증이 반영 속도보다 중요하다"고 판단해서 Dooray와 같은 주기(최대 1시간
지연)로 충분하다고 봄. 실패 시 Slack 알림도 기존 `if: failure()` 블록을
그대로 공유합니다.

**캘린더 연동 — 백엔드 작업 없음.** "구글 캘린더에 추가" 버튼은
`https://calendar.google.com/calendar/render?action=TEMPLATE&...` 형태
URL만 있으면 되는 순수 프론트엔드 기능이라, `GET /markers`가 이미 내려주는
날짜/시간 필드로 충분합니다 — 스키마 변경 불필요.

---

### 4-11. 행사 핀 생성 자동화 — 3대 파이프라인 현황 점검 (2026-10-01)

**목표.** 사람 개입 없이 행사 핀이 생성되는 것. 소스는 세 갈래 — ① KAIST
포털, ② Dooray(Gmail 경유), ③ 사용자 제보(§4-10). 코드를 직접 읽고 실제
실행해서 확인한 현재 상태와, 완전 자동화까지 남은 일을 정리한다.

#### 현황 요약

| 파이프라인 | 자동화 상태 | 막힌 지점 |
| --- | --- | --- |
| ① 포털 — 알림사항/학사공지(`crawl_public_boards`) | 코드는 완성(로그인 불필요), **CI 미연결** — 아직 사람이 수동 실행 | 없음(바로 연결 가능) |
| ① 포털 — 세미나/행사 캘린더(`crawl_portal_seminars`) | 구조적으로 자동화 불가(SSO+휴대폰 2단계 인증) | 2FA 자체 |
| ② Dooray(Gmail) | **완성, 매시 자동 운영 중**(GitHub Actions) | 수신 범위 한계(구조적), 과거 메일 백필만 수동 |
| ③ 사용자 제보 | 백엔드 완성·자동 운영 중, **프론트 폼이 꺼져 있어 실제 유입 없음** | `VITE_ENABLE_INPUT=false`(프론트 세션 영역) |

#### ① KAIST 포털

**알림사항/학사공지 — 가장 쉬운데 아직 안 돼 있음.** `core.crawler.crawl_public_boards()`
는 로그인이 전혀 필요 없는 공개 API라(`urllib.request` 직접 호출, Selenium도
없음) Dooray·제보보다 기술적으로는 더 쉬운데도, `.github/workflows/ingest.yml`
에 안 묶여 있어서 `python -m scripts.ingest_public_boards`를 여전히 사람이
직접 돌리고 있다(README "실행 방법" 참고). 연결 자체는 ingest_dooray 스텝
하나 추가하는 수준:

```yaml
- name: 알림사항/학사공지 → D1
  run: |
    python -m scripts.ingest_public_boards
    python -m scripts.push_to_d1
```

다만 스케줄 전에 짚을 것 하나 — `ingest_public_boards.py`가 `extract_events(text)`
를 **`source_url` 없이** 호출하고 있어서, `save_event()`의 중복 방지가
`(title, date_start)` 조합에만 의존한다(코드 확인함, 2026-10-01). Dooray/제보는
각각 Message-ID·제출 토큰으로 더 단단하게 upsert 키를 잡는데 이쪽만 약함 —
무인으로 매일/매시간 돌리기 전에 KAIST API 응답에 안정적인 게시글 ID가
있는지 확인해서 `source_url`(또는 natural key)을 만들어 넣는 게 안전하다.
지금처럼 사람이 가끔 돌릴 땐 제목이 거의 안 바뀌니 문제가 안 드러났을 뿐.
**→ 해결(2026-10-02):** API 응답의 `view_link`(게시글 고유 URL)를 `source_url`로
넘기도록 고치고, `ingest-portal-seminars.yml`에 승인 게이트 없는 `public-boards`
잡으로 매일 12:07 KST 실행 추가.

**세미나/행사 캘린더 — "승인 대기 분리"로 무인화함(2026-10-01).** 번호 매칭
2단계 인증 자체는 KAIST 쪽 보안 기능이라 없앨 수 없지만(PRD 제약사항), 막혀
있던 건 "번호를 보려면 컴퓨터 앞에 있어야 한다"는 점이었다 — 인증은 폰 앱에서
번호를 *선택*만 하면 되는 방식이라, 번호만 어디선가 보여주면 승인 자체는
어디서든 가능하다. 그래서 두 단계로 쪼갰다:

1. **"지금 시작해도 될까" 승인 — 시간 제한 없음.** `.github/workflows/ingest-portal-seminars.yml`
   이 매일 12:07 KST에 트리거되면, 먼저 GitHub 이슈를 만들어 승인을 기다린다
   (`trstringer/manual-approval` 액션, 이슈 할당 알림이 이메일/GitHub 모바일
   앱 푸시로 감). 이슈에 `approve` 댓글을 달기 전까진 로그인 버튼도 안
   누른다 — 즉 KAIST 쪽 타이머가 아직 안 돈다.
   - 원래는 GitHub 환경 보호 규칙(필수 리뷰어)으로 하려 했으나, **비공개
     저장소는 유료 플랜(Team 이상)에서만 지원**돼서 막힘(2026-10-01, API로
     시도해 422 확인). 이슈 기반 방식은 Free 플랜에서도 됨.
   - 저장소를 Public으로 돌리면 네이티브 환경 승인으로 바꿀 수 있음 —
     **지금 결정 안 함, 교수/조교 공개 정책과 같이 검토할 열린 항목으로
     남겨둠.**
2. **"번호 선택" 승인 — KAIST 자체 제한 3분.** 이슈 승인 직후 Selenium이
   로그인 버튼을 누르고, 뜬 인증번호를 Slack으로 전송한다(`core.notify.notify_slack`,
   기존 `SLACK_WEBHOOK_URL` 재사용). 1단계를 막 통과한 직후라 핸드폰을 보고
   있을 거라는 전제 — 번호를 못 봐서 "시간 연장"을 반복할 필요가 없어짐.
   `core/crawler.py`의 대기 시간도 20초(과거 버그 수준)에서 190초로 분리해서
   늘림(코드에서 `approval_wait`로 분리, 2026-10-01 수정).
   헤드리스 환경(CI 러너는 디스플레이가 없음)이라 Chrome `--headless=new`
   옵션도 추가함(이전엔 없었음 — 로컬 실행만 전제).

GitHub Actions 이슈 승인 스텝에 `timeout-minutes: 60`을 둬서, 한 시간 안에
승인 안 하면 그날 회차는 실패로 끝나고(기존 Slack 실패 알림 재사용) 다음날
다시 시도한다 — 무기한 대기는 private 저장소의 월간 Actions 분(分) 할당량을
그만큼 깎아먹어서(러너가 폴링하는 동안도 과금) 적당히 끊어둠.

**실전 검증 완료(2026-10-01, `workflow_dispatch`로 2회 테스트).** 1차
시도에서 버그 2건 발견 — ① `permissions: issues: write`만 줘서 `contents`
기본값(read)이 빠져 `actions/checkout`이 "repository not found"로 실패,
② `timeout-minutes`를 `trstringer/manual-approval`의 `with:` 블록 안에
넣어서 그 액션이 받는 입력이 아니라 조용히 무시되고 있었음(step-level
키로 옮겨야 함). 둘 다 고친 뒤 2차 시도는 승인→로그인→크롤링→D1 업로드까지
전 구간 성공 — 이번 주 캘린더 4건 찾아서 4건 전부 반영됨. 내일부터는 매일
12:07 KST 정규 cron이 이 경로 그대로 돈다.

#### ② Dooray(Gmail 경유)

상세는 §4-9-1. 매시 GitHub Actions cron으로 수집→추출→D1까지 사람 개입
없이 돈다. 남은 한계는 전부 구조적이고 이미 문서화됨 — 본인이 구독한
발송 리스트 5개로 수신 범위 고정(§4-9-1 "범위"), 정규식 실패 건은 Claude
fallback(§4-3, 결제 대기) 전까지 수동 확인 필요. 과거 메일(포워딩 전 도착분)
백필은 성격상 일회성 수작업이라 자동화 대상이 아님.

#### ③ 사용자 제보

상세는 §4-10. Worker API·D1 스키마·`process_submissions.py`·GitHub Actions
체이닝·pytest(`tests/test_process_submissions.py`)까지 백엔드는 전부
완성·자동 운영 중(코드 확인함). **유일한 블로커는 프론트** —
`frontend/.env`의 `VITE_ENABLE_INPUT=false`라 입력 화면 자체가 숨겨져 있어서
사용자가 제보를 낼 방법이 없다. 이 플래그만 켜지면(+ 확인) 파이프라인 전체가
바로 가동된다. 프론트엔드 작업 세션 영역.

#### 세 파이프라인 공통으로 자동화를 저해하는 요인

- **정규식 추출기의 구조적 한계** — 제목/날짜/시각/행정공지 오탐이 세 소스
  모두에서 재현됨(§4-9-1 "검증 결과", `docs/OPEN_ITEMS.md` §1). 근본 해결은
  Claude fallback(§4-3)뿐이고 결제 문제로 대기 중.
- **실패 건을 사람이 다시 보는 절차 자체가 없음** — 세 소스 다 실패하면
  텔레메트리 로그(`logs/pipeline.jsonl`)에 쌓이기만 하고 끝. 재처리 트리거나
  주기적 리뷰 절차·대시보드가 없음 — 범위를 아직 안 정함.
- **GitHub Actions `schedule:` 자체가 몇 시간씩 밀림(2026-10-07 확인)** —
  정각을 피해도(`매시 17분`/`매일 12:07 KST`) 실제론 4~9시간 간격으로만
  돈다. 비공개 저장소의 scheduled workflow가 낮은 우선순위로 지연되는
  구조적 문제로 판단 — `docs/PROJECT_LOG.md` §20에 조사 과정·외부 크론
  서비스 비교 기록. 해결은 아래 우선순위 1 참고.

#### 자동화를 위해 필요한 작업 — 우선순위

1. **[진행 중]** GitHub Actions `schedule:` 신뢰성 한계 — Cloudflare Worker의
   기존 cron trigger(`deploy/worker`, 매일 03:00 KST 만료 마커 삭제용)에
   트리거를 추가해 GitHub `workflow_dispatch` REST API를 호출하는 걸로
   우회. 두 워크플로 다 이미 `workflow_dispatch: {}` 트리거가 있어서 YAML
   변경 없이 외부(Worker)에서 호출만 하면 됨. 새 외부 서비스 계정 대신 이미
   배포된 인프라 재사용. 구현은 `deploy/worker` 영역이라 백엔드 세션 담당.
2. ~~`crawl_public_boards`를 ingest.yml에 연결~~ — **완료.** 별도 워크플로
   (`ingest-portal-seminars.yml`의 `public-boards` job, 로그인 불필요라
   승인 게이트 없이 독립 실행)로 연결됨, `view_link`를 `source_url`로 써서
   natural key도 보강됨(`docs/PROJECT_LOG.md` §10).
3. **[블로커 해제 대기]** 프론트 `VITE_ENABLE_INPUT=true` 전환 — 프론트
   세션과 조율.
4. ~~포털 세미나 캘린더 세션 쿠키 영속화~~ — **완료·실전 검증됨(2026-10-01),
   다른 방식으로.** 쿠키 영속화 대신 GitHub 이슈 승인 게이트 + Slack 인증번호
   중계로 무인화함(위 "세미나/행사 캘린더" 참고). `ingest-portal-seminars.yml`
   신규, `workflow_dispatch` 2회 테스트로 버그 2건 잡고 승인→로그인→크롤링→D1
   업로드 전 구간 성공 확인(4/4건 반영).
5. **[장기, 결제 대기]** Claude fallback 추출기(§4-3).
6. **[범위 미정]** 실패 건 리뷰 절차/대시보드.
7. **[열린 항목]** 저장소 Public 전환 — GitHub 환경 승인(필수 리뷰어)을
   네이티브로 쓰려면 필요. 교수/조교 공개 정책과 함께 검토, 지금은 보류.

### 4-12. PWA 설치 가능 + "이번 주" 뷰 (2026-10-10 결정, 완료·배포)

사용자 목표: Map-It을 포털 대신 습관적으로 켜는 "게시판"처럼 쓰게 하기(이번 주에
갈 행사를 훑어보는 용도). web.dev의 Web App Manifest 글이 계기.

**범용화 관점 판단 — 어디까지 할지 경계를 명확히 긋고 결정함:**

- **한다:** PWA manifest(설치 가능) + 일정 탭 "이번 주" 범위 필터. 둘 다 코어 엔진·
  데이터 모델을 안 건드리는 프레젠테이션 레이어라 캠퍼스 무관하게 범용적이고 비용도
  작음(각 반나절~하루). "이번 주" 뷰는 `AgendaView.jsx`의 `groupByDate`(날짜별 묶음)에
  범위 필터 하나만 얹으면 됨 — F7의 `isEventToday` 등 날짜 그룹핑 패턴 재사용.
- **안 한다(보류 유지):** 알림(리마인더) 등 "다시 켜게 만드는" 습관화 장치. 이미
  과적합 피드백으로 보류한 FR-13(개인화)/FR-15·18·19(커뮤니티 레이어) 영역과 같은
  종류라, 이번 학기 범용화 우선순위와 안 맞음.
- **솔직하게 인지해야 할 간극:** PWA는 "설치 마찰 줄이기"까지만 해결하고 "다시 켜고
  싶게 만들기"는 못 함. 실제 습관화는 리마인더 없이는 약할 가능성이 큼 — 이 간극을
  발표·문서에서 숨기지 말 것.

**기술 비용(프론트 세션 확인, 2026-10-10):**

- 아이콘이 `favicon.svg` 하나뿐 — PNG 192·512(마스커블 1종 포함) 새로 필요.
- iOS는 manifest를 안 읽어서 `apple-touch-icon`(180×180 PNG) 별도 + 관련 meta 태그 필요.
  iOS Safari는 설치 버튼이 따로 없어 "공유 → 홈 화면에 추가"를 사용자가 직접 찾아야 함 —
  설치율이 안드로이드보다 낮을 것으로 예상.
- 서비스워커·오프라인 캐싱은 설치 조건에 필수 아님(Chrome/Android는 manifest+https+
  아이콘만 있어도 설치 유도 가능) — 이번엔 안 함.

**완료(2026-10-11):** "이번 주" 뷰(F8, version `4af9f9ae`)·PWA manifest(F9,
version `dc79e275`) 둘 다 배포. 상세는 `docs/OPEN_ITEMS.md` §9.

---

## 5. 마일스톤 (9–12월)

수업 부담과 실데이터 디버깅 버퍼를 감안한 계획.

| 시기 | 목표 |
| --- | --- |
| **9월** | 프로젝트 소개·문서 정리, 정성 설문 개발(✅), 배포 플랫폼 결정 + 실배포(✅ Cloudflare Workers+D1 — Postgres 전환은 D1 채택으로 불필요해짐), 1차 캠퍼스 이벤트 검증(카포전 9/18~19, ✅ 완료 — 응답 5건, SUS 82.0점) |
| **10월** | Dooray→D1 수집 자동화 배포(GitHub Actions cron, 진행 중 — §4-9-1), 평가 하니스 구현 + 정규식 기준선 측정 + 목표치 확정, 핀 겹침 1단계. 2차·3차 캠퍼스 검증은 다음 주부터 2주 시험 기간이라 이번 달엔 없음(아래 11월 참고) |
| **11월** | **2차 검증: STadium**(POSTECH, 11/14 토, 과기원 연합 행사). **3차 검증: 충남대**(10월 말~11월 초, 현지 친구 협조 — Building Dictionary만 추가해 검증, FR-16/NFR-05 실질적 실증). (결제 해결 시) Claude 전환 + 개선폭 측정. 고정/변동 레이어 모델(FR-09, category 필드)은 중간고사 뒤 착수 |
| **12월** | 포스텍·충남대 실증 결과로 범용 엔진 문서화(FR-16/NFR-05), 개인화 착수, 문서 정리, 학기말 발표·제출 |

---

## 6. 열린 질문 / 리스크

| # | 질문 | 확인 방법 |
| --- | --- | --- |
| OQ-1 | 무료 티어 배포에서 세미나 프리페치를 어떤 주기로 사람이 돌릴 것인가 | 배포 후 운영하며 결정 |
| OQ-2 | Claude API 호출 비용이 주간 공지 규모에서 얼마인가 | 결제 해결 후 실측 (§4-2 골드셋으로) |
| OQ-3 | 안전팀 출입문 데이터를 실제로 받을 수 있는가 | 담당자 문의 |
| OQ-4 | 건물 코드가 없는 장소 표현("잔디밭", "오리연못 앞")을 어떻게 처리할 것인가 | 파싱 케이스 확장 + 수동 위치 폼 |
| OQ-5 | 인스타그램 크롤링(FR-10)을 공식 API 없이 안정적으로 할 수 있는가 | 기술 실험 (11월 이후) |
