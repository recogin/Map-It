# Map-It — 방학 2주 개발 계획 & 진행 로그

> 작성일: 2026-08-09 | 전제: 평일만 10일 × 4시간 = 40시간, Claude API(LLM 엔티티 추출)는 만 17세 제약으로 이번 스프린트에서 제외 · 개강 후 생일 지나면 연동
>
> Day 1~5는 Cowork 세션에서 진행했고, Day 6부터는 Claude Code로 옮겨서 이어감
> (2026-08-16 기준). 새 세션을 시작할 때는 `CLAUDE.md`를 먼저 읽고, 더 자세한
> 배경이 필요하면 이 문서를 참고할 것.

## 0. 착수 전 현재 상태 점검 (스프린트 시작 시점)

생각보다 훨씬 진도가 나가 있었음. 이미 동작하던 코드:

- **`mapit-test/fetch_notices.py`** — KAIST 공개 API(`kaist.ac.kr/_module/api/json.php`, 로그인 불필요)로 알림사항·학사공지 크롤링. 정규식 기반으로 날짜(연도포함/월일/슬래시/점 4가지 패턴) + 건물코드(E/N/S/W 시리즈 + KI빌딩 등) 추출, 행사성 여부 필터링까지 구현됨.
- **`mapit-test/login.py` + `crawl.py`** — KAIST 포털 SSO 로그인(2단계 인증은 휴대폰 수동 승인) 후 세미나/행사 캘린더를 Selenium으로 크롤링.
- **`mapit-test/osm_fetcher.py`** — OSM Overpass API로 건물명 → way ID → entrance 노드 좌표 추출.
- **`mapit-test/parse.py`** — Claude API 기반 LLM 엔티티 추출. **이번 스프린트에서 유일하게 못 쓰는 파일** (만 17세 API 제약). Pydantic Event 스키마는 그대로 재사용.

## 1. 이번 스프린트 목표 / 제외 범위

**목표**: LLM 엔티티 추출을 제외한 Must-have 전체(FR-01, 03~09) + Should-have 일부(FR-11)를 실제 동작하는 웹 앱으로 완성. 정규식 기반 추출기를 임시로 꽂아서 파이프라인 전체가 진짜로 end-to-end 동작하게 만들고, Claude API는 인터페이스만 맞춰서 나중에 한 줄 교체로 꽂을 수 있게 설계.

**명시적 제외 (생일 이후로 미룸)**:
- FR-02 실제 LLM 파싱 (`parse.py` 그대로 두고, 나중에 스위치만 바꿈)
- FR-10 인스타그램 크롤링 (기술적으로도 별도 리스크 큼, Phase 2 취급)
- FR-14 교통/도로통제 연동 (외부 데이터 소스 필요, Could-have)

## 2. Day-by-Day 실적 (Day 1~5)

**Day 1 — 구조 정리 & 스택 확정** ✅
프론트엔드 스택 React+Vite 결정. `core/crawler.py`, `core/geocoder.py`, `core/extractor.py`(정규식 스텁), `maps/kaist/config.yaml`로 재구성. `fetch_notices.py` + `crawl.py` + `login.py`를 하나의 크롤러 모듈로 통합. requirements.txt, venv 정리, 첫 커밋.

**Day 2 — Building Dictionary 일괄 구축** ✅
`osm_fetcher.py`를 건물 1개씩 조회하는 대신 KAIST bbox 내 `building=*` + `name` 태그 전체를 한 번의 Overpass 쿼리로 가져오도록 개선. 80~150개 건물 규모로 `buildings.json` 채움. entrance 노드 없는 건물은 way geometry 중심점을 fallback centroid로 계산. 별칭 테이블(예: "KI빌딩"→"E4") 수작업 보완. + 스킵 알고리즘 완화(외국인교수아파트 등 오탐 제외 케이스 구제), `building_aliases.json` 영구 오버라이드 구조 도입 — `buildings.json`은 `fetch_all_buildings()`로 통째로 재생성되는 파생 파일이라 손으로 고치면 안 되고, `building_aliases.json`이 진짜 소스.

