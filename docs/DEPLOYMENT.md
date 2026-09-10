# Map-It — 배포 아키텍처

> 첫 실배포 대상: **카포전(KAIST–POSTECH 학생대제전) 2026-09-18~19 현장 검증.**
> 이슈 [#1](https://github.com/recogin/Map-It/issues/1), [#2](https://github.com/recogin/Map-It/issues/2),
> [#3](https://github.com/recogin/Map-It/issues/3).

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

부스·경기 장소는 이미 공개돼 있어 **사전에 수집해서 지도에 깔아둔다.** 현장에서
공지를 새로 입력받을 일은 없다 → `POST /analyze`(붙여넣기)는 이번 배포에서 제외.

현장에서 필요한 유일한 쓰기: **부스가 재료 소진 등으로 일찍 끝나는 경우를 위한
사용자 제보 창.**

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

- `ended` — "여기 벌써 끝났어요". `marker_reports`에 기록 + 마커에 "⚠ 종료 제보 N건"
  배지. **N ≥ 2면 `expires_at = now`로 자동 만료.**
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

### 2.3 프론트엔드 요약 — 상세는 §6

- API BASE를 배포 Worker URL로 교체 (§6-1).
- 제보 버튼 + "⚠ 종료 제보 N건" 배지, "의견 보내기" 입력.
- **내 위치 표시 + 가까운 순 정렬** (이슈 #20, §6-3).

---

## 3. 수집·배포 플로우

```text
[로컬]  ingest_public_boards / ingest_seminars / 카포전 부스 데이터
          → core 파이프라인 (추출 · 지오코딩 · TTL)
          → scripts/push_to_d1.py  (D1 HTTP API 또는 Worker /admin/ingest, 시크릿 인증)
                                    │
                                    ▼
[Cloudflare]  D1  ◀── Worker (GET /markers, /search, POST report/feedback)
                                    │
                                    ▼
              Pages (프론트) ──▶ 사용자 (폰)
```

- 수집은 사람이 로컬에서 실행(현행 그대로). 결과만 D1로 올라감.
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
- [ ] 프론트 §6-1~6-3, Pages 배포 → URL 확보
- [ ] `wrangler.jsonc` `ALLOWED_ORIGIN` 을 Pages 도메인으로 좁히기
- [ ] **Kakao Developers → Web 플랫폼에 Pages 도메인 등록** (안 하면 401 domain mismatched) *(사용자)*
- [ ] D1 테스트 마커 비우고 카포전 부스·경기 장소 데이터 수집 → `push_to_d1`
- [ ] 현장 리허설: 폰에서 열기 · 위치 · 제보 → 배지 · N≥2 만료 확인

---

## 5. 카포전 이후

- `POST /analyze` 를 다시 살릴지 결정 (붙여넣기 입력) — 정규식 추출기가 Python이라
  로컬/별도 인스턴스 프록시가 필요.
- SQLite→D1 이관이 검증되면 상시 운영으로 전환.
- Dooray 채널 수집(`docs/IMPLEMENTATION.md` §4-9) 착수.

---

## 6. 프론트엔드 작업 목록 (카포전) — 프론트/Figma 세션용

> 이 절만 보고 프론트 작업을 진행할 수 있게 정리한다. 현재 프론트 구조는
> `docs/IMPLEMENTATION.md` §1-7, 코드는 `frontend/src/`.

### 6-1. API BASE 교체 (필수, 제일 먼저)

`frontend/src/api.js` 의 `const BASE = '/api'` 를 배포 Worker URL로.

- 로컬 개발: `import.meta.env.VITE_API_BASE ?? '/api'` (Vite proxy 유지)
- 배포: Pages 환경변수 `VITE_API_BASE = https://<worker>.workers.dev`
- 응답 형태는 기존 FastAPI와 동일하게 맞춘다 (`GET /markers` → `Event[]` 배열,
  필드명 그대로). 프론트 코드 변경 최소화가 목표.

### 6-2. 사용자 제보 UI (이슈 #19)

`MarkerDetailSheet.jsx` 상세 뷰 하단에:

- 버튼 2개 — **"여기 벌써 끝났어요"**(`kind: "ended"`), **"위치가 바뀌었어요"**(`kind: "moved"`)
  → `POST {BASE}/markers/{id}/report` `{ kind }`
- 제출 후: "제보 완료" 토스트, 버튼 비활성(로컬 `localStorage`로 중복 방지)
- 마커에 `ended_reports >= 1` 이면 상세·목록에 **"⚠ 종료 제보 N건"** 배지
  (`GET /markers` 응답에 `ended_reports` 카운트 포함됨)
- `location_changed = true` 는 기존 "⚠ 장소변경" 배지 재활용

푸터 또는 별도 화면에 **"의견 보내기"** — textarea + 전송 → `POST {BASE}/feedback` `{ message }`.

### 6-3. 내 위치 + 가까운 순 (이슈 #20)

- **"내 위치" 버튼** (지도 우하단, `+ 공지 등록` FAB 근처 또는 대체):
  `navigator.geolocation.getCurrentPosition()` → Kakao `Map.setCenter` + 파란 점 마커
  (커스텀 오버레이, 맥동 애니메이션 선택). one-shot, "새로고침" 재요청.
- **거리 표시**: 내 위치가 있으면 마커 상세·검색 결과에 `haversine` 거리
  (예: `240m`, `1.2km`).
- **"가까운 순" 정렬**: 검색 패널 / 목록에 토글. 내 위치 없으면 비활성.
- **권한 거부·미지원**: 버튼은 그대로, 누르면 "위치 권한이 필요해요" 토스트.
  지도는 KAIST 중심 기본값 유지.
- HTTPS 필요 → Cloudflare Pages 기본 충족. 로컬 `localhost`도 허용됨.

### 6-4. 카포전 톤 (선택, 여유 시)

- 지도 첫 화면에 "카포전 2026 · 9/18–19" 정도의 라벨.
- 카테고리 색상은 아직 스키마에 없음 → 이번엔 단색 마커 유지. (고정/변동 분류 이후)

---

## 7. 일정 (발표 전 사이트 완성 목표)

3주차 발표 = 9/16(수) 추정, 카포전 = 9/18–19. **9/16까지 배포본이 살아 있어야 한다.**

| 날 | 백엔드·인프라 (이 세션) | 프론트 (별도 세션) |
| --- | --- | --- |
| 9/11 목 | ✅ 텔레메트리 · 이슈 · 배포 결정 문서 | — |
| 9/12 금 | D1 스키마 · Worker 읽기 엔드포인트 · `push_to_d1.py` · Pages 스켈레톤 배포 | §6-1 API BASE 교체, 배포본에 붙여 확인 |
| 9/13 토 | 제보/피드백 엔드포인트 + 집계 · `pull_reports.py` · Kakao 도메인 등록 | §6-2 제보 UI + 배지 |
| 9/14 일 | 카포전 부스·경기 장소 데이터 수집 → D1 push | §6-3 내 위치 + 가까운 순 |
| 9/15 월 | 통합 테스트 · geolocation·제보 E2E · 예비 | 폴리싱 · 반응형 확인 |
| 9/16 화 | 현장 리허설 · 3주차 덱 데이터 갱신 | 리허설 |
| 9/18–19 | **카포전 현장 검증 + 정성 설문** | |
