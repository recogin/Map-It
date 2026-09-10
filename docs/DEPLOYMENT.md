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
| `GET /markers` | 활성 마커 (`expires_at > now`) |
| `GET /markers/search?q=` | 제목·건물·호실 부분 일치 |
| `POST /markers/{id}/report` | 사용자 제보 — `{ kind, note? }` |
| `POST /feedback` | 자유 의견 (운영자에게, 지도에 영향 없음) |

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

### 2.3 프론트엔드 (별도 작업 — Figma/프론트 세션)

- `MarkerDetailSheet.jsx` 에 제보 버튼: "여기 벌써 끝났어요" / "위치가 바뀌었어요".
- "⚠ 종료 제보 N건" 배지 표시.
- 어딘가(설정·푸터)에 "의견 보내기" 자유 입력 → `POST /feedback`.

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

- [ ] Cloudflare 계정 · Pages 프로젝트 · D1 인스턴스 생성
- [ ] D1에 `markers` + `marker_reports` + `feedback` 스키마 적용
- [ ] Worker 작성 — 4개 엔드포인트, CORS(Pages 도메인), 관리자 시크릿
- [ ] `scripts/push_to_d1.py` — 로컬 마커 → D1 업로드
- [ ] 프론트 `api.js` BASE를 배포 Worker URL로, Pages 배포
- [ ] **Kakao Developers → Web 플랫폼에 Pages 도메인 등록** (안 하면 401 domain mismatched)
- [ ] 카포전 부스·경기 장소 데이터 수집 → D1 push
- [ ] 현장 리허설: 폰에서 열기 · 제보 → 배지 · N≥2 만료 확인

---

## 5. 카포전 이후

- `POST /analyze` 를 다시 살릴지 결정 (붙여넣기 입력) — 정규식 추출기가 Python이라
  로컬/별도 인스턴스 프록시가 필요.
- SQLite→D1 이관이 검증되면 상시 운영으로 전환.
- Dooray 채널 수집(`docs/IMPLEMENTATION.md` §4-9) 착수.