**Day 3 — 정규식 기반 엔티티 추출기 (FR-02 대체)** ✅
`parsed_weekly_events.json`의 실제 케이스(멀티데이 날짜 범위, "#1501"/"2201호"/"4층 1433호" 같은 room 표기 다양성, ★장소변경★ 플래그)를 기준으로 패턴 확장. `parse.py`의 Event 스키마와 동일한 출력 형태로 맞춰서 나중에 교체 가능하게. 실제 공지 15건(재학기 2주치)으로 검증, 버그 3건 발견·수정 (날짜 범위 연도 이어받기, 같은 이벤트 이중 언급, 장소 필드 빈 값일 때 다음 줄 삼키는 문제).

**Day 4 — 지오코더 연결 + TTL 데이터 모델** ✅
추출기 출력(building_code) → Building Dictionary 조회 → 좌표(entrance 우선, centroid fallback) 연결. SQLAlchemy 기반 SQLite 스키마 설계(`core/db.py` — 마커, TTL 만료시각, location_changed 플래그, source_url 등. `DATABASE_URL` 환경변수만 바꾸면 PostgreSQL 전환 가능하게 설계 — 배포 환경에 따라 SQLite 파일이 재시작 때 날아갈 수 있는 호스팅 대비). `core/ttl_manager.py` — `save_event()`(source_url 또는 title+date_start 기준 upsert)/`get_active_markers()`(만료 자동 제외, SQL WHERE절에서 필터링) 구현, 테스트 12건 통과.

**Day 5 — 백엔드 API (FastAPI) + 세미나 프리페치 브릿지** ✅ (+확장)
`api/main.py`: `GET /markers`, `GET /markers/search?q=`, `POST /analyze`(url 또는 text 입력) 구현. 에러 응답을 400(요청 누락)/422(형식은 맞으나 처리 결과 없음, URL 형식 검증 포함)/502(외부 URL 접근 실패)/500(서버 내부 오류, 전역 핸들러로 스택트레이스 비노출)으로 구조화. 테스트 56건 통과.

추가로 **세미나 캘린더가 URL 입력으로는 아예 수집 불가능하다는 걸 발견**(4절 참고)해서 `scripts/ingest_seminars.py`(SSO 로그인 → 캘린더 크롤링 → 합성 텍스트 조립 → 기존 추출기 재사용 → 저장) 프리페치 스크립트를 당겨서 만듦. 테스트 12건 통과.

**실사용 검증 중 버그 발견·수정**: 실제로 스크립트를 돌려서 확인해보니(일요일에 실행) "1건 저장됨"이라고 떴는데 `GET /markers`는 빈 배열만 반환 — `scripts/debug_db.py`(진단용으로 추가 제작, `get_active_markers()`가 걸러내기 전 테이블 원본을 그대로 보여줌)로 열어보니 8/11(화) 행사가 파싱은 완벽했는데(날짜/시간/건물코드/room 전부 정확) 저장 시점에 이미 만료 처리돼 있었음. 원인은 `core/crawler.py`의 `_get_this_week_date_list()`가 "이번 주"를 월~일 전체로 계산해서, 이미 지나간 요일의 행사까지 긁어와 저장하자마자 TTL이 (정상적으로) 걸러버린 것. "오늘부터 이번 주 일요일까지"만 크롤링하도록 수정 — 요일별 케이스 7가지 모두 검증 완료.

## 3. 재점검 — Day 4 완료 시점 (2026-08-16)

Day 4까지 마치고, 남은 6일(Day 5~10) 계획을 다시 점검했다. 계기: 이 프로젝트는 방학 특강이 아니라 **1년짜리 학교 프로젝트 수업 과제**이고, 지금은 봄학기를 마친 뒤의 방학 구간일 뿐이다. 실제 목표 시점은 **가을학기 중간고사 이후 — 일반화된 사이트 배포**이며(PRD 로드맵 Phase 3: 9~10월 현장 검증 / Phase 4: 11~12월 일반화와도 부합), **방학 중에 배포까지 끝낼 필요는 없다.**

