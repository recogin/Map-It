# Map-It — 배포 아키텍처

라이브: 프론트 `https://mapit.dlszing13.workers.dev`, API
`https://mapit-api.dlszing13.workers.dev`. 2026-09-11 첫 배포, 이후 계속
운영 중. 특정 이벤트(카포전 등) 전용 섹션은 이 문서에 두지 않는다 — 그런
건 `archive/events/`(로컬 전용)에 템플릿으로 남기고, 이 문서는 항상
"지금 일반적으로 어떻게 돌아가는가"만 설명한다.

---

## 1. 왜 이 구성인가

**FastAPI 크롤러를 상시 서버 프로세스로 운영하지 않는다.** 수집·추출·지오코딩은
로컬 또는 GitHub Actions의 일회성 실행으로 처리합니다. 포털은 SSO/OTP 안정성
제약이 있어 이메일 OTP 무인화 시험 중이며, 시험 결과가 지속 운영 가능성을
입증한 것은 아닙니다. Cloudflare에는 작은 읽기 API와 제보·설문·제출 쓰기만
상시 운영합니다.

| 조각 | 배포 위치 | 비고 |
| --- | --- | --- |
| 프론트엔드 (React/Vite 정적 빌드) | **Cloudflare Worker — 정적 자산**(`frontend/`, `assets` 설정) | 무료·항상 켜짐, 콜드스타트 0. SPA fallback 켜짐(`not_found_handling: single-page-application`) |
| 읽기 + 쓰기 API | **Cloudflare Worker**(`deploy/worker/`, JS) | D1에서 읽고, 제보·설문·제출을 D1에 쓴다. 정규식 추출기 불필요 — 순수 CRUD + 소량 로직 |
| 데이터 | **Cloudflare D1** | SQLite 방언. 스키마는 `deploy/schema.sql`이 source of truth |
| 수집·추출 파이프라인(FastAPI + `core/`) | **로컬 + GitHub Actions**(main repository) | 사람이 로컬에서 돌리거나(포털 인증 경로 확인/복구 시), Worker cron이 GitHub Actions를 호출해 무인 수집(Dooray/제출 큐·공개 게시판·포털 실험). 결과는 D1로 올림 |

왜 Cloudflare인가: Render/Fly 등에 FastAPI를 통째로 올리는 대안 대비, 무료
티어 콜드스타트가 없고(현장에서 폰으로 바로 열림), 읽기/쓰기 API 자체가
작아서 Worker로 충분하다.

---

## 2. API 엔드포인트 (Worker, `deploy/worker/src/index.js`)

전체 목록·요청/응답 형태는 그 파일 상단 doc-comment가 항상 최신 — 여기는
그룹만 요약.

| 그룹 | 엔드포인트 | 인증 |
| --- | --- | --- |
| 마커 조회 | `GET /markers`, `GET /markers/search?q=` | 공개 |
| 마커 제보 | `POST /markers/:id/report` (`ended`/`moved`/`wrong`) | 공개 |
| 의견 | `POST /feedback` | 공개 |
| 설문(SUS+Raw TLX) | `POST /survey/sus` | 공개 |
| 사용자 제출 큐 | `POST /submissions`, `GET /submissions/:token` | 공개(토큰은 랜덤이라 추측 불가) |
| 특별 기간 배너/마커색 | `GET /special-period` | 공개 |
| 관리(마커·제보·의견·설문·방문자·제출·특별기간 CRUD) | `GET/POST/DELETE /admin/...` | Bearer `INGEST_SECRET`(또는 기한부 임시 키, 아래 참고) |
| 관리 웹 페이지 | `GET /admin` | 데이터 호출은 위 Bearer 엔드포인트로, 페이지 자체는 로그인 폼 셸만 |

**저장소 설정(2026-10-19 확인):** GitHub Actions의 `ingest.yml`과
`ingest-portal-seminars.yml`은 `workflow_dispatch` 전용이며 GitHub 예약
`schedule`은 없습니다. Worker 설정(`deploy/worker/wrangler.jsonc`)이 예약
실행의 기준입니다. 저장소에 설정된 목표는 아래와 같습니다.

| 작업 | UTC cron | KST 시간 | 상태 |
| --- | --- | --- | --- |
| 만료 마커·오래된 제출 정리 | `0 18 * * *` | 매일 03:00 | 라이브 Worker의 기존 트리거 |
| Dooray 수집 + 제출 큐 처리 | `0 * * * *` | 매시 정각 | 저장소 설정만 갱신됨; 라이브 반영 대기 |
| 공개 게시판 + 포털 세미나 | `0 1 * * *` | 매일 10:00 | 10/19 실행 성공 |

