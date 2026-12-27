# Map-It — 배포 아키텍처

라이브: 프론트 `https://mapit.recogin.workers.dev`, API
`https://mapit-api.recogin.workers.dev`. 2026-09-11 첫 배포, 이후 계속
운영 중. 특정 이벤트(카포전 등) 전용 섹션은 이 문서에 두지 않는다 — 그런
건 `archive/events/`(로컬 전용)에 템플릿으로 남기고, 이 문서는 항상
"지금 일반적으로 어떻게 돌아가는가"만 설명한다.

---

## 1. 왜 이 구성인가

**FastAPI 크롤러를 상시 서버 프로세스로 운영하지 않는다.** 수집·추출·지오코딩은
로컬 또는 GitHub Actions의 일회성 실행으로 처리합니다. 포털은 SSO/OTP 제약이
있어 이메일 OTP 자동 입력을 사용 중이며, 간헐적인 Selenium/포털 오류가 남아
있습니다. Cloudflare에는 작은 읽기 API와 제보·설문·제출 쓰기만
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
| 제출 점유·처리 | `POST /admin/submissions/claim`, `POST /admin/submissions/:id/result` | Bearer `INGEST_SECRET`, 15분 lease로 중복 처리 방지 |
| 특별 기간 배너/마커색 | `GET /special-period` | 공개 |
| 관리(마커·제보·의견·설문·방문자·제출·특별기간 CRUD) | `GET/POST/DELETE /admin/...` | Bearer `INGEST_SECRET`(또는 기한부 임시 키, 아래 참고) |
| 관리 웹 페이지 | `GET /admin` | 데이터 호출은 위 Bearer 엔드포인트로, 페이지 자체는 로그인 폼 셸만 |

GitHub Actions의 `ingest.yml`과 `ingest-portal-seminars.yml`은
`workflow_dispatch` 전용이며 GitHub 예약 `schedule`은 없습니다. Worker 설정
(`deploy/worker/wrangler.jsonc`)이 예약 실행의 기준입니다. 아래 시간표는
2026-10-20 Worker 배포로 적용됐습니다.

| 작업 | UTC cron | KST 시간 | 상태 |
| --- | --- | --- | --- |
| 만료 마커·오래된 제출 정리 | `0 18 * * *` | 매일 03:00 | Worker cron |
| Dooray 수집 + 제출 큐 처리 | `0 * * * *` | 매시 정각 | Worker cron → `ingest.yml` |
| 공개 게시판 + 포털 세미나 | `0 1 * * *` | 매일 10:00 | Worker cron → `ingest-portal-seminars.yml` |

**로컬 정보 보강 작업.** Windows 작업 스케줄러의 `MapIt-EnrichCategories`가
매시간 `scripts/run_enrich_categories.bat`로 다음 스크립트를 차례로 실행합니다:
`enrich_categories.py`(제목·분류·요약), `verify_event_datetime.py`(날짜·시간 사후 검증),
`verify_marker_expiry.py`(만료 시각 어긋남 감지), `verify_marker_geocode.py`(건물 코드는 있는데
좌표가 없는 마커 감지), `fill_missing_time.py`(정규식이 시간을 전혀 못 찾은 마커만 LLM으로 보완),
`fill_missing_location.py`(장소가 비어 있으면 포스터 OCR 후 정규식 재적용),
`purge_non_daejeon.py`(장소가 명백히 대전 밖인 마커 삭제). `core/llm_ts.py`는 `GOOGLE_API_KEY`가 있으면 Gemini API를, 없으면
학과 TS 서버를 선택합니다. 2026-12 기준 운영은 Gemini만 사용합니다. Gemini 경로에는
KVPN이 필요 없지만, 작업은 아직 사용자 PC의 로컬 스케줄러에서 실행되며 GitHub
Actions로 옮겨진 것은 아닙니다. TS 서버 경로(KVPN 필요)는 코드에만 남아 있습니다. 작업은 배터리 잔량이 40% 미만인 경우에만
건너뛰며, 로그는 스크립트별로 `logs/<스크립트 이름>.log`에 기록됩니다.

**사용자 제보 빠른 처리.** `MapIt-SubmissionWatcher`는 Windows 로그인 중
10초 간격으로 D1 제출 큐를 확인합니다. 로그인 시 자동 시작 작업을 설치·시작하려면
레포 루트에서 `.\scripts\install_submission_watcher.ps1`을 실행합니다.
기존 매시 GitHub Actions 처리는 노트북이 꺼져 있을 때의 예비 경로로 유지됩니다.
로그는 `logs/submission_watcher.log`에서 확인합니다.

**포털 로그인 상태.** 2026-10-16부터 이메일 OTP 자동 입력을 사용하고 승인 job은
비활성화했습니다. 최근 실행은 성공했지만 Selenium/포털 오류가 간헐적으로 발생할
수 있으므로 완전 무인 안정성을 보장하는 것은 아닙니다. 실패 시 workflow의
Slack 알림과 실행 로그를 확인하고 필요한 경우 재실행합니다.
GitHub Actions 수집 요약 artifact는 민감한 원문 없이 실행 메타데이터만 30일
보관합니다. 저장소가 공개라 workflow 실행 로그도 누구나 볼 수 있으므로, 수집
스크립트는 인증번호·제보자 이메일 같은 값을 로그에 찍지 않습니다.