기존 계획의 Day 10("배포 + 문서화 + 인수인계")은 이 전제와 어긋난다 — 지금 라이브 배포를 완성해봐야 개강 후 일반화 작업 때 다시 손대야 하고, 그 사이에 방치되면 오히려 유지 관리 부담만 생긴다. 그래서 Day 10을 **로컬에서 완결된 데모 + 다음 학기로의 인수인계 문서화**로 재정의한다. Day 5~9는 배포 여부와 무관하게 필요한 작업(백엔드/프론트/통합테스트)이라 원안 그대로 유지.

### 남은 Day 5~10 (개정, Day 5는 이미 완료)

**Day 6 — 프론트 스캐폴딩 + 지도 연동** ✅ (2026-08-18)
S3 지도 화면(`frontend/src/components/MapView.jsx`)을 먼저 붙임 — Kakao Maps SDK를 `<script autoload=false>` + `kakao.maps.load()` 패턴으로 동적 로드하고, 마운트 시 `GET /markers`를 호출해서 프리페치된 마커를 바로 지도에 찍는다(빈 지도로 시작 안 함, 계획대로). `vite.config.js`의 `/api` 프록시가 원래 접두사를 안 벗기고 그대로 전달하게 돼 있어서 백엔드 라우트(`/markers` 등, `/api` 접두사 없음)와 안 맞았던 걸 `rewrite`로 수정.

S1 입력 화면(`frontend/src/components/InputScreen.jsx`)은 지도 화면의 "+ 공지 등록" FAB로 들어가는 보조 화면으로 배치(첫 화면은 계속 지도) — 계획대로 텍스트 붙여넣기가 기본 탭, URL은 보조 탭. 제출하면 `POST /analyze` 호출 후 추출 결과 요약을 보여주고, "지도에서 보기"를 누르면 지도로 돌아가면서 마커를 다시 불러온다.

**검증**: 실제 KAIST 공개 게시판을 라이브로 크롤링해서 추출→지오코딩→저장까지 실행, 백엔드+프론트를 같이 띄워서 Playwright 헤드리스 브라우저로 화면 전환/입력 폼 제출까지 확인. 지도 렌더링 자체는 처음에 두 단계로 막혔었음: ① Kakao Developers 앱에서 "카카오맵" 제품이 비활성 상태(`OPEN_MAP_AND_LOCAL service disabled`) — 개발자가 콘솔에서 활성화, ② Web 플랫폼에 `http://localhost:5173` 도메인이 등록 안 돼 있어서 `401 domain mismatched` — 개발자가 등록. 개발자 쪽에서 실제 브라우저로 확인한 결과 정상 렌더링(마커 4개, 건물명 라벨까지 정상 표시) 확인 완료.

> 참고로 Kakao Developers 키 발급/설정은 아래 세 단계가 다 따로 필요함(하나만 하면 막힘): ① JS 키 발급(REST 키 아님, "일반" 버전 키로) ② [제품 설정] → 카카오맵 활성화 ③ [플랫폼] → Web 플랫폼에 실제 쓰는 origin(`http://localhost:5173`) 등록.

**Day 7 — 마커 상세 + 검색 UI** ✅ (2026-08-19)
S5 바텀시트(`MarkerDetailSheet.jsx`) — 마커 클릭 시 제목/장소(건물명·호실)/일시/⚠ 장소변경 배지/길찾기 버튼(Kakao 지도 길찾기 웹 링크). "태그"는 PRD 원안에 있었지만 `core/schema.py` Event에 태그/카테고리 필드 자체가 없어서(레이어 토글이 검색 기반으로 바뀌며 자연스럽게 빠짐) 이번엔 안 넣음. S4 검색 패널(`SearchPanel.jsx`) — 상단 검색창, 300ms 디바운스로 `/markers/search` 연동, 결과 클릭 시 지도 이동 + 시트 자동 오픈. S2 로딩 화면에 스피너 추가.