**라이브 Worker와 저장소 설정이 다릅니다.** 최신 Worker 배포는 2026-10-18
06:22 UTC(15:22 KST)였고, 새 매시 cron 설정 커밋은 같은 날 08:14 UTC
(17:14 KST)입니다. 따라서 라이브에는 기존 Dooray `0 0 * * *`,
`0 12 * * *`(09:00/21:00 KST)가 남아 있고 매시 설정은 아직 적용되지
않았습니다. 10/19 09:00 KST Dooray dispatch, 10:00 KST 포털 workflow 실행은
성공했습니다. 새 시간표 적용에는 Worker 재배포가 필요하며, 저장소나 문서만
갱신해도 라이브 설정은 바뀌지 않습니다.

**로컬 카테고리 보강 작업.** KVPN 전용 융인 LLM은 GitHub Actions에서 호출할 수
없어 Windows 작업 스케줄러의 `MapIt-EnrichCategories`가 별도로 매시간 실행합니다.
PC 전원·네트워크·KVPN 연결에 의존하며, 결과 로그는 `logs/enrich_categories.log`에
기록됩니다. 2026-10-19 수동 실행에서 네 건 분류·반영을 확인했습니다.
GitHub Actions 수집 요약 artifact는 민감한 원문 없이 실행 메타데이터만 30일
보관합니다.

**발표·시연용 기한부 임시 키.** 강의실 공용 컴퓨터처럼 영구 `INGEST_SECRET`을
입력하기 꺼려지는 자리에서 쓴다. `TEMP_ADMIN_SECRET`·`TEMP_ADMIN_EXPIRES`(ISO
시각) secret을 둘 다 넣으면 그 시각까지만 영구 키와 동등하게 `/admin/*`을 쓸 수
있고, 기한이 지나면 따로 지우지 않아도 자동으로 막힌다(`isAdmin()`,
`deploy/worker/src/index.js`). 발표 전:

```bash
printf '<새 랜덤 값>' | npx wrangler secret put TEMP_ADMIN_SECRET
printf '<발표 끝나는 시각, ISO>' | npx wrangler secret put TEMP_ADMIN_EXPIRES
```

바로 막고 싶으면(발표가 일찍 끝났을 때) `TEMP_ADMIN_EXPIRES`를 과거 시각으로
다시 넣으면 된다. 코드·배포 변경은 필요 없음 — secret 값만 갈아끼우면 됨.

---

## 3. D1 스키마 (요약 — 전체는 `deploy/schema.sql`)

| 테이블 | 용도 |
| --- | --- |
| `markers` | 지도에 뜨는 마커 본체. `core/db.py`의 `MarkerRecord`와 1:1 |
| `marker_reports` | 종료/장소변경/정보오류 제보 |
| `feedback` | 자유 의견 |
| `sus_responses` | SUS + Raw NASA-TLX 설문 응답 (`docs/SURVEY_INSTRUMENT.md` 근거) |
| `active_sessions`, `visit_log` | 현재 접속자·시간대별 방문자 집계용 하트비트 |
| `submissions` | 사용자 제출 큐(`docs/IMPLEMENTATION.md` §4-10) |
| `special_period` | 축제 등 특별 기간 배너/마커색 설정(이력 없이 현재값 하나만) |

`markers.result`(kaist/postech 승패 등) 같은 이벤트 전용 컬럼은 특정
이벤트가 끝나도 드롭하지 않고 nullable로 남겨둔다 — 비슷한 이벤트가 다시
오면 재사용. 운영 데이터(제보·결과 등)와 재수집되는 베이스 데이터(제목·
시간·장소)를 같은 테이블 안에서 컬럼 단위로 분리해 둬서, 베이스 데이터를
다시 밀어 올려도(`push_to_d1`/`process_submissions`) 운영 데이터가 안
덮어써진다(`MARKER_COLS`가 `result`를 upsert 대상에서 제외).

---

## 4. 수집·배포 플로우

```text
[GitHub Actions runner — main]
  Dooray 메일(Gmail 라벨) ──┐
  사용자 제출 큐(D1 pending) ─┼─▶ core.extractor.extract_events() ─▶ 로컬 임시 DB
  (세미나 포털 — 이메일 OTP 실험) ─┘                                    │
                                                      scripts/push_to_d1.py
                                                                        │
                                                                        ▼
[Cloudflare]  D1  ◀── API Worker (읽기/쓰기, §2)
                                    │
                                    ▼
              프론트 Worker(정적 자산) ──▶ 사용자
```

- 저장소의 목표 시간표에서는 Dooray/제출 큐를 Worker cron이 매시
  `ingest.yml`로 dispatch합니다. 라이브 Worker는 재배포 전까지 기존 09:00/21:00
  KST 시간표를 사용합니다.
- 공개 게시판(알림사항/학사공지)·포털 세미나 캘린더는 Worker cron이 매일
  10:00 KST에 dispatch합니다. 공개 게시판은 무인입니다.
  포털 세미나는 2026-10-16부터 ID/PW + 이메일 OTP 자동 입력으로 1주일 무인화
  실험 중이며, 기존 GitHub 이슈 승인 job은 비활성화돼 있습니다. 실험은 아직
  안정성 평가 전이므로, 결과 확인 후 기본 경로를 결정해야 합니다. 실패 시
  워크플로의 승인 job을 다시 연결할 수 있습니다. 로그인 방식의 보안
  트레이드오프와 설정은 `docs/IMPLEMENTATION.md` §4-11 및
  `docs/PROJECT_LOG.md`의 2026-10-16 항목을 참고하세요.