**발표·시연용 기한부 임시 키.** 공용 컴퓨터처럼 영구 `INGEST_SECRET`을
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
| `sus_responses` | SUS + Raw NASA-TLX 설문 응답 (`archive/coursework/SURVEY_INSTRUMENT.md` 근거) |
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
  Dooray 메일(Gmail 라벨, 첨부 이미지 OCR) ─┐
  사용자 제출 큐(D1 pending) ───────────────┤
  공개 게시판 · 포털 세미나(이메일 OTP) ──────┴─▶ core.extractor.extract_events() ─▶ 로컬 임시 DB
                                                                        │
                                                      scripts/push_to_d1.py
                                                                        │
                                                                        ▼
[Cloudflare]  D1  ◀── API Worker (읽기/쓰기, §2)
                                    │
                                    ▼
              프론트 Worker(정적 자산) ──▶ 사용자
```

- Worker cron이 Dooray/제출 큐를 매시 `ingest.yml`로 dispatch합니다. Dooray 메일의
  첨부 이미지는 Tesseract로 OCR해 본문에 없는 일시·장소를 보완하고, 대표 포스터는
  Cloudflare R2에 올려 `image_url`로 공개합니다.
- 공개 게시판(알림사항/학사공지)·포털 세미나 캘린더는 Worker cron이 매일
  10:00 KST에 dispatch합니다. 공개 게시판은 무인입니다.
  포털은 2026-10-16부터 ID/PW + 이메일 OTP를 자동 입력하고 승인 job은
  비활성화했습니다. 최근 실행은 성공했지만 간헐적인 Selenium/포털 오류가 남아
  있어 운영 로그를 계속 확인합니다. 로그인 방식의 설정은
  `docs/IMPLEMENTATION.md` §4-11을 참고하세요.

목표 설정에서 `ingest.yml`에는 동시 실행 방지 concurrency group이 있습니다.
예약 경로가 정리된 뒤에도 수동 dispatch가 겹치지 않도록 유지합니다.

- 단발성 이벤트(캠퍼스 축제 등) 데이터는 크롤러를 안 타고 손 큐레이션
  스크립트로 D1에 직접 올리는 경우가 있음 — 패턴은
  로컬 전용 `archive/events/push_kapo_venues.py` 참고(다음 이벤트 때 재사용 가능한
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

프론트는 `frontend/`에서 `VITE_KAKAO_JS_KEY` 등을 `.env`로 채우고 `npm run deploy`
(빌드 + `wrangler deploy`). 배포 API 주소(`VITE_API_BASE`)는 저장소에 들어 있는
`frontend/.env.production`이 production 빌드 때 자동으로 덮어씁니다 — 로컬 `.env`가
로컬 FastAPI(`/api`)를 가리켜도 배포 빌드는 운영 API를 씁니다.

**일상 배포 — 로컬 우선, 배포는 검증 끝난 뒤에만:**
`node --check src/index.js` + `ADMIN_HTML` 인라인 스크립트 문법 검사 →
로컬 `wrangler dev --local`로 기능 확인 → `npx wrangler deploy` → 라이브
재검증.

**스키마 변경 시:** `deploy/schema.sql` 수정 → 로컬 D1(`--local`)에 먼저
적용해 검증 → 기존 원격 DB는 해당 `deploy/migrations/` 파일을 `--remote`로
적용 → Worker 배포. 자동화 쪽
(`scripts/push_to_d1.py`, `scripts/process_submissions.py`)이 같은 스키마에
의존하므로 바뀌면 그쪽 코드도 같이 확인합니다.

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
| `VITE_API_BASE`/`VITE_KAKAO_JS_KEY`/`VITE_ENABLE_INPUT` | 프론트 빌드 환경변수 | `frontend/.env.example` 참고. 배포용 `VITE_API_BASE`는 `frontend/.env.production` |
| `GMAIL_USER`/`GMAIL_APP_PASSWORD` | GitHub Actions secret | Dooray 메일 수집, 제출 큐 알림 메일 발송, 포털 이메일 인증번호 수신 |
| `KAIST_ID`/`KAIST_PW`/`KAIST_LOGIN_MODE` | GitHub Actions secret | 포털 세미나 캘린더 로그인(ID/PW + 이메일 인증번호, `KAIST_LOGIN_MODE=email_otp`) |
| `GOOGLE_API_KEY` | GitHub Actions secret, 로컬 `.env` | Gemini 호출 — 중복 판정 2차 확인(Actions), 제목·분류·요약 보강과 사후 검증(로컬) |
| `R2_ACCOUNT_ID`/`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/`R2_BUCKET_NAME`/`R2_PUBLIC_BASE_URL` | GitHub Actions secret | Dooray 메일 포스터 이미지를 Cloudflare R2에 업로드 |
| `SLACK_WEBHOOK_URL` | GitHub Actions secret | 자동화 파이프라인 실패 알림, 마커 미생성·중복 의심·식사 태그 알림 |

---

## 참고

현재 작업 항목·마일스톤은 `docs/IMPLEMENTATION.md` §4~5.