실사용 검증 중 버그 발견·수정: 지도를 확대/축소하는 순간에만 "N개 행사 표시 중" 뱃지와 "+ 공지 등록" 버튼이 지도 레이어에 가려서 깜빡이는 현상 — Kakao Maps SDK가 확대/축소 중 내부 레이어 z-index를 건드리는데 두 요소는 z-index:auto라 그 순간에만 뒤로 밀렸던 것. App.css에 명시적 z-index 스택을 줘서 해결.

**Day 8 — E2E 통합 테스트** ✅ (2026-08-20) — 범위 조정 (세미나 프리페치는 Day 5에서 선반영됨)

방학 중이라 알림사항/학사공지 게시판엔 "행사"라 부를 만한 글이 없고(등록금 납부·복학·수강신청 같은 행정 공지뿐 — Day 5의 "이 소스는 행정 공지 위주" 발견이 그대로 재현됨) 실제 검증에는 세미나 포털 캘린더 쪽 데이터가 필요했음. 그래서 계획을 아래처럼 실행:

- `scripts/ingest_public_boards.py` 신규 작성 — `crawl_public_boards()` → 추출 → 저장. 로그인 불필요라 `ingest_seminars.py`와 달리 완전 자동화 가능하지만, 배포/스케줄링이 스프린트 범위 밖이라 지금은 같은 스크립트 형태로 유지(나중에 cron 등을 붙일 때 이 스크립트만 골라서 자동화하면 됨).
- `core/crawler.py`의 `crawl_portal_seminars()`에 `target_date` 파라미터 추가(+ `_get_week_date_list()`, `_navigate_to_month()`) — `archive/legacy/mapit-test/crawl.py`에 Day 1 이전에 만들어뒀던 "테스트 날짜 모드"(방학 중 임의 주로 캘린더를 테스트용으로 옮기는 기능, 커밋 `0613163`)가 Day 1 통합 때 `core/`로 안 옮겨진 걸 발견해서 포팅함. `scripts/ingest_seminars.py`도 `python -m scripts.ingest_seminars 2026-08-24`처럼 날짜 인자를 받게 확장.
- 이걸로 **실제 다음 주(8/24~8/30) 세미나 3건**을 크롤링·추출·저장까지 실행해서 지도에 정상 표시되는 것까지 확인(마커 클릭 시 시트 내용, 검색 전부 실데이터로 검증).

실사용 검증 중 버그 2건 발견·수정:

1. **UnicodeEncodeError로 SSO 로그인 스크립트가 죽는 버그** — Windows 콘솔 기본 인코딩(cp949)이 `core/crawler.py`의 이모지 안내 문구(⏳/📱/✅)를 인코딩 못 해서 `print()`가 터짐. `core/__init__.py`(api/scripts 공통 진입점)에서 Windows일 때 stdout/stderr를 UTF-8로 강제 reconfigure하도록 수정.
2. **"자연과학동" 같은 실제 건물명이 인식 안 되던 버그** — 다음 주 실데이터 검증 중 발견(KAIST Distinguished Lecture Series, 8/25). `maps/kaist/buildings.json`엔 이미 정식 등록돼 있고 `resolve_building()`도 정상 동작하는데, `core/regex_utils.py`의 `_BUILDING_RE`가 건물명을 8개만 하드코딩해놔서 그 목록에 없으면 애초에 건물 언급 자체를 못 찾았던 것. 하드코딩 목록 대신 `buildings.json`의 모든 name/alias를 정규식 alternation으로 자동 생성하도록 고쳐서(`_load_named_building_alternation()`), 앞으로 이런 식으로 빠지는 건물이 안 생기게 함(단일 소스로 통합).

