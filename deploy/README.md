# deploy/ — Cloudflare 배포

전체 설계와 카포전 스코프는 [`../docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md).

```
deploy/
  schema.sql            D1 스키마 (markers · marker_reports · feedback)
  worker/               Cloudflare Worker — 읽기 API + 사용자 제보
    wrangler.jsonc      설정 (compat date, D1 바인딩, vars)
    package.json        wrangler 4.131.0 고정 + npm 스크립트
    src/index.js
```

프론트(`frontend/`)는 Cloudflare Pages에 별도 배포한다 — `docs/DEPLOYMENT.md` §6.

## 최초 설정 (한 번)

```bash
cd deploy/worker
npm install                                   # esbuild·workerd 네이티브 바이너리 받음
npx wrangler login                            # 브라우저 OAuth — 사람이 한 번

npx wrangler d1 create mapit                  # → 출력된 database_id 를 wrangler.jsonc 의
                                              #   d1_databases[0].database_id 에 붙여넣기
npm run schema:remote                         # D1 에 스키마 적용

python - <<'PY'                               # 임의의 긴 시크릿 생성 (레포 루트 .env 에도 같은 값)
import secrets; print(secrets.token_urlsafe(32))
PY
printf '<위에서 나온 값>' | npx wrangler secret put INGEST_SECRET

printf '<frontend/.env의 VITE_KAKAO_JS_KEY와 같은 값>' | npx wrangler secret put KAKAO_JS_KEY
                                              # 관리자 "직접 등록" 화면(지도 클릭)이 카카오 지도를 띄우는 데 씀(2026-10-18, B12)

npx wrangler deploy                           # → https://mapit-api.<계정>.workers.dev
```

배포 URL을 레포 루트 `.env` 의 `MAPIT_WORKER_URL`, 방금 시크릿을 `MAPIT_INGEST_SECRET` 에 넣는다.
안정화되면 `wrangler.jsonc` 의 `ALLOWED_ORIGIN` 을 Pages 도메인으로 좁힌다.

> **compat date 주의:** `wrangler.jsonc` 의 `compatibility_date` 는 설치된 wrangler
> 버전이 아는 날짜여야 한다(미래 날짜면 `unsupported` 에러). wrangler 업그레이드 시
> 같이 올린다.

## 로그인 없이 프로토타입 배포 (급할 때)

```bash
npx wrangler deploy --temporary   # 임시 계정 + workers.dev URL + 60분 내 claim URL
```
출력된 claim URL을 열어 자기 Cloudflare 계정으로 가져온다.

## 마커 올리기 / 제보 내려받기 (레포 루트에서)

```bash
python -m scripts.push_to_d1          # 로컬 markers.db → D1 (만료 안 된 것)
python -m scripts.push_to_d1 --all    # 전부
python -m scripts.pull_reports        # 현장 제보·의견 조회 (터미널 — Windows에서 한글 깨지면 admin 페이지 쓸 것)
```

카포전 같은 단발성 캠퍼스 이벤트용 손 큐레이션 스크립트는 `archive/events/`에
템플릿으로 보관돼 있음(`archive/events/README.md` 참고) — 다음 이벤트 때 그
패턴을 참고해서 새로 짜면 됨.

## 관리 페이지 — `/admin`

화면 코드는 `deploy/worker/src/admin.js`(HTML 문자열 하나), API·라우팅은 `index.js`에 있음.

**`https://mapit-api.<계정>.workers.dev/admin`** — 제보·의견을 폰/브라우저에서 보고
처리하는 웹 페이지. `INGEST_SECRET`을 입력하면 `localStorage`에 저장돼 다음에 또
안 물어봄(기기별로 한 번씩).

- **제보** — 마커별로 묶어서 종료 제보/장소변경 건수 표시. 각 제보 항목마다
  **"취소"** 버튼 → 그 1건만 삭제(`DELETE /admin/reports/:id`) — 예: 종료 제보
  여러 건 중 하나만 취소하거나, 장소변경만 취소하고 종료는 남기는 식. 카드
  전체를 정리하려면 **"전체 초기화"** 버튼 → 그 마커의 `marker_reports`를
  전부 지우고 `location_changed`도 해제(잘못 눌린 테스트 제보 뭉치 정리용,
  `POST /admin/markers/:id/resolve`).
- **의견** — "처리완료" 버튼 → 삭제(`DELETE /admin/feedback/:id`).
- **직접 등록 + 구간형 행사(2026-10-18, B12)** — 행사 탭 "+ 직접 등록"에서 지도를 클릭해
  좌표를 바로 찍어 마커를 만듦(`POST /admin/markers`, 건물 60m 안이면 입구/중심에 스냅
  선택 가능). 공사 구간·축제 구간처럼 점이 여러 개면 "구간" 모드로 점을 연속으로 찍고
  `PUT /admin/zones/:zone_id`로 한 번에 등록 — 같은 `zone_id`를 `zone_order` 순서로 묶고
  프론트가 선으로 이어 그림(`DELETE /admin/zones/:zone_id`로 구간째 삭제). `GET
  /admin/buildings`(건물 코드·이름·좌표)가 지도 클릭 스냅에 씀. `category`에 "공사/통제"
  추가됨. 자세한 계약은 `docs/ADMIN_REDESIGN.md` §4-3·4-6.
- 데이터 호출만 Bearer 인증, 페이지 자체는 누구나 열림(로그인 폼 셸이라 문제 없음).

## 로컬에서 돌려보기 (인증 불필요)

```bash
cd deploy/worker
printf 'INGEST_SECRET = "dev-secret"\n' > .dev.vars   # gitignore 됨
npm run schema:local                                  # 로컬 D1 에 스키마
npm run dev                                            # http://127.0.0.1:8787
```

로컬 검증 완료: ingest(인증)·GET /markers(+ended_reports)·search(한글 부분일치)·
report(ended 카운트, 자동 만료는 안 함 — 프론트가 회색 처리)·feedback·admin/reports·
admin/markers/:id/resolve·admin 페이지 전부 통과 (2026-09-11).
