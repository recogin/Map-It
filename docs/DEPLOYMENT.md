# Map-It — 배포 아키텍처

> 첫 실배포 대상: **제23회 포스텍-카이스트 학생대제전(POKA 2026) 2026-09-18~19 현장 검증.**
> 이슈 [#1](https://github.com/recogin/Map-It/issues/1), [#2](https://github.com/recogin/Map-It/issues/2),
> [#3](https://github.com/recogin/Map-It/issues/3).
>
> **개최지는 POSTECH(포항).** Map-It 지오 자산(`maps/kaist/`)은 KAIST 전용이라, 카포전
> 장소는 **손으로 큐레이션한 마커 세트**(경기장=공식 일정 텍스트, 부스=인스타 약도
> 기준 추정 좌표)를 D1에 직접 올려서 쓴다. 크롤러·정규식 추출·지오코딩 파이프라인은
> 이번 배포에서 전혀 타지 않는다. 프론트 구현 스펙: [`FRONTEND_POKA.md`](./FRONTEND_POKA.md).

---

## 1. 결정

**크롤러는 SSO 2FA 때문에 서버에서 못 돌린다.** 그래서 배포되는 "런타임"이
실제로 필요한 건 작은 읽기 API + 소량의 사용자 제보 처리뿐이다. FastAPI 전체를
24시간 띄울 이유가 없다.

| 조각 | 배포 위치 | 비고 |
| --- | --- | --- |
| 프론트엔드 (React/Vite 정적 빌드) | **Cloudflare Pages** | 무료·항상 켜짐. 현장에서 폰으로 열 때 콜드스타트 0 |
| 읽기 + 제보 API | **Cloudflare Worker** (JS/TS) | D1에서 읽기, 제보는 D1에 쓰기. 정규식 추출기 불필요 |
| 데이터 | **Cloudflare D1** | SQLite 방언 → `core/db.py` 스키마 거의 그대로 이식 |
| FastAPI + 정규식 추출 파이프라인 | **로컬 유지** | 사람이 크롤 → 추출 → 지오코딩 후 D1로 push 하는 **수집 도구**가 됨 |

Render/Fly에 FastAPI를 통째로 올리는 대안 대비 이점: 무료 티어 콜드스타트(첫
방문 ~50초)가 없고, 교수님이 권장한 플랫폼이며, 읽기 Worker 자체가 작다.

**Fallback(시간 없을 때):** 프론트=Pages + FastAPI를 Render 무료 + Render
Postgres에 통째로. 코드 변경 0, 반나절. 콜드스타트 감수하고 나중에 읽기 경로만
Worker로 이관.

---

## 2. 카포전 스코프 (의도적으로 최소)

부스·경기 장소는 공식 일정·인스타 약도로 공개돼 있어 **좌표를 수기로 찍어 마커
세트를 만들고 지도에 깔아둔다** (10~30곳 고정 세트). 현장에서 공지를 새로
입력받을 일은 없다 → `POST /analyze`(붙여넣기)는 이번 배포에서 제외.

현장에서 필요한 유일한 쓰기: **부스가 재료 소진 등으로 일찍 끝나는 경우를 위한
사용자 제보 창**, 그리고 **자유 의견 창**(지도 우하단 별도 버튼).

### 2.1 API (Worker)

| 엔드포인트 | 역할 |
| --- | --- |
| `GET /markers` | 활성 마커 (`expires_at > now`). 각 마커에 `ended_reports` 카운트 포함 |
| `GET /markers/search?q=` | 제목·건물·호실 부분 일치 |
| `POST /markers/{id}/report` | 사용자 제보 — `{ kind, note? }` |
| `POST /feedback` | 자유 의견 (운영자에게, 지도에 영향 없음) |
| `POST /admin/ingest` | 로컬 `push_to_d1.py` 전용 — 마커 배열 업서트. `Authorization: Bearer <secret>` |
| `GET /admin/reports`, `GET /admin/feedback` | 로컬 `pull_reports.py` 전용 — 현장 제보·의견 조회. Bearer |

`report.kind`:

- `ended` — "여기 벌써 끝났어요". `marker_reports`에 기록. N < 2면 "⚠ 종료 제보 N건"
  배지, **N ≥ 2면 마커를 회색 + "종료됨"으로 표시(지도에서 제거하지 않음).**
  회색 전환은 프론트가 `ended_reports` 카운트로 판단한다 —
  **Worker는 `expires_at`을 건드리지 않는다** (`postReport`의 자동 만료 블록 제거 대상,
  [`FRONTEND_POKA.md`](./FRONTEND_POKA.md) §5). 마커는 실제 행사 종료 시각까지 유지.
- `moved` — "위치가 바뀌었어요". `markers.location_changed = true`(기존 필드) →
  ⚠ 배지. 자동 숨김은 안 함(운영자 확인).
- `wrong` — "정보가 틀려요". 운영자 검토용 플래그만.

제보는 `(marker_id, kind, client_hash)` 유니크로 중복 방지 —
`client_hash = sha256(ip + user-agent)` 정도, 1인 1표.

### 2.2 D1 스키마 추가

기존 `markers` 테이블(`core/db.py` `MarkerRecord`)은 그대로. 추가:

```sql
CREATE TABLE marker_reports (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  marker_id    INTEGER NOT NULL,
  kind         TEXT    NOT NULL,          -- ended | moved | wrong
  note         TEXT,
  client_hash  TEXT,
  created_at   TEXT    NOT NULL,
  UNIQUE(marker_id, kind, client_hash)
);

CREATE TABLE feedback (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  message     TEXT NOT NULL,
  client_hash TEXT,
  created_at  TEXT NOT NULL
);
```

### 2.3 프론트엔드 요약

구현 스펙은 **[`FRONTEND_POKA.md`](./FRONTEND_POKA.md)** (단계별 P0~P3, 컴포넌트 규격,
환경변수, 백엔드 조율). 디자인: Figma `Map-It — 카포전 (POKA 2026)`
<https://www.figma.com/design/C4leDQBwBYIQ4p9sIvJft3>. 요약:

- API BASE → `VITE_API_BASE`(배포 Worker URL). 응답 형태는 FastAPI와 1:1.
- 공지 등록(`POST /analyze`) 진입점은 배포판에서 **숨김**(`VITE_ENABLE_INPUT=false`).
- 상세 시트 제보 버튼 2개 + 배지(⚠ 종료 제보 N건 / ⚠ 장소변경 / 종료됨).
  N ≥ 2면 마커 회색 + "종료됨"(지도 유지).
- **의견 보내기 = 지도 우하단 별도 버튼** → Feedback 바텀시트 → `POST /feedback`.
- 내 위치 + 거리(haversine) + 가까운 순 (이슈 #20). 기본 지도 중심 = **POSTECH**.

---

## 3. 수집·배포 플로우

```text
[로컬]  카포전 장소 큐레이션 JSON (경기장·무대·부스 좌표 수기)
          → scripts/push_to_d1.py  (Worker /admin/ingest, 시크릿 인증)
                                    │
                                    ▼
[Cloudflare]  D1  ◀── Worker (GET /markers, /search, POST report/feedback)
                                    │
                                    ▼
              Pages (프론트) ──▶ 사용자 (폰)
```

- 카포전엔 KAIST 수집 파이프라인(`ingest_public_boards` / `ingest_seminars` / core
  추출·지오코딩)을 쓰지 않는다 — 장소는 수기 좌표. 파이프라인은 카포전 후 KAIST
  상시 운영 때 복귀.
- 수집(상시 운영 시)은 사람이 로컬에서 실행. 결과만 D1로 올라감.
- `scripts/pull_reports.py`(신규)로 현장 제보·의견을 로컬에서 조회.
- 파이프라인 텔레메트리(`logs/pipeline.jsonl`)는 로컬 수집 시점에 그대로 남음.

---

## 4. 배포 체크리스트

**Worker + D1 — 라이브 (2026-09-11):** `https://mapit-api.dlszing13.workers.dev`
계정 `dlszing13@kaist.ac.kr`, D1 `mapit`(APAC, `824dfb86-…`). 6개 엔드포인트
전부 배포본에서 검증 (ingest·markers·한글 search·report ended 임계 만료·moved·feedback·admin).

- [x] Cloudflare 계정 · D1 `mapit` 생성 · 스키마 적용
- [x] Worker 배포 · `INGEST_SECRET` 설정 (`.env` 에 `MAPIT_WORKER_URL`/`MAPIT_INGEST_SECRET`)
- [x] `scripts/push_to_d1.py` / `pull_reports.py` — 검증 완료 (테스트 마커 12개 업로드됨)
- [ ] 프론트 [`FRONTEND_POKA.md`](./FRONTEND_POKA.md) P0, Pages 배포 → **라이브 URL 확보**
- [ ] `postReport` 자동 만료 블록 제거 (종료 제보 → 회색, [`FRONTEND_POKA.md`](./FRONTEND_POKA.md) §5)
- [ ] `wrangler.jsonc` `ALLOWED_ORIGIN` 을 Pages 도메인으로 좁히기
- [ ] **Kakao Developers → Web 플랫폼에 Pages 도메인 등록** (안 하면 401 domain mismatched) *(사용자)*
- [ ] D1 테스트 마커 비우고 카포전 장소 큐레이션 JSON(경기장=텍스트, 부스=인스타 약도 추정) → `push_to_d1`
- [ ] 현장 리허설: 폰에서 열기 · 내 위치 · 제보 → 배지 · N≥2 회색 전환 확인

---

## 5. 카포전 이후

- `POST /analyze` 를 다시 살릴지 결정 (붙여넣기 입력) — 정규식 추출기가 Python이라
  로컬/별도 인스턴스 프록시가 필요.
- SQLite→D1 이관이 검증되면 상시 운영으로 전환.
- Dooray 채널 수집(`docs/IMPLEMENTATION.md` §4-9) 착수.

---

## 6. 프론트엔드 작업 — `FRONTEND_POKA.md`

프론트 구현 스펙은 **[`docs/FRONTEND_POKA.md`](./FRONTEND_POKA.md)**로 이관했다
(단계별 P0~P3, 컴포넌트 규격, 환경변수표, 백엔드 조율 항목). 디자인 시스템·화면
목업은 Figma `Map-It — 카포전 (POKA 2026)`
<https://www.figma.com/design/C4leDQBwBYIQ4p9sIvJft3> (Foundations / Components / Screens),
토큰은 `frontend/src/styles/tokens.css`.

핵심만:

- **P0 = 1차 배포** — `api.js` BASE를 `VITE_API_BASE`로, 공지 등록 숨김 플래그,
  `tokens.css` 연결, Pages 배포 → **라이브 URL**. Worker가 이미 라이브
  (`https://mapit-api.dlszing13.workers.dev`)라 바로 붙일 수 있다.
- **P1** 제보 버튼 2개 + `reportMarker` + `localStorage` 중복방지 / 배지(⚠ 종료 제보 N건 ·
  ⚠ 장소변경 · 종료됨) / 의견 시트 + `sendFeedback`.
- **P2** `geo.js`(haversine) / 내 위치 버튼 + 파란 점 / 지도 컨트롤 버튼 클러스터
  (내 위치 · 의견 · [숨김]공지) / 거리 표시 + "가까운 순" 토글.
- **P3** 마커를 전부 CustomOverlay 핀으로 통일 (활성 초록 / 종료 회색+"종료됨" /
  선택 / 겹침) · 카포전 라벨 칩 · 반응형 · 빈 상태·토스트 폴리싱.

마커 카테고리 색상은 아직 스키마에 없음 → 이번엔 활성/종료/겹침 3상태만, 단색.

---

## 7. 일정 (발표 전 사이트 완성 목표)

3주차 발표 = 9/16(수) 추정, 카포전 = 9/18–19. **9/16까지 배포본이 살아 있어야 한다.**
프론트 P0~P3는 [`FRONTEND_POKA.md`](./FRONTEND_POKA.md) 참조.

| 날 | 백엔드·인프라 | 프론트 (별도 세션) | 디자인 |
| --- | --- | --- | --- |
| 9/11 목 | ✅ Worker+D1 라이브 · 텔레메트리 · 이슈 | ✅ 빌드 스펙·토큰 이관 | ✅ 디자인 시스템 · 컴포넌트 · 화면 목업 |
| 9/12 금 | `postReport` 자동만료 제거 · 장소 JSON 스키마 | **P0 — api.js BASE · 숨김 플래그 · Pages 배포 → 라이브 URL** | 화면 폴리싱 |
| 9/13 토 | 카포전 장소 좌표 큐레이션(경기장·무대) | P1 — 제보 UI + 배지 + 의견 시트 | 폴리싱 마감 |
| 9/14 일 | 부스 좌표(인스타 약도) → D1 push · 테스트 마커 제거 | P2 — 내 위치 + 거리 + 가까운 순 | — |
| 9/15 월 | 통합 테스트 · geolocation·제보 E2E · Kakao 도메인 | P3 — 마커 회색 처리 · 반응형 · 폴리싱 | — |
| 9/16 화 | 현장 리허설 · 3주차 덱 데이터 갱신 | 리허설 | 3주차 덱 |
| 9/18–19 | **카포전(POSTECH·포항) 현장 검증 + 정성 설문** | | |
