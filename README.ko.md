# Map-It

> **흩어진 공지를 지도 한 장으로.**
> 행사·공지 글에서 장소와 시간을 자동으로 찾아, 지금 유효한 것만 지도에 보여줍니다.

[![Python](https://img.shields.io/badge/Python-3.11+-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-%EB%A1%9C%EC%BB%AC%20%EB%8D%B0%EB%AA%A8%20%EC%99%84%EC%84%B1%20%E2%86%92%20%EB%B0%B0%ED%8F%AC%20%EC%A4%80%EB%B9%84-brightgreen.svg)](https://github.com/recogin/Map-It)

English: [README.md](./README.md)

---

## 1. 문제

사람들이 장소를 공유하는 곳은 거의 항상 지도가 아니라 '글'입니다. 그리고 그 글은 지도와 따로 놀아요.

동아리는 행사를 인스타그램에 올리고, 학과 행정실은 세미나 정보를 메일로 보내고, 시설팀은 공사 안내를 포털에 게시합니다. 축제 부스 배치도는 그때그때 찾아야 하고요. 매번 읽는 사람이 똑같은 수작업을 합니다:

```text
글 읽기 → 여기가 어디인지 파악 → 지도 앱 열기 → 검색 → 이동
```

Google·Kakao·Naver 지도는 '고정된 건물'에는 강하지만 '변동하는' 정보 — 오늘 열리는 행사, 이번 주 통제 구간, 토요일에만 있는 팝업 — 는 담지 못합니다. 그 레이어는 지도에 올라오지 못한 채 글 속에 갇혀 있고, 모든 사람이 같은 검색을 반복합니다.

이건 한 캠퍼스만의 문제가 아닙니다. 길을 잃을 만큼 복잡한 공간이라면 — 대학, 기업 단지, 축제장, 도심 구역 — 어디든 '쓰여 있는 것'과 '그게 어디인지' 사이에 같은 간극이 있습니다.

## 2. KAIST 사례

첫 번째 검증 무대로 KAIST 캠퍼스를 씁니다. 문제가 뚜렷하고, 측정할 수 있기 때문입니다.

> KAIST 재학생 41명 설문:
>
> - **97.5%** 가 위치 인식 캠퍼스 지도를 사용하겠다고 응답
> - **가장 큰 불편:** 공지에 건물 번호는 있는데 호실·층이 없어서, 도착해서도 헤맴
> - **그다음:** 공지 플랫폼과 지도 앱을 번갈아 열어야 하는 번거로움

KAIST는 행사를 최소 세 채널로 공지합니다 — 공개 알림 API, SSO 로그인이 필요한 세미나/행사 캘린더, 동아리 인스타그램 계정 — 그리고 그중 어느 것도 지도에 아무것도 올리지 않습니다.

## 3. 솔루션

Map-It은 그 텍스트 공지를 자동으로 지도 마커로 바꿉니다:

1. **수집** — 중요한 소스에서 공지를 긁어오거나(공개 게시판 API, 세미나 캘린더), 사용자가 붙여넣은 텍스트/링크를 받습니다.
2. **읽기** — 원문에서 날짜, 시간, 건물, 호실을 추출합니다.
3. **위치 결정** — 건물을 실제 좌표로 변환합니다(가능하면 출입구 단위). 코드가 없으면 이름/별칭 사전으로 보정합니다("KI빌딩" → "E4").
4. **표시** — 지도에 마커를 찍고, 팝업에 호실·층을 넣습니다. 행사 종료 시각이 지나면 마커는 자동으로 만료되고, 멀티데이 행사는 기간 내내 유지됩니다.

사용자는 4단계 검색 대신 지도 하나만 엽니다.

**일반화를 전제로 설계.** 캠퍼스 배포는 첫 사례일 뿐 한계가 아닙니다. 새 환경은 건물/지오코딩 참조 데이터와 크롤러 대상만 교체하면 되고, 추출·TTL 파이프라인은 그대로입니다. [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md) 참고.

**커뮤니티 계층 (계획, 2026-09-18 추가).** 자동 크롤링에 더해, 사용자가 기존 마커를 "아직 있음/없어짐/장소틀림"으로 확인·신고·철회할 수 있게 하고, 누적된 신고는 마커에 신뢰도 배지로 표시됩니다 — 익명 게시판 대신 위치·시간에 anchor된 대안으로, 글이 쌓이는 대신 같은 TTL 메커니즘으로 자동 정리됩니다. 식당·도서관의 "붐빔/한산함" self-report 혼잡도 표시와, 위치에 anchor된 분실물 신고 핀도 같은 방식을 따릅니다. 지오코딩 레이어와 마찬가지로 신고 스키마와 TTL 연동은 도메인 무관의 코어 엔진 로직이고, 신원 확인·모더레이션 정책은 배포 환경별 설정(`IDENTITY_MODE`, `EXTRACTOR_MODE`와 같은 방식)으로 분리합니다 — [docs/Map-It_PRD.md §4.1](./Map-It_PRD.md) 참고.

---

## 4. 지금까지의 결과

전체 파이프라인이 로컬에서 end-to-end로 동작합니다: 크롤 → 추출 → 지오코딩 → TTL 저장 → 지도 UI.

| 항목 | 상태 |
| --- | --- |
| KAIST 공개 공지 수집 (로그인 불필요) | ✅ `scripts/ingest_public_boards.py` |
| SSO 세미나/행사 캘린더 수집 | ✅ `scripts/ingest_seminars.py` (기본값: 폰 2단계 인증 수동 승인; 2026-10-16부터 이메일 인증번호 자동 수신으로 완전 무인화 실험 중) |
| 텍스트/링크 붙여넣기 → 마커 | ✅ `POST /analyze` |
| 프리페치 마커가 깔린 지도, 검색, 마커 상세 시트 | ✅ React + Kakao Maps 프론트엔드 |
| TTL 자동 만료 + 멀티데이 처리 | ✅ 경계 케이스 7가지 검증 |
| 건물 해석 실패 시 수동 위치 지정 | ✅ `PATCH /markers/{id}` + 입력 UI |
| 건물 참조 데이터 커버리지 | KAIST 건물 102개 (OSM 기반 + 수작업 별칭) |
| 회귀 테스트 | 122개 통과 (`pytest tests/ -v`, DB 격리) |
| 측정된 지연시간 (로컬) | `GET /markers` ~240ms · 검색 ~223ms · 추출+지오코딩 ~120ms — 목표 2초 대비 여유 |

### 스크린샷

<!-- 캡처한 PNG를 아래 이름으로 docs/images/ 에 넣으세요. -->

| 실시간 마커가 있는 지도 | 마커 상세 |
| --- | --- |
| ![지도 화면](./docs/images/map-view.png) | ![마커 상세 시트](./docs/images/marker-detail.png) |

| 검색 | 공지 입력 |
| --- | --- |
| ![검색 패널](./docs/images/search.png) | ![입력 화면](./docs/images/input-screen.png) |

### 알려진 한계 (이번 학기 개선 대상)

- **정규식 제목 추출에 한계가 있음.** 정규식 추출기는 원문에서 제목을 그대로 가져올 뿐, 불규칙한 제목을 요약·정제하지 못합니다. Claude 추출기가 필요합니다(API 결제 문제로 보류 — [§7](#7-llm-추출기-보류)).
- **순수 행정 공지가 지도에 올라올 수 있음.** 행정 공지 본문에 건물이 우연히 언급되면(예: 문의처 주소) 현재 규칙은 그것도 지도에 올립니다.
- **같은 건물의 여러 행사가 마커 1개로 합쳐짐.** 마커 클러스터링/오프셋이 아직 없음.
- **정확도가 아직 엄밀하게 측정되지 않음.** 122개 테스트는 회귀 검사지 정확도 점수가 아닙니다. 라벨링된 평가셋과 채점 하니스를 구축 중입니다 — [docs/EVALUATION.md](./docs/EVALUATION.md) 참고.

---

## 5. 아키텍처

```text
입력: 붙여넣은 텍스트 · 링크 · 예약 크롤링
        │
        ▼
  크롤러                  core/crawler.py
        │                   crawl_public_boards()   — KAIST 공개 API, 로그인 불필요
        │                   crawl_portal_seminars() — SSO + Selenium, 세미나 캘린더
        │                   fetch_notice_text(url)  — POST /analyze용 단일 페이지 fetch
        ▼
  엔티티 추출기            core/extractor.py  (EXTRACTOR_MODE 스위치)
        │                   extractor_regex.py  — 정규식, 현재 사용 중
        │                   extractor_claude.py — Claude 구조화 출력, 연동됨·비활성
        ▼
  Building Dictionary     maps/kaist/buildings.json + building_aliases.json
        ▼
  지오코더                core/geocoder.py  (출입구 노드 우선, centroid fallback)
        ▼
  TTL 마커 저장소          core/db.py + core/ttl_manager.py  (SQLAlchemy; DATABASE_URL로 SQLite → Postgres)
        ▼
  백엔드 API              api/main.py  (FastAPI)
        ▼
  프론트엔드              frontend/  (React + Vite + Kakao Maps SDK)
```

`core/schema.py`의 `Event` 모델이 모든 단계 사이의 계약입니다 — 두 추출기 모두 이걸 반환하고, 지오코더가 좌표 필드를 채우고, 저장소가 영속화하고, API가 직렬화합니다. 각 단계 구현 상세는 [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md).

### 기술 스택

| 레이어 | 기술 |
| --- | --- |
| 코어 | Python 3.11+ |
| 백엔드 | FastAPI + Uvicorn — `GET /markers`, `GET /markers/search`, `POST /analyze`, `PATCH /markers/{id}` |
| 추출 | 정규식(`core/extractor_regex.py`); Claude API(인터페이스 준비됨, 비활성) |
| 크롤링 | Requests, BeautifulSoup, Selenium |
| 저장소 | SQLAlchemy + SQLite, `DATABASE_URL`로 PostgreSQL 전환 가능 |
| 지도 | Kakao Maps API |
| 프론트엔드 | React + Vite |

---

## 6. 시작하기

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv venv
venv\Scripts\activate            # Windows; macOS/Linux는 source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env             # Kakao 키 채우기; EXTRACTOR_MODE=regex 유지
```

| 항목 | 요구사항 |
| --- | --- |
| OS | Windows 10+ / macOS / Linux (Ubuntu 22.04+) |
| Python | 3.11+ |
| Node.js | 18+ |
| API 키 | Kakao Maps (JS + REST). Anthropic은 보류 — [§7](#7-llm-추출기-보류). |

```bash
uvicorn api.main:app --reload                # 백엔드 — http://127.0.0.1:8000/docs
cd frontend && npm install && npm run dev    # 프론트엔드 — http://localhost:5173
python -m scripts.ingest_public_boards       # 공지 프리페치 (로그인 불필요)
python -m scripts.ingest_seminars            # 세미나 프리페치 (SSO 2FA 수동)
python -m scripts.debug_db                   # TTL 필터링 전 markers.db 확인
pytest tests/ -v                             # 회귀 테스트 122개 (DB 격리)
```

새로 클론하면 마커 저장소가 비어 있습니다 — 정상입니다. `ingest_*` 스크립트 중 하나를 돌리거나 `POST /analyze`로 채우세요.

프론트엔드는 `frontend/.env`에 `VITE_KAKAO_JS_KEY`가 필요하고, Kakao Developers 콘솔에서 (1) JS 키 발급, (2) 카카오맵 제품 활성화, (3) `http://localhost:5173`을 Web 플랫폼 origin으로 등록 — 이 셋 중 하나라도 빠지면 지도가 안 뜹니다.

프로젝트 구조: [docs/IMPLEMENTATION.md §2](./docs/IMPLEMENTATION.md).

---

## 7. LLM 추출기 (보류)

지금은 `EXTRACTOR_MODE=regex` 고정입니다. Anthropic API 키 발급에 필요한 결제 문제가 아직 해결되지 않았고, 곧 해결될 예정입니다. `core/extractor_claude.py`가 동일한 `extract_events(text) -> list[Event]` 계약을 이미 구현하고 있어서, 키가 생기면 `.env` 한 줄로 전환됩니다. 정규식 경로는 의도된 임시 대체지 최종 설계 목표가 아닙니다 — 추출 정확도 작업(§8)은 Claude 경로가 제목 추출과 "진짜 행사 장소 vs 우연히 언급된 주소" 구분에서 더 나을 것을 전제로 합니다.

---

## 8. 로드맵

1년짜리 수업 프로젝트입니다. 2026년 8월 스프린트로 완결된 로컬 데모를 냈고, 가을학기는 현장 검증과 일반화입니다.

| 단계 | 기간 | 산출물 | 상태 |
| --- | --- | --- | --- |
| **1 · 기반 구축** | 2026.4 – 8 | 정규식 파이프라인, Building Dictionary, 지오코더, TTL 저장소, FastAPI 백엔드 | 🟢 완료 |
| **2 · 통합** | 2026.8 | React + Kakao Maps 프론트엔드, 마커 상세/검색, E2E 검증, pytest 스위트 | 🟢 완료 |
| **3 · 현장 검증** | 2026.9 – 10 | 첫 배포; 캠퍼스 이벤트 2회 실사용 검증 + 정성 설문; 추출 정확도 측정 + 목표치 재설정([docs/EVALUATION.md](./docs/EVALUATION.md)); 결제 해결 시 Claude 추출기; 핀 겹침 처리; 크라우드 검증(확인/신고)·혼잡도 self-report·분실물 신고 파일럿 | 🟡 진행 중 |
| **4 · 일반화** | 2026.11 – 12 | 고정/변동 레이어 모델, 개인화, 두 번째 환경 실험, 범용 엔진 문서화, 커뮤니티 계층 설정 추상화(`IDENTITY_MODE`) | ⚪ 예정 |

상세 계획: [docs/IMPLEMENTATION.md §4](./docs/IMPLEMENTATION.md).

---

## 9. 프로젝트 정보

| | |
| --- | --- |
| **개발자** | Inji Jung ([@recogin](https://github.com/recogin)) |
| **소속** | KAIST |
| **이메일** | <dlszing13@kaist.ac.kr> |
| **라이선스** | [MIT](./LICENSE) |

버그 리포트·적용 문의는 [Issues](../../issues)로 — 사용한 입력, 기대 동작 vs 실제 동작, 실행 환경을 포함해주세요.

### 버전 이력

| 버전 | 날짜 | 내용 |
| --- | --- | --- |
| v0.1.0 | 2026-08 | 정규식 파이프라인: 크롤러 + 추출기 + 지오코더 + TTL 저장소 + FastAPI 백엔드 |
| v0.2.0 | 2026-08 | React + Kakao Maps 프론트엔드, 마커 상세/검색, E2E + TTL/멀티데이 검증 |
| v0.2.1 | 2026-08 | 로컬 데모 폴리싱, 학기 인수인계 문서, pytest 스위트, 건물 사전 커버리지 |
| v0.3.0 (진행 중) | 2026 가을 | 첫 배포, 현장 검증, 추출 정확도 측정 |
