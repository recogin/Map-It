# Map-It

> **비정형 텍스트를 공간 인사이트로 변환하는 동적 매핑 엔진**

[![Python](https://img.shields.io/badge/Python-3.11+-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-%EB%A1%9C%EC%BB%AC%20%EB%8D%B0%EB%AA%A8%20%EA%B8%B0%EB%8A%A5%20%EC%99%84%EC%84%B1-brightgreen.svg)](https://github.com/recogin/Map-It)

> 📸 *로컬 데모 기능 완성(지도/검색/마커 상세/TTL) — Day 10 폴리싱 + 학기 인수인계 문서화 완료, 개강 전에 pytest 회귀 테스트 스위트와 Building Dictionary 커버리지 보완까지 추가로 마침.*

---

## 1. 프로젝트 개요

**Map-It**은 흩어진 텍스트 정보와 실제 지리적 맥락 사이의 간극을 잇는 **공간-텍스트 매핑 엔진**입니다. SNS 게시글, 공식 기관 공지, 임의의 웹 링크 등 어떤 비정형 데이터 소스든 입력하면, Map-It이 자동으로 공간·시간 엔티티를 추출하여 디지털 지도 위에 실시간 인터랙티브 레이어로 렌더링합니다.

Map-It은 **도메인에 종속되지 않는 범용 엔진**으로 설계되었습니다. 정보 파편화 문제를 겪는 복잡한 물리적 환경이라면 - 대학 캠퍼스, 기업 단지, 축제 부지, 도심 구역 등 - 핵심 파이프라인을 수정하지 않고도 적용할 수 있습니다. 첫 번째 실증 사례로 **KAIST 캠퍼스 배포**를 MVP 목표로 삼고 있습니다.

### Target Users

- **MVP (캠퍼스):** 실시간 이벤트·시설 정보를 제공하지 못하는 기존 정적 지도 서비스에 불만을 가진 학생 및 교직원
- **장기 목표:** 텍스트 정보를 공간적으로 시각화해야 하는 모든 위치 집약적 환경의 운영자 및 개발자

---

## 2. 문제 정의

현재, 대학 캠퍼스와 같은 하이퍼-로컬 환경에서 핵심 정보는 **공간-텍스트 파편화** 상태에 갇혀 있습니다:

- **정보 단절:**
  > *KAIST 학생·교직원 41명 대상 설문 결과: 97.5%가 위치 인식 캠퍼스 지도를 사용하겠다고 응답했으며, 가장 큰 불편함은 모호한 건물 단위 위치 정보와 공지 플랫폼·지도 앱을 오가야 하는 번거로움이었습니다.*

  동아리 행사, 학술 세미나, 시설 공사 등 주요 정보가 인스타그램이나 커뮤니티 게시판에 텍스트로만 공유됩니다. 사용자는 이 텍스트를 직접 해석한 뒤 별도의 지도 앱에서 위치를 다시 검색해야 합니다.

- **정적 지도의 한계:** Google, Kakao, Naver 등 상용 지도 서비스는 고정 시설을 표시하는 데 특화되어 있지만, 임시 행사, 팝업 부스, 갑작스러운 공사 구간처럼 '변동하는' 공간 정보는 반영하지 못합니다.

- **높은 인지 부하:** 위치 정보 하나를 파악하기 위해 다음과 같은 여러 단계 과정이 필요합니다:

  ```text
  게시글 읽기 → 위치 파악 → 지도 검색 → 이동
  ```

  이러한 과정은 이동과 시간 관리에서 큰 비효율로 이어집니다.

- **일반화 공백:** 이 문제를 도메인을 가로질러 해결 가능한 *파이프라인 문제*로 접근하는 도구가 현재 존재하지 않습니다. 현존하는 솔루션들은 너무 수동적이거나, 특정 환경에만 종속되어 있습니다.

---

## 3. 핵심 솔루션 및 혁신

Map-It은 다음의 핵심 혁신을 통해 "텍스트 노이즈"를 "실행 가능한 공간 신호"로 변환합니다:

- **비정형 → 공간 파이프라인:** 사용자가 텍스트(또는 지원되는 소스의 경우 URL)를 입력하면, 엔진이 자동으로 시공간 엔티티(날짜, 시간, 건물, 호실)를 추출하여 동적 지도 마커를 생성합니다.

- **Building Dictionary + Geocoding:** 건물 코드/이름을 KAIST 건물 참조 데이터(OSM 기반, 자동 수집이 놓친 이름은 수작업 별칭 테이블로 보완)를 통해 GPS 좌표로 변환합니다.

- **TTL(Time-To-Live) 마커:** 행사 예정 시각이 지나면 마커가 자동으로 만료·보관되어, 수동 관리 없이 지도를 항상 최신 상태로 유지합니다. 멀티데이 행사는 전체 기간 동안 마커가 유지됩니다.

- **범용 엔진 아키텍처:** 캠퍼스 배포는 첫 번째 적용 사례일 뿐, 목표가 아닙니다. 새로운 환경(타 대학, 기업 캠퍼스, 축제 부지)을 추가할 때 geocoding reference layer와 크롤러 대상만 교체하면 되며, 핵심 파이프라인 로직은 그대로 유지됩니다.

### 3.1 시스템 아키텍처 (현재)

```text
입력 (텍스트 붙여넣기, 또는 지원되는 소스의 경우 URL)
        │
        ▼
  크롤러                      ← core/crawler.py
        │                       - crawl_public_boards(): KAIST 공개 API, 로그인 불필요
        │                       - login_and_get_driver() + crawl_portal_seminars():
        │                         SSO + Selenium, 세미나/행사 캘린더용
        │                       - fetch_notice_text(url): POST /analyze용 단일 페이지 fetch
        ▼
  엔티티 추출기                ← core/extractor.py (모드 스위치)
        │                       - extractor_regex.py: 정규식 기반, 이번 스프린트에서 사용 중
        │                       - extractor_claude.py: Claude 구조화 출력,
        │                         연동은 돼있지만 ANTHROPIC_API_KEY 없어서 비활성
        ▼
  Building Dictionary          ← maps/kaist/buildings.json + building_aliases.json
        │
        ▼
  지오코더                     ← core/geocoder.py (entrance 노드 우선, centroid fallback)
        │
        ▼
  TTL 마커 저장소               ← core/db.py + core/ttl_manager.py (SQLAlchemy/SQLite)
        │
        ▼
  백엔드 API                   ← api/main.py (FastAPI)
        │
        ▼
  프론트엔드                   ← frontend/ (React + Vite), Kakao Maps SDK
                                 - 프리페치된 마커가 깔린 지도, 검색, 마커 상세
                                   바텀시트, 공지 텍스트/URL 입력 화면
```

> LLM 추출기 관련 참고: Anthropic API 키 발급에 필요한 재정(결제) 문제가 아직 해결되지 않아서, 이번 스프린트는 `EXTRACTOR_MODE=regex`로 고정합니다. `extractor_claude.py`는 동일한 인터페이스로 이미 구현돼 있어서, API 키가 생기면 `.env` 한 줄만 바꾸면 전환됩니다. 자세한 내용은 `CLAUDE.md` 참고.
>
> **정규식의 한계 — 행사 제목:** 정규식 추출기는 원문에서 제목을 있는 그대로 가져올 뿐이라("Event Title:" 라벨이 있으면 그 값, 없으면 첫 실질적인 줄), LLM처럼 다시 쓰거나 요약·정제하지 못합니다. 실제 테스트에서 발견된 구체적인 실패 케이스(임의의 줄 길이, 영문 날짜 형식, "◎ WEBSITE:" 줄로 시작하는 공지)들은 막아뒀지만, 정말 불규칙한 형식의 제목은 여전히 어색하게 나올 수 있습니다. 이건 Claude 추출기가 연동돼야 제대로 풀릴 문제로 보고 있습니다 — `docs/PROJECT_LOG.md`의 Day 9와 "다음 학기 할 일" 목록 참고.

---

## 4. 기술 스택

| 레이어 | 기술 | 역할 |
| --- | --- | --- |
| 핵심 언어 | Python 3.11+ | 백엔드 로직, 파이프라인 |
| 백엔드 API | FastAPI + Uvicorn | `GET /markers`, `GET /markers/search`, `POST /analyze` |
| 엔티티 추출 | 정규식(`core/extractor_regex.py`), Claude API(연동 완료, 비활성) | 날짜/시간/건물/호실 추출 |
| 웹 크롤링 | Requests, BeautifulSoup, Selenium | 공개 게시판 API + SSO 필요한 세미나 캘린더 |
| 데이터/저장소 | SQLAlchemy + SQLite (`DATABASE_URL`로 교체 가능) | TTL 만료 관리 포함 마커 저장소 |
| 지도 | Kakao Map API | 공간 렌더링, 커스텀 마커 |
| 프론트엔드 | React + Vite | 지도 화면, 마커 상세 시트, 검색, 텍스트/URL 입력 |
| 버전 관리 | Git / GitHub | 소스 관리 |

---

## 5. 요구사항

### 5.1 기능 요구사항

- **텍스트 → 공간 변환:** 비정형 입력에서 지리적 엔티티를 정확히 추출하고 대상 환경 내 GPS 좌표로 변환합니다.
- **레이어 관리:** 사용자가 카테고리별 On/Off 토글로 정보를 필터링할 수 있습니다.
- **소스 신뢰도 검증:** 공식 도메인(`.ac.kr`, `.gov`)의 데이터를 우선 처리하고, 미검증 소스는 플래그 처리 또는 하위 노출합니다.
- **동적 업데이트(TTL):** 행사 TTL 만료 시 마커를 자동으로 숨깁니다.
- **다중 환경 지원:** 대상 환경 전환(예: KAIST → 타 캠퍼스) 시 코드 변경 없이 설정 변경만으로 적용 가능합니다.
- **마커 내 호실 단위 정보:** 건물 단위 GPS 좌표에 호실·층 정보(예: "#1501", "4층 1433호")를 마커 팝업에 구조화된 텍스트로 함께 표시합니다.
- **멀티데이 행사 처리:** 여러 날에 걸친 행사는 date_start/date_end를 명시적으로 저장하고, 행사 기간 전체 동안 마커가 유지됩니다.
- **건물명 해석:** 원문에 건물 코드가 없을 때, 유지 관리되는 이름→코드 사전(예: "KI빌딩" → "E4")으로 별칭을 해석한 뒤 지오코딩합니다.

### 5.2 비기능 요구사항

- **소요 시간:** End-to-end 파이프라인(입력 → 마커 렌더링)이 2초 이내 완료됩니다.
- **확장성:** 핵심 엔진 변경 없이 새로운 환경을 추가할 수 있습니다.
- **사용성:** 텍스트/링크 입력부터 지도 시각화까지 원클릭 경험을 제공합니다 — GIS 지식이 없어도 사용 가능합니다.

### 5.3 성공 지표 (MVP)

| 지표 | 목표 |
| --- | --- |
| 건물 코드 추출 정확도 | ≥ 90% |
| 호실/층 정보 추출 정확도 | ≥ 85% |
| 멀티데이 행사 날짜 범위 정확도 | ≥ 95% |
| End-to-end 소요 시간 (입력 → 마커 렌더링) | < 2초 |
| MVP 출시 시 지원 레이어 카테고리 수 | ≥ 3개 (이벤트, 공사, 공지) |
| MVP 출시 시 지원 환경 수 | 1개 (KAIST 캠퍼스) |

---

## 6. 프로젝트 로드맵

1년짜리 학교 프로젝트 수업 과제이며, 2주짜리 개발 스프린트가 아닙니다. 현재 스프린트(2026년 8월, 평일 10일 × 4시간)의 목표는 **완결된 로컬 데모**이고, 실제 배포는 가을학기 중간고사 이후로 예정돼 있습니다. Day별 상세 이력은 `docs/PROJECT_LOG.md` 참고.

| 단계 | 기간 | 주요 산출물 | 상태 |
| --- | --- | --- | --- |
| **Phase 1: 기반 구축** | 2026년 4월 – 8월 | 레포 구성, 정규식 추출 파이프라인, Building Dictionary, 지오코더, TTL 마커 저장소, FastAPI 백엔드 | 🟢 완료 (Day 1~5) |
| **Phase 2: 통합** | 2026년 8월 | 프론트엔드(React+Vite+Kakao Maps), 마커 상세/검색 UI, 실제 KAIST 공지로 E2E 테스트, TTL/멀티데이 검증 | 🟢 완료 (Day 6~9) — Day 10 문서화/인수인계 + 개강 전 pytest 스위트/Building Dictionary 커버리지까지 전부 완료 |
| **Phase 3: 실증 검증** | 2026년 9월 – 10월 | 가을학기 중간고사 이후 실배포, 이벤트 정확도 및 혼잡도 매핑 피드백 수집 | ⚪ 예정 |
| **Phase 4: 일반화** | 2026년 11월 – 12월 | 엣지 케이스 NLP 개선(Claude API 추출기 전환 포함), 범용 엔진 문서화 | ⚪ 예정 |

---

## 7. 시작하기

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv venv
venv\Scripts\activate          # Windows. macOS/Linux는 `source venv/bin/activate`
pip install -r requirements.txt
cp .env.example .env           # Kakao 키 채우기. EXTRACTOR_MODE는 regex로 유지
```

### 7.1 개발 환경

| 항목 | 버전 / 사양 |
| --- | --- |
| OS | Windows 10+ / macOS / Linux (Ubuntu 22.04+) |
| Python | 3.11+ |
| Node.js | 18+ (프론트엔드 빌드) |
| 필수 API 키 | Kakao Map API (JS + REST). Anthropic API는 보류 상태 — `CLAUDE.md` 참고. |

### 7.2 실행 방법

```bash
uvicorn api.main:app --reload        # 백엔드 — http://127.0.0.1:8000/docs
cd frontend && npm install && npm run dev   # 프론트엔드 — http://localhost:5173
python -m scripts.ingest_seminars    # 세미나 프리페치 (SSO 2FA 수동 승인 필요)
python -m scripts.ingest_public_boards  # 알림사항/학사공지 프리페치 (로그인 불필요)
python -m scripts.debug_db           # TTL 필터링 전 markers.db 원본 확인
```

### 7.3 프로젝트 구성

```text
Map-It/
├── core/
│   ├── crawler.py          # 공개 게시판 API + SSO 세미나 크롤러 + 단일 URL fetch
│   ├── extractor.py         # EXTRACTOR_MODE 스위치 (regex | claude)
│   ├── extractor_regex.py   # 정규식 기반 엔티티 추출 (사용 중)
│   ├── extractor_claude.py  # Claude 구조화 출력 추출 (연동 완료, 비활성)
│   ├── regex_utils.py       # 날짜/시간/건물코드/호실 정규식 헬퍼
│   ├── geocoder.py          # building_code → GPS (entrance 우선, centroid fallback)
│   ├── db.py                # SQLAlchemy 모델
│   ├── ttl_manager.py       # save_event() upsert, get_active_markers() TTL 필터
│   └── schema.py            # Event / EventList Pydantic 모델
├── api/
│   └── main.py               # FastAPI: GET /markers, GET /markers/search, POST /analyze
├── scripts/
│   ├── ingest_seminars.py      # SSO 로그인 → 크롤링(대상 주 지정 가능) → 합성 텍스트 조립 → 추출 → 저장
│   ├── ingest_public_boards.py # 공개 게시판 크롤링(로그인 불필요) → 추출 → 저장
│   └── debug_db.py             # markers.db 원본 진단 (TTL 필터링 전)
├── maps/kaist/
│   ├── buildings.json        # 생성된 건물 참조 데이터 (OSM Overpass) — 손으로 고치지 말 것
│   ├── building_aliases.json # 수작업 별칭 오버라이드 — 실제 별칭 소스
│   └── config.yaml
├── frontend/                 # React + Vite 앱 (Kakao Maps SDK)
│   └── src/
│       ├── components/
│       │   ├── MapView.jsx          # S3 — 지도, 프리페치 마커, 빈 상태/에러 처리
│       │   ├── MarkerDetailSheet.jsx # S5 — 마커 상세 바텀시트
│       │   ├── SearchPanel.jsx       # S4 — 검색창 + 결과
│       │   └── InputScreen.jsx       # S1 — 공지 텍스트/URL 입력, 수동 위치 지정
│       ├── api.js            # 백엔드 클라이언트
│       └── eventFormat.js    # 날짜/장소/길찾기 링크 공용 포맷터
├── archive/legacy/           # Day 1 이전 실험 코드, core/로 흡수됨 — 참고용
├── docs/PROJECT_LOG.md        # Day별 상세 이력과 설계 결정
├── requirements.txt
└── README.md
```

---

## 8. 개발자 정보

| | |
| --- | --- |
| **개발자** | Inji Jung |
| **소속** | KAIST |
| **GitHub** | [@recogin](https://github.com/recogin) |
| **이메일** | <dlszing13@kaist.ac.kr> |

---

## 9. 버그 리포트

버그 발견 시 [GitHub Issues](../../issues)에 아래 정보를 포함하여 등록해주세요:

- 입력값 (URL 또는 텍스트)
- 기대 동작 vs 실제 동작
- 오류 메시지 또는 스크린샷
- 실행 환경 (OS, Python 버전)

---

## 10. 참고 및 출처

- [Kakao Map API 문서](https://apis.map.kakao.com)
- [Anthropic Claude API 문서](https://docs.anthropic.com)
- [BeautifulSoup 문서](https://www.crummy.com/software/BeautifulSoup/bs4/doc)

---

## 11. 버전 및 업데이트

| 버전 | 날짜 | 내용 |
| --- | --- | --- |
| v0.1.0 | 2026-08 | 정규식 기반 파이프라인: 크롤러 + 추출기 + 지오코더 + TTL 저장소 + FastAPI 백엔드 (Day 1~5, KAIST) |
| v0.2.0 | 2026-08 | React + Kakao Maps 프론트엔드, 마커 상세/검색 UI, 실제 공지로 E2E 검증, TTL/멀티데이 검증 (Day 6~9) |
| v0.2.1 | 2026-08 | 로컬 데모 폴리싱 + 학기 인수인계 문서화 (Day 10) + pytest 스위트/Building Dictionary 커버리지 (개강 전) |
| v1.0.0 (예정) | 2026년 가을학기 중간고사 이후 | 실배포 |

---

## 12. Contributing

1인 프로젝트입니다 — [Issues](../../issues)를 통한 기여 및 피드백을 환영합니다.
다른 캠퍼스나 환경에 Map-It을 적용하는 데 관심이 있다면 자유롭게 Discussion을 열어주세요.

---

## 13. License

[MIT License](./LICENSE)
