# Map-It

> **흩어진 공지를 지도 한 장으로.**
> 행사·공지 글에서 장소와 시간을 자동으로 찾아, 지금 유효한 것만 지도에 보여줍니다.

[![Python](https://img.shields.io/badge/Python-3.14-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-Cloudflare%20Workers%20%2B%20D1%20%EC%8B%A4%EB%B0%B0%ED%8F%AC%20%EC%9A%B4%EC%98%81%20%EC%A4%91-brightgreen.svg)](https://mapit.recogin.workers.dev)

English: [README.md](./README.md)

---

## 1. Map-It이란?

Map-It은 텍스트로 흩어진 행사 공지를 읽어 **언제·어디서**를 뽑아내고, 그 행사를
캠퍼스 지도 위 마커로 보여주는 서비스입니다.

- **자동 수집** — 학교 공지, 메일, 사용자가 붙여 넣은 글·링크를 가져옵니다.
- **추출** — 원문에서 날짜·시간·건물·호실을 뽑고, 건물을 실제 좌표(가능하면 출입구)로 바꿉니다.
- **지금 유효한 것만** — 행사가 끝나면 마커가 자동으로 사라지고, 여러 날 행사는 기간 내내 남습니다.
- **현재 KAIST 캠퍼스에서 운영 중** — 2026년 9월부터 Cloudflare Workers + D1로 실서비스 중입니다.

**▶ 직접 써 보기: [mapit.recogin.workers.dev](https://mapit.recogin.workers.dev)** (모바일·PC 브라우저, 로그인 불필요)

| 실시간 마커가 있는 지도 | 마커 상세 |
| --- | --- |
| ![지도 화면](./docs/images/map-view.png) | ![마커 상세 시트](./docs/images/marker-detail.png) |

| 검색 | 제보 선택 |
| --- | --- |
| ![검색 결과](./docs/images/search.png) | ![제보 선택](./docs/images/report-options.png) |

_2026-12-02 라이브 서비스 캡처._

---

## 2. 문제와 KAIST 사례

사람들이 장소를 공유하는 곳은 거의 항상 지도가 아니라 '글'입니다. 동아리는 행사를
인스타그램에 올리고, 학과는 세미나 정보를 메일로 보내고, 시설팀은 공사 안내를 포털에
게시합니다. 읽는 사람은 매번 같은 수작업을 합니다:

```text
글 읽기 → 여기가 어디인지 파악 → 지도 앱 열기 → 검색 → 이동
```

상용 지도는 '고정된 건물'에는 강하지만 오늘 열리는 행사, 이번 주 통제 구간 같은
'변동하는' 정보는 담지 못합니다. Map-It은 그 레이어를 지도에 올립니다.

첫 검증 무대는 KAIST 캠퍼스입니다. 문제가 뚜렷하고 측정할 수 있기 때문입니다.

> KAIST 재학생 41명 설문:
>
> - **97.5%** 가 위치 인식 캠퍼스 지도를 사용하겠다고 응답
> - **가장 큰 불편:** 공지에 건물 번호는 있는데 호실·층이 없어서, 도착해서도 헤맴
> - **그다음:** 공지 플랫폼과 지도 앱을 번갈아 열어야 하는 번거로움

KAIST는 행사를 공개 알림 API, SSO 로그인이 필요한 세미나/행사 캘린더, 교내 메일,
동아리 인스타그램 등 여러 채널로 알리지만, 그중 어느 것도 지도에 올리지 않습니다.

---

## 3. 아키텍처

```text
공지 소스 (공개 게시판 · 포털 · 메일 · 사용자 제보)
        │
        ▼
  수집 + 정보 추출           로컬 / GitHub Actions (Python)
        │                    정규식: 날짜·시간·건물·호실
        │                    Tesseract OCR: 메일 첨부 포스터 이미지
        │                    LLM(Gemini): 제목·종류·요약 보강
        ▼
  건물 사전 + 지오코딩        maps/<캠퍼스>/buildings.json, OSM 출입구 좌표
        ▼
  Cloudflare D1             행사·구간 데이터
        ▼
  Cloudflare Worker         읽기/쓰기 API + 정적 프론트엔드 + 예약 실행
        ▼
  캠퍼스 지도 (React)        지도 · 일정 · 검색 · 제보
```

수집 파이프라인(Python)과 배포 Worker(JavaScript)는 역할이 나뉩니다. Worker가 매시
메일·제보 처리를, 매일 10:00 KST에 공개 게시판·포털 수집을 GitHub Actions로 실행합니다.
자세한 내용은 [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md),
[docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md).

### 구성요소별 현황

| 구성요소 | 상태 |
| --- | --- |
| 공개 게시판·포털 세미나 수집 → 마커 반영 | ✅ 매일 자동 실행. 포털은 이메일 OTP 무인 로그인, 간헐 오류는 감시 중 |
| 교내 메일 수집 + 첨부 포스터 OCR | ✅ 매시 실행. Tesseract(전처리 튜닝)로 본문에 없는 일시·장소 보완 |
| 사용자 제보 자동 처리(글·링크·인스타그램 게시글) | ✅ Cloudflare Worker + D1 큐 |
| 소스 간 중복 판정 | ✅ 제목·날짜 규칙 + LLM 2차 판정 |
| 지도·일정·검색·마커 상세 | ✅ React + Kakao Maps |
| 분류·식사 필터, 분류별 핀, 관심 설정, Google Calendar 추가 | ✅ |
| 공사·통제 구간 | ✅ 유효 기간 동안 선·핀으로 표시 |
| TTL 자동 만료 + 여러 날 행사 | ✅ 회귀 테스트로 검증 |
| 건물 사전 | KAIST 건물 114개 (OSM 기반 + 수작업 별칭) |
| 자동 검사 | ✅ pytest 스위트, GitHub Actions에서 실행 |
| 추출 정확도 평가 | 🟡 골드셋 32건 — 재현율 100%(23/23), 정밀도 88%, 날짜·시각·건물 모두 정확 78%(대전 캠퍼스 행사 90%) — 아래 3-1과 [docs/EVALUATION.md](./docs/EVALUATION.md) |

### 기술 스택

| 레이어 | 기술 |
| --- | --- |
| 수집·추출 | Python 3.14, 정규식, Requests, BeautifulSoup, Selenium |
| OCR | Tesseract (`kor+eng`) |
| 정보 보강 | Gemini API |
| 배포 API + 데이터 | Cloudflare Workers + D1 (+ R2 이미지) |
| 로컬 개발 API | FastAPI + SQLAlchemy + SQLite |
| 프론트엔드 | React + Vite + Kakao Maps API |

### 3-1. 운영 결과 (2026-12 기준)

2026년 9월부터 운영한 결과입니다. 숫자는 집계 범위와 기간을 함께 적었고, 기록이 중간부터
남은 항목은 최소치입니다.

| 지표 | 측정한 것 | 값 |
| --- | --- | --- |
| 이용자 수 | 배포 링크로 들어온 방문자 (11.11~12.2, 최소치) | 107명 |
| 재방문 이용자 | 위 이용자 중 2일 이상 방문 | 8명 |
| 지도 등록 행사 수 | 9월 이후 지도에 올라간 행사 (최소치) | 223건+ |
| 매시 수집 성공률 | 메일·제보 작업 1,281 / 1,284회 성공 (9.30~) | 99.8% |
| 매일 수집 성공률 | 포털·게시판 작업 34 / 37회 성공 (11월~) | 92% |

자동 수집으로 새로 지도에 오르는 행사는 평일 하루 평균 3.65건입니다(11.9~12.9, 중복 제거 후).
유입 채널은 신입생 단체방 58명, 지인 21명, 인스타그램 14명, 동아리 14명이었습니다.

추출 정확도(실제 KAIST 공지 32건, 사람이 작성한 정답 기준, 정규식 단독):

| 지표 | 측정한 것 | 값 |
| --- | --- | --- |
| 재현율 | 지도에 올려야 할 공지 23건 중 찾아낸 비율 | 100% |
| 정밀도 | 행사로 판별한 26건 중 실제 행사 공지 비율 | 88% |
| 핵심 정보 완전 일치율 | 날짜·시각·건물 모두 정답 (대전 18/20, 전체 78%) | 90% |
| OCR 시작일 정답률 | 포스터 27장, 튜닝 전 9장 → 후 17장 | 33→63% |

평가하며 찾은 추출 오류 3건(시각 표기, 호관·호실 혼동, 행사 유형 누락)은 고쳤습니다.

학교 축제 적용: 2026년 9월 두 학교 연합 축제 기간에 경기장·부스 등 행사 마커 15건을
올리고 조기 종료·장소 변경을 현장에서 반영했습니다. 상대 학교 장소는 좌표만 넣어 같은 지도에
띄웠습니다. 시범 설문(응답 5건, 참고용) 결과 사용성(SUS) 82.0점, 작업 부하(Raw NASA-TLX)
36.3점이었습니다.

### 알려진 한계

- **추출 정확도 표본이 작음.** 골드셋 32건으로 목표 범위(30~50건)의 하한이고 메일 공지 비중이 큽니다.
- **공지 하나에 행사 여러 개가 있으면 자동으로 나누지 못함.** 관리자 화면에서 직접 나눕니다.
- **다른 캠퍼스 자동 수집은 미검증.** 축제 때 다른 학교 장소를 지도에 띄운 건 좌표를 직접 넣은 경우이고, 수집기까지 옮겨 본 적은 없습니다.
- **포털 수집은 간헐적으로 실패할 수 있음.** 포털/Selenium 오류를 감시하고 필요하면 재실행합니다.
- **일부 건물 좌표는 중심점.** 모든 건물의 출입구 좌표가 OSM에 있는 것은 아닙니다.

---

## 4. 시작하기 (개발자용)

KAIST 계정이 없어도 핵심인 **공지 글 → 일시·장소·좌표 추출**은 바로 돌려볼 수 있습니다.
교내 전용 소스(포털·교내 메일)만 KAIST 계정이 필요합니다.

| 하고 싶은 것 | 필요한 것 |
| --- | --- |
| 공지 글에서 일시·장소 추출, 로컬 API | Python 3.14만 (키 불필요) |
| 로컬에서 지도 화면 보기 | Node.js 22.12+, Kakao Maps JS 키 |
| KAIST 공개 게시판 수집 | 키 불필요 (KAIST 공개 Open API) |
| 제목·종류·요약 LLM 보강 | `GOOGLE_API_KEY`(Gemini), 선택 사항 |
| 포털 세미나·교내 메일 수집 | KAIST 계정 — 외부 사용자는 해당 없음 |

### 4-1. 설치

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
cp .env.example .env               # 기본값 그대로 두면 됨 (EXTRACTOR_MODE=regex)
```

### 4-2. 공지 글 하나 분석해 보기

```bash
uvicorn api.main:app --reload      # http://127.0.0.1:8000/docs 에서도 시험 가능
```

```bash
curl -X POST http://127.0.0.1:8000/analyze \
  -H "Content-Type: application/json" \
  -d '{"text": "[세미나] 대규모 언어모델의 추론\n일시: 2026년 12월 15일(화) 16:00-17:30\n장소: KI빌딩(E4) 1층 퓨전홀"}'
```

결과(일부):

```json
{
  "date_start": "2026-12-15", "time_start": "16:00", "time_end": "17:30",
  "building_code": "E4", "building_name": "홍&박 KI빌딩 (E4)", "room": "1층 퓨전홀",
  "lat": 36.3683186, "lng": 127.363418, "geocode_source": "osm_entrance"
}
```

"KI빌딩"이라는 별칭이 건물 사전에서 `E4`로 풀리고, OSM 출입구 좌표가 붙습니다.
`{"url": "..."}`로 공지 페이지 링크를 넘길 수도 있습니다. 결과는 로컬 `maps/kaist/markers.db`에 저장됩니다.

### 4-3. 지도 화면 띄우기

```bash
cd frontend && npm install && npm run dev    # http://localhost:5173
```

`frontend/.env`에 `VITE_KAKAO_JS_KEY`가 필요합니다. [Kakao Developers](https://developers.kakao.com/)에서
(1) JS 키 발급, (2) 카카오맵 제품 활성화, (3) `http://localhost:5173`을 Web 플랫폼으로 등록하세요.
하나라도 빠지면 지도가 뜨지 않습니다.

### 4-4. 그 밖의 명령

```bash
python -m scripts.ingest_public_boards       # KAIST 공개 게시판 수집 (로그인 불필요)
python -m scripts.debug_db                   # 로컬 마커 저장소 확인
pytest tests/ -v                             # 회귀 테스트 (실제 DB는 건드리지 않음)
```

프로젝트 구조: [docs/IMPLEMENTATION.md §2](./docs/IMPLEMENTATION.md).

---

## 5. 추출 파이프라인

공지 한 건은 아래 순서로 마커가 됩니다. 각 단계는 독립 모듈이라 따로 바꿀 수 있습니다.

| 단계 | 모듈 | 하는 일 |
| --- | --- | --- |
| 1. 본문 확보 | `core/crawler.py`, `core/ocr.py` | 공지 페이지·메일 본문을 가져오고, 포스터 이미지는 OCR로 글자로 바꿈 |
| 2. 구조화 추출 | `core/extractor_regex.py` | 정규식으로 날짜·시간·여러 날 범위·건물·호실 추출 |
| 3. 건물 → 좌표 | `core/geocoder.py` + `maps/<캠퍼스>/` | 별칭 사전으로 건물 코드를 정하고, OSM 출입구(없으면 건물 중심) 좌표를 붙임 |
| 4. 저장·만료 | `core/ttl_manager.py`, `core/dedup.py` | 중복을 합쳐 저장하고, 조회 시점에 끝난 행사를 걸러냄 |
| 5. 보강(선택) | `core/llm_ts.py` | 제목 다듬기·종류 분류·요약. 구조화 추출은 대체하지 않음 |

**왜 정규식인가.** 날짜·시간·건물·호실은 형식이 정해진 값이라 정규식이 빠르고, 비용이
없고, 결과를 설명할 수 있습니다. LLM은 형식이 없는 일(제목·분류·요약)에만 씁니다.
예외는 두 가지입니다. 정규식이 시간을 전혀 못 찾으면 LLM이 원문에서 시간을 채우고,
장소가 비어 있으면 포스터를 OCR한 뒤 정규식을 다시 적용합니다. `core/llm_ts.py`는
`GOOGLE_API_KEY`가 있으면 Gemini를, 없으면 자체 호스팅 서버를 씁니다(현재 운영은 Gemini만 사용).

**다른 캠퍼스에 붙이려면.** 코드보다 데이터를 바꿉니다 — `maps/<캠퍼스>/buildings.json`
(건물 좌표)과 `building_aliases.json`(별칭)을 만들고 `.env`의 `MAPIT_ENV`를 그 이름으로
바꾸면 됩니다. 수집기는 학교마다 새로 써야 합니다. 절차와 아직 패치가 필요한 부분은
[docs/OPERATOR_ONBOARDING.md](./docs/OPERATOR_ONBOARDING.md).

정확도 측정 방법은 [docs/EVALUATION.md](./docs/EVALUATION.md).

---

## 6. 버전 이력 및 후속 연구

### 버전 이력

| 버전 | 날짜 | 내용 |
| --- | --- | --- |
| v0.1.0 | 2026-08 | 정규식 파이프라인: 크롤러 + 추출기 + 지오코더 + TTL 저장소 + FastAPI 백엔드 |
| v0.2.0 | 2026-08 | React + Kakao Maps 프론트엔드, 마커 상세/검색, E2E + TTL/여러 날 행사 검증 |
| v0.2.1 | 2026-08 | 로컬 데모 다듬기, pytest 스위트, 건물 사전 커버리지 |
| v0.3.0 | 2026-09 ~ 12 | Cloudflare Workers + D1 실배포, 메일·제보·인스타그램 소스, 포스터 OCR, LLM 보강, 중복 판정, 평가 하니스 |
| — | 2026-12-09 | 데모데이 포스터 발표. 운영 결과·정확도 수치 집계(위 3-1) |

### 후속 연구

- **이식성 실증** — 수집·지도 엔진이 다른 캠퍼스의 공지·건물 데이터에서도 통하는지
  검증하고, 그 결과로 KAIST 밖 확장 범위를 정합니다. 후보 조사는 [docs/FIELD_SITES.md](./docs/FIELD_SITES.md).
- **추출 정확도 확정** — 골드셋을 30~50건으로 늘리고 소스를 고르게 섞어 필드별 목표치를 확정합니다.
- **공지 하나에 여러 행사** — 일정표형 공지·포스터를 행사 단위로 자동 분리합니다.
- **출입구 좌표가 부실한 지역** — OSM 출입구 데이터가 없는 건물의 좌표 정밀도를 높일 대안 소스를 검토합니다.

상세 계획과 열린 질문: [docs/IMPLEMENTATION.md §4·§6](./docs/IMPLEMENTATION.md).

---

## 7. 프로젝트 정보

| | |
| --- | --- |
| **개발자** | Inji Jung ([@recogin](https://github.com/recogin)) |
| **소속** | KAIST |
| **이메일** | <dlszing13@kaist.ac.kr> |
| **라이선스** | [MIT](./LICENSE) |

버그 리포트·적용 문의는 [Issues](../../issues)로 — 사용한 입력, 기대 동작 vs 실제 동작, 실행 환경을 포함해주세요.