S4-b(위치 특정 실패 시 수동 입력) 최소 버전 구현: `PATCH /markers/{id}`(`location` 문자열 받아서 `resolve_building()`+`geocode_building_code()`로 좌표 채움) + `InputScreen.jsx`에서 좌표 없는 이벤트마다 건물명 입력 폼(`LocationFixForm`) 표시. 지오코딩 실패 케이스(건물 정보 전혀 없는 텍스트)로 폼 노출 → 건물명 입력 → 반영 → 지도에 표시까지 end-to-end 확인.

지연시간 측정(NFR-04 목표 2초): `GET /markers` ~240ms, `GET /markers/search` ~223ms, 추출+지오코딩 파이프라인 ~120ms — LLM 없는 경로라 목표치 대비 크게 여유 있음.

**Day 9 — TTL/멀티데이 검증 + UI 폴리싱**
FR-07(멀티데이 기간 동안 마커 유지), FR-08(TTL 만료) 실제 케이스로 검증. 애니메이션/빈 상태/에러 토스트 다듬기.

**Day 10 — 재정의: 로컬 데모 완결 + 학기 재개 인수인계** (❌ 실배포 항목 삭제)
- Day 5~9에서 밀린 작업이 있으면 여기서 흡수하는 버퍼로 우선 사용
- README에 "로컬 실행 방법" 정리 (venv → pip install → uvicorn 백엔드 → npm run dev 프론트, `scripts/ingest_seminars.py` 실행법 포함) — 배포 없이도 개강 후 누구나(미래의 자신 포함) 바로 켜서 볼 수 있게
- `extractor.py`에 `EXTRACTOR_MODE=regex|claude` 스위치 마련 — 생일 이후 Claude API 교체 지점을 명확히 표시 (이 부분은 배포와 무관하게 필요해서 유지)
- "다음 학기 할 일" 메모 작성: ① Claude API 연동(생일 이후, `parse.py` 스위치 교체) ② Kakao 배포용 키/도메인 등록 ③ 실제 배포 플랫폼 결정(Render/Vercel 등, NFR-08 비용 포함) ④ FR-10 인스타 크롤링 ⑤ FR-09 레이어 토글 Should-have 재검토 ⑥ 세미나 프리페치 스케줄링(2FA 때문에 완전 자동화 불가 — GitHub Actions cron 등으로는 못 돌림, 사람이 주기적으로 직접 실행하거나 다른 인증 방식 검토)
- 필요하면 데모 영상/스크린샷 녹화 (수업 진행 상황 공유용 — 배포와 별개로 결과물 증빙에 유용)
- PRD 8절 로드맵 상태 갱신 (Phase 1 상태를 "진행 중"→ 완료 근접으로 업데이트)

### 결정 필요 없는 항목 (자동 반영)
- Kakao Developers 계정 발급은 여전히 Day 6 전까지 필요 (로컬 개발/데모용) — 다만 "배포용 도메인 등록"은 이번 스프린트 범위 아님
- 실제 배포 플랫폼(Render/Vercel 등) 결정은 이번 스프린트에서 안 함 — Day 10 인수인계 메모에 옵션만 남겨두고 가을학기 중간고사 이후로 이연

## 4. 발견 사항 — 세미나 캘린더는 URL 입력이 아예 안 통함 (2026-08-16)

Day 5 task 3(POST /analyze의 URL 입력 경로) 완료 후 실사용 맥락을 점검하다가 발견: **`portal.kaist.ac.kr`의 세미나/행사 캘린더는 개별 행사를 클릭해도 브라우저 주소창 URL이 안 바뀌는 팝업(FullCalendar) UI**라서, `POST /analyze`의 url 모드로는 애초에 개별 공지를 가져올 방법이 없다. 게다가 로그인 불필요한 공개 사이트(`www.kaist.ac.kr`, Open API 연동)에는 세미나·포럼 자체가 안 올라오고 알림사항/학사공지만 있다 — 즉 **KAIST 소스 전체에 대해 url 모드는 자동 수집 경로로 사실상 쓰이지 않는다.**

