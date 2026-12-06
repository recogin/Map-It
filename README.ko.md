# Map-It

> **흩어진 공지를 지도 한 장으로.**
> 행사·공지 글에서 장소와 시간을 자동으로 찾아, 지금 유효한 것만 지도에 보여줍니다.

[![Python](https://img.shields.io/badge/Python-3.14-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-Cloudflare%20Workers%20%2B%20D1%20%EC%8B%A4%EB%B0%B0%ED%8F%AC%20%EC%9A%B4%EC%98%81%20%EC%A4%91-brightgreen.svg)](https://mapit.recogin.workers.dev)

English: [README.md](./README.md)

[실시간 KAIST 지도 열기 →](https://mapit.recogin.workers.dev)

---

## 1. 문제

사람들이 장소를 공유하는 곳은 거의 항상 지도가 아니라 '글'입니다. 그리고 그 글은 지도와 따로 놀아요.

동아리는 행사를 인스타그램에 올리고, 학과 행정실은 세미나 정보를 메일로 보내고, 시설팀은 공사 안내를 포털에 게시합니다. 축제 부스 배치도는 그때그때 찾아야 하고요. 매번 읽는 사람이 똑같은 수작업을 합니다:

```text
글 읽기 → 여기가 어디인지 파악 → 지도 앱 열기 → 검색 → 이동
```

Google·Kakao·Naver 지도는 '고정된 건물'에는 강하지만 '변동하는' 정보 — 오늘 열리는 행사, 이번 주 통제 구간, 토요일에만 있는 팝업 — 는 담지 못합니다. 그 레이어는 지도에 올라오지 못한 채 글 속에 갇혀 있고, 모든 사람이 같은 검색을 반복합니다.

Map-It은 우선 KAIST 구성원의 문제에 집중합니다. 흩어진 공지를 지도와 대조하는 수고를 줄여, 캠퍼스에서 어디로 언제 가야 할지 판단하도록 돕는 것이 목표입니다. 수집·지도 엔진이 다른 캠퍼스로 옮겨갈 수 있는지는 별도 실증으로 확인할 가설이지, 처음부터 모든 장소에 같은 제품이 필요하다는 전제는 아닙니다.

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

1. **수집** — KAIST 공지를 가져오고, 사용자 제보는 자동 처리에 성공하면 지도에 반영합니다.
2. **읽기** — 원문에서 날짜, 시간, 건물, 호실을 추출합니다.
3. **위치 결정** — 건물을 실제 좌표로 변환합니다(가능하면 출입구 단위). 코드가 없으면 이름/별칭 사전으로 보정합니다("KI빌딩" → "E4").
4. **표시** — 지도에 마커를 찍고, 팝업에 호실·층을 넣습니다. 행사 종료 시각이 지나면 마커는 자동으로 만료되고, 멀티데이 행사는 기간 내내 유지됩니다.

사용자는 4단계 검색 대신 지도 하나만 엽니다.

**KAIST 우선, 이식성은 실증으로.** 현재 서비스는 KAIST 캠퍼스에 맞춰 운영합니다. 수집·지도 엔진이 다른 캠퍼스에도 통하는지는 별도 검증 후 판단합니다. [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md) 참고.

---

## 4. 지금까지의 결과

서비스는 Cloudflare Workers + D1에서 [실배포 운영 중](https://mapit.recogin.workers.dev)입니다. 수집·정보 보강 작업은 로컬/GitHub Actions에서 실행하고, 배포 앱은 캠퍼스 행사와 공사·통제 구간을 보여줍니다.

| 항목 | 상태 |
| --- | --- |
| KAIST 공지 수집 및 마커 반영 | ✅ 로컬/GitHub Actions 파이프라인 → Cloudflare D1 |
| SSO 세미나/행사 캘린더 수집 | ✅ 이메일 OTP 무인 실행 중. 포털/Selenium 오류는 간헐적으로 확인 필요 |
| 실시간 캠퍼스 지도, 일정, 검색, 마커 상세 | ✅ React + Kakao Maps 프론트엔드 |
| 분류·식사 필터, 분류별 핀, 관심 설정 | ✅ 지도·일정에서 사용 가능 |
| Google Calendar 추가와 여러 장소 행사 묶기 | ✅ 사용 가능 |
| 공사·통제 구간 | ✅ 유효 기간에 지도에 표시 |
| 마커 신고와 사용자 제출 자동 처리 큐(글·링크·인스타그램 게시글) | ✅ Cloudflare Worker + D1 |
| Dooray 메일 포스터 이미지 OCR | ✅ Tesseract(전처리 튜닝), 본문에 없는 일시·장소 보완 |
| 소스 간 중복 판정 | ✅ 제목·날짜 규칙 + LLM 2차 판정 |
| TTL 자동 만료 + 멀티데이 처리 | ✅ 회귀 테스트로 검증 |
| 건물 참조 데이터 커버리지 | KAIST 건물 114개 (OSM 기반 + 수작업 별칭) |
| 자동 검사 | ✅ pytest 스위트가 GitHub Actions에서 실행 |
| 추출 정확도 평가 | 🟡 채점 하니스 + 골드셋 16건(예비 기준선) |

Worker가 Dooray 메일과 사용자 제출 큐를 매시 처리하고, 공개 게시판·포털은 매일
10:00 KST에 수집합니다. 식사 태그도 매일 수집 뒤 보강합니다. 분류와 사후 검증은
아직 로컬 예약 작업에서 실행합니다. Gemini 경로는 KVPN이 필요 없고, 학과 LLM
서버 경로는 KVPN이 필요합니다. 전체 시간표는 [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

### 스크린샷

2026-12-02 라이브 서비스 캡처입니다.

| 실시간 마커가 있는 지도 | 마커 상세 |
| --- | --- |
| ![지도 화면](./docs/images/map-view.png) | ![마커 상세 시트](./docs/images/marker-detail.png) |

| 검색 | 제보 선택 |
| --- | --- |
| ![검색 결과](./docs/images/search.png) | ![제보 선택](./docs/images/report-options.png) |

### 알려진 한계

- **추출 정확도는 예비 측정 단계.** 채점 하니스는 있지만 골드셋이 16건으로 목표(30~50건)보다 작고 Dooray 메일에 편중돼 있습니다 — [docs/EVALUATION.md](./docs/EVALUATION.md) 참고.
- **공지 하나에 행사 여러 개가 있으면 자동으로 나누지 못함.** 정규식 추출기는 한 행사로 처리하므로, 관리자 화면에서 직접 나눕니다.
- **포털 수집은 간헐적으로 실패할 수 있음.** 이메일 OTP 무인화는 운영 중이나 포털/Selenium 오류를 계속 확인하고 필요하면 재실행해야 합니다.
- **일부 건물 좌표는 중심점.** 모든 건물의 출입구 좌표가 있는 것은 아닙니다.

---

## 5. 아키텍처

```text
KAIST 공지 · 자동 처리되는 사용자 제보
        │
        ▼
  수집 + 정보 추출           로컬 / GitHub Actions
        │                    정규식: 날짜·시간·건물·호실
        │                    Tesseract OCR: Dooray 메일 포스터 이미지
        │                    Gemini 또는 학과 LLM: 제목·종류·요약 보강
        ▼
  KAIST 건물 사전 + 지오코딩
        ▼
  Cloudflare D1             행사·구간 데이터
        ▼
  Cloudflare Worker         읽기/쓰기 API + 정적 프론트엔드
        ▼
  KAIST 캠퍼스 지도         지도 · 일정 · 검색 · 제보
```

수집 파이프라인과 배포 Worker는 역할이 다릅니다. 자세한 내용은 [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md), [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md)를 참고하세요.

### 기술 스택

| 레이어 | 기술 |
| --- | --- |
| 코어 | Python 3.14 (CI 기준) |
| 배포 API + 데이터 | Cloudflare Workers + D1 |
| 수집 파이프라인 | Python; 날짜·시간·장소 정규식 추출 |
| 정보 보강 | 제목·종류·요약을 보강하는 Gemini API 또는 학과 LLM 작업 |
| 크롤링 | Requests, BeautifulSoup, Selenium |
| OCR | Tesseract (`kor+eng`) |
| 로컬 파이프라인 저장소 | SQLAlchemy + SQLite |
| 지도 | Kakao Maps API |
| 프론트엔드 | React + Vite |

---

## 6. 시작하기

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv .venv
# Codespaces/macOS/Linux:
source .venv/bin/activate
# Windows PowerShell은 대신 다음 명령:
# .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
cp .env.example .env              # 로컬 키 설정; EXTRACTOR_MODE=regex 유지
```

| 항목 | 요구사항 |
| --- | --- |
| OS | Windows 10+ / macOS / Linux (Ubuntu 22.04+) |
| Python | 3.14 (CI에서 검증하는 버전) |
| Node.js | 22.12+ |
| API 키 | 지도용 Kakao Maps JS 키. Gemini는 로컬 정보 보강에 선택 사항이며 키를 커밋하지 마세요. |

```bash
uvicorn api.main:app --reload                # 백엔드 — http://127.0.0.1:8000/docs
cd frontend && npm install && npm run dev    # 프론트엔드 — http://localhost:5173
python -m scripts.ingest_public_boards       # 공지 프리페치 (로그인 불필요)
python -m scripts.ingest_seminars            # 세미나 프리페치 (KAIST 로그인/OTP 설정 필요)
python -m scripts.debug_db                   # TTL 필터링 전 markers.db 확인
pytest tests/ -v                             # 회귀 테스트 (DB 격리)
```

로컬 FastAPI 개발 앱의 마커 저장소는 처음에 비어 있습니다 — 정상입니다. `ingest_*` 스크립트나 `POST /analyze`로 채우세요.

로컬 프론트엔드는 `frontend/.env`에 `VITE_KAKAO_JS_KEY`가 필요하고, Kakao Developers 콘솔에서 (1) JS 키 발급, (2) 카카오맵 제품 활성화, (3) `http://localhost:5173`을 Web 플랫폼 origin으로 등록 — 이 셋 중 하나라도 빠지면 로컬 지도가 안 뜹니다.

프로젝트 구조: [docs/IMPLEMENTATION.md §2](./docs/IMPLEMENTATION.md).

---

## 7. 추출과 정보 보강

날짜·시간·건물·호실은 `EXTRACTOR_MODE=regex` 정규식 경로에서 추출합니다. 별도 LLM
작업은 제목·종류·요약을 보강하고 추출값을 사후 검증하지만, 구조화 추출을 대체하지
않습니다. `core/llm_ts.py`는 `GOOGLE_API_KEY`가 있으면 Gemini, 없으면 학과 TS 서버를
사용합니다. 이는 요청 실패 뒤 자동 전환이 아니라 환경변수로 고르는 방식입니다.
빈칸 보완은 두 가지뿐입니다. 정규식이 시간을 전혀 못 찾은 마커는 LLM이 원문에서
시간을 채우고(채운 건은 Slack으로 알림), 장소가 비어 있으면 포스터 이미지를 OCR해
정규식을 다시 적용합니다. 정규식 실패 건 전체를 LLM으로 다시 추출하는 fallback은
없습니다.
[docs/EVALUATION.md](./docs/EVALUATION.md)를 참고하세요.

---

## 8. 로드맵

1년짜리 수업 프로젝트입니다. 2026년 9월부터 실배포로 운영 중이며, 지금은 KAIST 데이터의 정보 품질에 집중합니다.

| 단계 | 기간 | 산출물 | 상태 |
| --- | --- | --- | --- |
| **1 · 기반 구축** | 2026.4 – 8 | 정규식 파이프라인, Building Dictionary, 지오코더, TTL 저장소, 로컬 FastAPI 도구 | 🟢 완료 |
| **2 · 통합** | 2026.8 | React + Kakao Maps 프론트엔드, 마커 상세/검색, E2E 검증, pytest 스위트 | 🟢 완료 |
| **3 · KAIST 검증** | 2026.9 – 12 | 실배포 운영, 수집 소스 확대(Dooray 메일·제보·인스타 링크), 포스터 OCR, LLM 보강, 평가 하니스([docs/EVALUATION.md](./docs/EVALUATION.md)) | 🟡 진행 중 |
| **4 · 이식성 실증** | 일정 재조정 | 수집·지도 엔진이 다른 캠퍼스에도 적용되는지 확인하고, 근거를 바탕으로 KAIST 밖의 확장 범위 결정 | ⚪ 미착수 |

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
| v0.3.0 (진행 중) | 2026 가을 | Cloudflare Workers + D1 배포, Dooray·제보·인스타 소스, 포스터 OCR, LLM 보강, 평가 하니스 |