목표 설정에서 `ingest.yml`에는 동시 실행 방지 concurrency group이 있습니다.
예약 경로가 정리된 뒤에도 수동 dispatch가 겹치지 않도록 유지합니다.

- 단발성 이벤트(캠퍼스 축제 등) 데이터는 크롤러를 안 타고 손 큐레이션
  스크립트로 D1에 직접 올리는 경우가 있음 — 패턴은
  `archive/events/push_kapo_venues.py` 참고(다음 이벤트 때 재사용 가능한
  템플릿으로 보존, 실행 대상은 아님).

---

## 5. 배포 방법

**최초 셋업:**

```bash
npx wrangler login
npx wrangler d1 create mapit            # database_id를 wrangler.jsonc에 붙여넣기
npm run schema:remote                   # deploy/schema.sql을 D1에 적용
printf '<임의의 긴 문자열>' | npx wrangler secret put INGEST_SECRET
npx wrangler deploy                     # deploy/worker/에서
```

프론트는 `frontend/`에서 `VITE_API_BASE`/`VITE_KAKAO_JS_KEY`/`VITE_ENABLE_INPUT`
를 `.env`로 채우고 `npm run build && npx wrangler deploy`.

**일상 배포 — 로컬 우선, 배포는 검증 끝난 뒤에만**(`api/CLAUDE.md`):
`node --check src/index.js` + `ADMIN_HTML` 인라인 스크립트 문법 검사 →
로컬 `wrangler dev --local`로 기능 확인 → `npx wrangler deploy` → 라이브
재검증.

**스키마 변경 시:** `deploy/schema.sql` 수정 → 로컬 D1(`--local`)에 먼저
적용해 검증 → 원격 D1(`--remote`)에 적용 → Worker 배포. 자동화 쪽
(`scripts/push_to_d1.py`, `scripts/process_submissions.py`)이 같은 스키마에
의존하므로 바뀌면 `docs/PROJECT_LOG.md`에 공지(`api/CLAUDE.md`,
`scripts/CLAUDE.md` 참고).

---

## 6. 환경변수·시크릿

| 이름 | 위치 | 용도 |
| --- | --- | --- |
| `INGEST_SECRET` | Worker secret | `/admin/*` Bearer 인증(영구). `.env`엔 `MAPIT_INGEST_SECRET`로 미러링해서 로컬 스크립트가 씀 |
| `TEMP_ADMIN_SECRET`/`TEMP_ADMIN_EXPIRES` | Worker secret | 발표·시연용 기한부 `/admin/*` 인증, 위 §2 "발표·시연용 기한부 임시 키" 참고. 둘 다 없으면 비활성 |
| `GITHUB_DISPATCH_TOKEN` | Worker secret | §2 cron이 GitHub `workflow_dispatch`를 부를 때 쓰는 fine-grained PAT(이 repo 한정, Actions 읽기/쓰기) |
| `KAKAO_JS_KEY` | Worker secret | `GET /admin` 응답에서 `admin.js`의 `__KAKAO_JS_KEY__`를 치환 — 관리자 "직접 등록" 화면의 지도용(2026-10-18, B12). `frontend/`의 `VITE_KAKAO_JS_KEY`와 같은 값 |
| `ALLOWED_ORIGIN` | `wrangler.jsonc` vars | CORS 허용 origin(프론트 배포 도메인 + localhost) |
| `MAPIT_WORKER_URL` | 로컬 `.env` | 로컬 스크립트가 API를 호출할 주소 |
| `VITE_API_BASE`/`VITE_KAKAO_JS_KEY`/`VITE_ENABLE_INPUT` | 프론트 빌드 환경변수 | `frontend/CLAUDE.md` 참고 |
| `GMAIL_USER`/`GMAIL_APP_PASSWORD` | GitHub Actions secret | Dooray 메일 수집·제출 큐 알림 메일 발송(`scripts/CLAUDE.md`) |
| `KAIST_ID` | GitHub Actions secret | 포털 세미나 캘린더 로그인(SSO, 승인 게이트 뒤에서 사용) |
| `SLACK_WEBHOOK_URL` | GitHub Actions secret | 자동화 파이프라인 실패 알림 + 포털 세미나 2FA 인증번호 전달 |

---

## 참고

상세 배포 이력(언제 뭘 했는지, 발견한 버그)은 `docs/PROJECT_LOG.md`.
이번 학기 작업 항목·마일스톤은 `docs/IMPLEMENTATION.md` §4~5. 역할별
세션 분리(프론트/백엔드/자동화)는 `docs/SESSION_SETUP.md`.