이건 5/27자 교수 피드백 발표자료(`mapit-v2_3.html` 3-4절)의 결론과 배치된다 — 그 시점엔 "공개 API가 세미나 게시판을 못 읽으니 URL 직접 입력이 핵심 구조여야 한다"고 판단했는데, 그 대안(URL 직접 입력) 자체가 이 소스에서 작동하지 않는다는 걸 그때는 몰랐다. 발견을 반영해 결론을 갱신:

- `POST /analyze`의 url/text 모드 코드는 그대로 유효 — 다른 대학/환경으로 일반화할 때(URL이 진짜 개별 페이지인 소스), 또는 사용자가 KAIST 바깥 링크(교수 개인 페이지 등)를 붙여넣는 수동 입력 케이스에는 여전히 필요.
- 다만 **이번 스프린트의 주력 입력 경로는 "미리 크롤링해서 지도에 깔아두기"** — 사용자가 링크를 붙여넣게 시키지 않는다.
- 세미나 캘린더: `scripts/ingest_seminars.py`(Day 5에 선반영, SSO 로그인 필요 — 2FA 자동화 불가라 사람이 직접 실행하는 CLI 스크립트로 분리, 백엔드 엔드포인트로 만들지 않음)
- 알림사항/학사공지: 로그인 불필요라 완전 자동화 가능 — Day 8에서 연결 예정 (엔드포인트 vs 스크립트는 그때 결정)
- Day 6 S1 입력 화면: URL 탭 기본 → 텍스트 탭 기본으로 순서 변경

### 4-1. 세미나 크롤러 "이번 주" 범위 버그 (실사용 검증, 2026-08-16)

`scripts/ingest_seminars.py`를 실제로 돌려서(일요일) 확인하는 과정에서 발견 — 상세 내용은 2절 Day 5 실적 참고. 요약: `core/crawler.py`의 `_get_this_week_date_list()`가 "이번 주"를 월~일 전체(이미 지나간 요일 포함)로 계산해서, 지나간 행사까지 긁어와 저장하자마자 TTL이 정상적으로 만료 처리해버리는 문제였음. "오늘 ~ 이번 주 일요일"로 범위를 좁혀서 수정 완료.

## 5. 현실적 버퍼

정규식 파서는 애매한 케이스(같은 문장에 건물명이 여러 개, 중의적 호실 표현)에서 LLM보다 확실히 정확도가 떨어짐 — NFR 목표치(90%/85%/95%)는 못 채울 가능성 높음. 그래도 파이프라인 전체가 실제로 동작하는 상태로 개강을 맞이하는 게 목표이고, Claude API 연동은 인터페이스만 맞으면 되는 상태로 남겨둠. Day 3, 8은 실데이터 디버깅으로 시간 초과 가능성 가장 높은 구간 — 여유 있게 잡음. (Day 3은 실제로 이 리스크가 현실화되어 버그 3건을 발견·수정했음 — Day 8도 비슷한 버퍼를 유지할 것.)

## 6. Cowork → Claude Code 전환 메모 (2026-08-16)

Day 1~5는 Cowork(클라우드 샌드박스)에서 진행했음. Day 6부터는 Claude Code로 전환 —
이유: (1) 클라우드 샌드박스와 로컬 파일 간 동기화 왕복 마찰 (실제로 한 번 최신
상태 확인 안 하고 덮어써서 `building_aliases.json` 날린 사고가 있었음), (2) 남은
작업(Day 6~9)이 로컬 dev 서버 실시간 확인 + 실제 KAIST 네트워크/로그인 검증
비중이 커서 로컬 실행 환경이 유리함. git 커밋 이력은 그대로 유지되므로 전환에
따른 손실 없음. `CLAUDE.md`(레포 루트)에 Claude Code용 요약 브리핑을 남겨뒀고,
이 문서(`docs/PROJECT_LOG.md`)가 상세 버전 — **매일 작업 끝나면 이 로그에
그날 실적을 추가할 것**, 다음 세션이 여기만 읽고 이어갈 수 있게.
