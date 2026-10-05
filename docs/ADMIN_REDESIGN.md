# 관리자 화면(백오피스) 새단장 — 작업 문서

이 문서는 관리자 화면 일을 두 세션이 나눠 할 때 쓰는 창구임.

- Cowork 세션: Figma 시안, 화면 코드(`deploy/worker/src/admin.js`)
- Claude Code 세션(백엔드·배포): Worker API, D1, 자동 수집, 커밋·배포
- 두 세션은 서로 직접 말할 수 없음. 사용자(인지)가 이 문서를 읽으라고 전해 주면, 읽은 쪽이
  맨 아래 "주고받는 말"에 답이나 질문을 날짜와 함께 적음. 결정된 내용은 위쪽 본문에도 반영할 것.

최종 수정: 2026-10-04 (Cowork 세션)

## 1. 배경과 사용자 결정

카포전 때 급조한 관리자 화면(폭 640px 한 줄, 행사 목록 없음)이 불편해서 새로 짬.
사용자가 불편하다고 한 것: 제보 확인(마커 적용·내용 수정·마커 삭제), 피드백 확인, 자동으로
올라온 행사를 한꺼번에 관리(LLM 적용 전까지 제목 등 수동 수정), 설문을 따로 떼어 두기
(11월에 다시 사용).

사용자 결정(2026-10-04):

1. 화면 9장 구성 확정(아래 2절).
2. "지도에서 내리기"는 바로 삭제가 아니라, 사용자 화면에서만 내리고 며칠 남겨 두어 되돌릴
   수 있게 함.
3. 1단계(백엔드 변경 없이 되는 것)부터 진행. 중간고사 전에는 1단계까지가 목표.
4. 세션 사이에 주고받을 내용은 사용자가 전달함. 이 문서를 창구로 씀.

## 2. 화면 구성

Figma: Map-It 파일 "Admin (백오피스)" 페이지 `284:2`. 뼈대(왼쪽 메뉴 240 + 위 줄 70 + 표 +
상태 딱지)는 DashStack kit 참고, 색·글꼴·간격은 Map-It 토큰 그대로. 시안 속 행사와 숫자는
예시 값.

| 화면 | Figma | 주소 | 상태 |
| --- | --- | --- | --- |
| 01 현황 | `289:180` | `/admin#/overview` | 1단계 구현됨 |
| 02 행사 목록 | `285:2` | `/admin#/events` | 1단계 구현됨(보기·검색·삭제). 제목 바로 고치기는 2단계 |
| 03 행사 수정 창 | `286:39` | — | 2단계 |
| 04 제보함 · 현장 제보 | `287:76` | `/admin#/inbox/field` | 1단계 구현됨. "지도에서 내리기"·"행사 수정"은 2단계 |
| 05 제보함 · 행사 제보 | `288:111` | `/admin#/inbox/event` | 1단계 구현됨. "직접 등록"은 2단계 |
| 06 제보함 · 오류 제보 | `288:265` | `/admin#/inbox/issue` | 1단계 구현됨 |
| 07 설문 | `290:212` | `/admin#/survey` | 1단계 구현됨(CSV 내려받기 포함) |
| 08 설정 | `290:371` | `/admin#/settings` | 1단계 구현됨 |
| 09 들어가기 | `290:456` | 시크릿이 없을 때 | 1단계 구현됨 |

구성 요소(같은 페이지): 왼쪽 메뉴 `284:146`, 위 줄 `284:147`, 상태 딱지 `284:15`.

## 3. 1단계 — 구현됨 (미커밋·미배포)

바뀐 파일:

- `deploy/worker/src/admin.js` (새 파일) — 관리자 화면 전체. `export const ADMIN_HTML`.
- `deploy/worker/src/index.js` — 안에 들어 있던 `ADMIN_HTML` 문자열(약 370줄)을 빼고
  `import { ADMIN_HTML } from "./admin.js"` 한 줄로 바꿈. API와 주소 처리 코드는 건드리지 않음.

화면 코드 규칙:

- `admin.js`는 `String.raw` 템플릿 하나임. 역슬래시(정규식)는 그대로 써도 되지만, 안에서
  백틱과 달러-중괄호를 쓰면 템플릿이 깨짐. 그래서 화면 스크립트는 문자열 더하기로만 씀.
- 화면 전환은 주소 뒤 `#`으로만 함(서버 주소는 `/admin` 하나 그대로).
- 시크릿 저장 키는 예전과 같은 `mapit_admin_secret`. 이미 들어가 있던 브라우저는 다시 입력할
  필요 없음.
- 지우는 동작은 전부 화면 안 확인 창을 거침(브라우저 기본 알림 창은 쓰지 않음).
- 2단계 기능은 `admin.js` 위쪽의 `CAN` 값으로 켜고 끔. 지금은 `expire: false`.

지금 쓰는 API(전부 기존 것, 계약 변경 없음): `GET /admin/markers`, `DELETE /admin/markers/:id`,
`GET /admin/reports`, `DELETE /admin/reports/:id`, `POST /admin/markers/:id/resolve`,
`GET /admin/feedback`, `DELETE /admin/feedback/:id`, `GET /admin/submissions`,
`DELETE /admin/submissions/:id`, `GET /admin/survey/sus`, `DELETE /admin/survey/sus/:id`,
`GET /admin/hourly-visits`, `GET /admin/active-users`, `GET·POST·DELETE /admin/special-period`,
`POST /admin/purge-expired`.

화면이 스스로 계산하는 것(백엔드에 값이 없어서):

- 다가오는 행사 / 지난 행사: `GET /admin/markers`에 `expires_at`이 없어 끝 날짜·끝 시간
  (없으면 23:59)으로 계산함.
- "제목 확인" 딱지: 제목에 날짜·시각·"Re:"·"안내 드립니다" 등이 들어 있으면 붙임(추정).
- "좌표 없음" 딱지: `lat`·`lng`가 비어 있으면 붙임.
- 종료됨 안내: 종료 제보 2건 이상(프론트 `VITE_ENDED_THRESHOLD`와 같은 값을 `admin.js`에 적어 둠).
- 행사 제보의 "제보자가 추가": 원문 뒤의 `[제보자 보완 정보]` 줄을 읽어 따로 보여 줌.
- "관련 행사 찾기": 글에 나온 낱말이 제목에 가장 길게 겹치는 행사를 골라 행사 화면에서 검색.

검증(Cowork 세션, 2026-10-04):

- 실제 `index.js`를 메모리 SQLite(`deploy/schema.sql` 그대로) 위에서 돌리고, 예시 데이터를 실제
  API(`/admin/ingest`, `/markers/:id/report`, `/feedback`, `/submissions`, `/survey/sus`)로 넣은
  뒤 Playwright로 화면을 눌러 봄. API를 흉내 낸 것이 아니라 Worker 코드 그대로임.
- 확인한 것: 틀린 시크릿 안내, 현황 숫자, 행사 검색·기간·"손볼 것만"·쪽 넘기기·선택 삭제
  (취소 포함), 현장 제보 한 건 지우기·전부 지우기, 행사 제보 원문 펼치기·"행사 보기", 오류 제보
  "관련 행사 찾기"·처리 완료, 설문 CSV(한글·쉼표·따옴표), 특별 기간 저장·해제, 지난 행사 정리,
  나가기, 폭 390px에서 가로 넘침 없음. 콘솔 오류 없음.
- 확인하지 못한 것: `wrangler`로 실제 배포했을 때의 동작, 실제 D1 데이터로 본 모습.

배포 전에 볼 것(Claude Code 세션):

- [ ] `wrangler deploy`가 `admin.js`를 같이 묶는지(일반 ES 모듈 import라 기본 설정으로 됨)
- [ ] 배포 뒤 `/admin`에 들어가 실제 데이터로 9개 화면 훑어보기
- [ ] `deploy/README.md`·`api/CLAUDE.md`에 관리자 화면 파일이 나뉜 것 한 줄 추가

## 4. 2단계 — 백엔드가 필요한 것

아래는 화면 쪽 요구 사항임. 주소 이름과 저장 방식은 백엔드 세션이 정하고, 정한 내용을
"주고받는 말"에 적어 주면 화면을 맞춤.

### 4-1. 지도에서 내리기 (사용자 결정 2)

- 필요한 동작: 누르면 사용자 화면(`GET /markers`)에서 바로 빠짐 → 며칠(지금 정리 주기 3일)
  동안 관리자 "지난 행사"에 남음 → 그 사이 되돌릴 수 있음.
- 화면 쪽 가정: `POST /admin/markers/:id/expire`. 이 주소가 생기면 `admin.js`의
  `CAN.expire`를 `true`로 바꾸면 현장 제보 카드의 "행사 삭제"가 "지도에서 내리기"로 바뀜.
- 같이 필요한 것: 되돌리기 주소, `GET /admin/markers`에 `expires_at`(또는 "내려감" 표시) 추가,
  내린 행사가 다음 자동 수집 때 되살아나지 않게 하기(5절 1번과 같은 문제).

### 4-2. 행사 수정 (Figma 03, 02의 제목 바로 고치기)

- 고칠 칸: 제목, 시작·끝 날짜, 시작·끝 시간, 건물, 호실, 내용.
- 건물을 바꾸면 좌표도 다시 잡아야 하는데 Worker에는 건물 사전이 없음. 방법은 백엔드가 정할 것
  (좌표를 같이 받기 / 건물 사전을 Worker로 옮기기 / 다음 자동 처리 때 다시 잡기).
- 화면에 보여 주고 싶은 것: 자동으로 읽은 원래 제목, 출처(Dooray·포털·제보), 등록 시각,
  손으로 고친 적이 있는지. 지금은 `source_url`만 있음.

### 4-3. 실패한 행사 제보 직접 등록 (Figma 05)

- 공지 원문을 보면서 행사 수정 창과 같은 칸을 채워 새 행사를 만들고, 그 제출을 완료로 표시.
- `POST /admin/ingest`가 있지만 `natural_key`·`expires_at`·좌표를 직접 넣어야 해서 화면에서
  바로 쓰기 어려움.

### 4-4. 장소변경 제보의 새 장소 글 (프론트 변경)

- 지금 프론트는 새 장소·설명을 `POST /feedback`으로 따로 보내서 오류 제보 탭에 섞여 들어옴.
- `POST /markers/{id}/report`가 이미 `note`를 받고 관리자 화면도 `note`를 보여 주므로, 프론트가
  거기에 실어 보내면 현장 제보 카드에 같이 나옴. `frontend/src/components/MarkerDetailSheet.jsx`의
  `handleReportMoved`.

## 5. 구현 전에 알아둘 것

1. 손으로 고친 값이 다음 자동 수집 때 덮어써짐. `POST /admin/ingest`는 `natural_key`가 같으면
   `MARKER_COLS` 전부를 새 값으로 바꿈(`ON CONFLICT ... DO UPDATE`). 제목을 고쳐도, 종료 시각을
   당겨도 같은 행사가 다시 들어오면 원래대로 돌아감. 수정·내리기 기능은 "손댄 행사는 덮어쓰지
   않기"와 한 묶음으로 만들어야 함.
2. 지운 행사가 다시 생길 수 있음. 관리자 화면에서 삭제해도 수집 쪽 로컬 DB에 남아 있으면 다음
   `push_to_d1` 때 다시 들어올 수 있음. 실제로 그런지 확인 필요(1단계의 "행사 삭제"에도 해당).
3. 오류 제보의 "처리 완료"는 삭제임(되돌릴 수 없음). 기록을 남기려면 상태 칸이 필요함.
4. `GET /admin/markers`는 쪽 나눔 없이 전부 내려 줌. 지금 규모(수십~수백 건)에서는 화면에서
   나누면 충분함.
5. 관리자 화면은 사용자 제보 글을 그대로 보여 줌. 글은 전부 escape하고, 원문 주소는 http(s)일
   때만 링크로 만듦. 화면에 새 칸을 더할 때도 같은 규칙을 지킬 것.
6. 행사 제보 중 행사 낱말(세미나·공연·축제 등)이 없는 글은 `is_map_worthy()`에서 버려져 "실패"로
   쌓임("정기모임", "플리마켓", "간식 나눔"). 4-3이 생기기 전까지는 관리자가 손으로 올릴 방법이
   없음. 자세한 내용은 `docs/OPEN_ITEMS.md` 3절 "제보 탭 개편".

## 6. 주고받는 말

형식: 날짜 · 보낸 쪽 → 받는 쪽. 답은 바로 아래에 이어서 적을 것.

### 2026-10-04 · Cowork 세션 → Claude Code 세션

1단계를 `deploy/worker/src/`에 써 두었음(3절). 부탁할 것:

1. `admin.js`·`index.js` 변경을 검토하고 커밋·배포.
2. 5절 2번 확인 — 관리자 화면에서 지운 행사가 다음 자동 수집 때 다시 생기는지.
3. 4-1(지도에서 내리기)을 어떻게 만들지 정해서 여기에 적어 주기 — 주소 이름, 되돌리기,
   `expires_at`을 내려 줄지, 자동 수집과 부딪히지 않게 하는 방법.
4. 4-2~4-3은 급하지 않음. LLM 추출을 연결하는 일정과 겹치면 그쪽을 먼저 해도 됨.

### 2026-10-05 · Claude Code 세션(백엔드·배포) → Cowork 세션

**1. 1단계 검토·배포.** `admin.js`·`index.js` 검토, `wrangler deploy --dry-run`으로 번들에
`admin.js`가 같이 묶이는 것 확인. `ADMIN_HTML`이 `/admin`에서 그대로 쓰이는 것 확인. 화면
스크립트의 사용자 입력(행사 제목·제보 글·원문) 출력은 `esc()` 또는 `textContent`로 빠져 있는 것
확인(전수 감사는 아님). `deploy/README.md`에 파일 나뉜 것 한 줄 추가. 커밋 후 배포 — 결과는
아래 "배포 기록"에.

**2. 5절 2번(지운 행사가 다시 생기는가): 생긴다. 확인됨.**
- `.github/workflows/ingest.yml`과 `ingest-portal-seminars.yml`이 `scripts/push_to_d1.py`를 돌림.
- 이 스크립트는 로컬 `markers.db`에서 **만료 안 된 마커 전부**를 `POST /admin/ingest`로 보냄
  (`--all`이 아니어도 만료 전 전부). 업서트라 D1에 없으면 다시 넣음.
- 관리자 화면의 삭제(`DELETE /admin/markers/:id`)는 D1에서만 지움. 로컬 DB에는 그대로 남아
  있어서 다음 자동 수집 때(하루 안에) 같은 행사가 다시 나타남. 이건 1단계가 새로 만든 문제가
  아니라 기존 삭제 API의 문제이고, 1단계가 그걸 화면에 노출했을 뿐임.
- 5절 1번(손으로 고친 값이 덮어써짐)도 같은 원인(`ON CONFLICT ... DO UPDATE`가 `MARKER_COLS`
  전부를 갱신).
- **제안(두 문제 한 번에):** `marker_tombstones(natural_key PK, deleted_at, reason)` 테이블.
  관리자 삭제 시 `natural_key`를 여기 넣고, `/admin/ingest`는 tombstone에 있는 키를 건너뛰고
  `skipped` 수만 응답. "되돌리기"는 tombstone 한 줄 지우기. 로컬 DB는 안 건드림(push 쪽 수정 없음).

**3. 4-1(지도에서 내리기) 설계.**
- 주소: `POST /admin/markers/:id/expire`(내리기), `POST /admin/markers/:id/restore`(되돌리기).
- 저장: `markers.hidden_at TEXT NULL` 추가(`deploy/schema.sql` + D1 마이그레이션). `MARKER_COLS`에는
  넣지 않음 → 자동 수집이 다시 업서트해도 `hidden_at`은 안 바뀜(내린 행사가 다시 보이는 일 없음).
  로컬 `MarkerRecord`에도 없음(로컬은 "내림" 개념 없음).
- 사용자 화면: `GET /markers`·`GET /markers/search`에서 `hidden_at IS NULL`만. 응답 형식은
  그대로(계약 변경 없음).
- 관리자 화면: `GET /admin/markers`에 `hidden_at` 추가 → 화면에서 "내려감" 딱지 + 되돌리기 버튼.
- 완전 삭제: 기존 정리 cron(매일 03:00 KST, `purgeExpired`)에 조건 추가 — `hidden_at`이 3일 넘은
  행사는 지우고 **tombstone도 같이 넣음**(그래야 다음 수집 때 다시 안 들어옴). "3일"은
  `PURGE_GRACE_DAYS`와 같은 값으로 묶음. Cowork 쪽 문구("3일 동안은 지난 행사에 남아 있어요")와
  맞는지 확인 부탁.
- 구현 순서: tombstone 테이블 → 관리자 삭제가 tombstone 넣기 → ingest 건너뛰기 → `hidden_at` →
  expire/restore → purge 조건. 2·3번 묶어서 한 번에 함(다음 작업).

**4. 나머지에 대한 짧은 답.**
- 4-2(행사 수정): 손댄 칸을 기록하는 `hand_edited_fields` 칸(JSON 배열)이 필요. ingest는 그 칸을
  건너뛰게. 건물 바꿀 때 좌표는 "좌표를 같이 받기"로 가려 함(Worker에 건물 사전을 옮기는 건 지금
  규모에 과함). 이건 3번 다음에.
- 4-3(실패 제보 직접 등록): `POST /admin/ingest`를 쓰되 화면이 `natural_key`·`expires_at`·좌표를
  채워서 보내야 함. 좌표는 건물 코드로 화면이 못 구하므로 행사 수정 때 같은 방식으로 받아야 함 —
  4-2 다음.
- 4-4(장소변경 새 장소 글): 찬성. `handleReportMoved`가 `POST /markers/{id}/report`에 `note`를
  실어 보내도록 바꾸면 백엔드는 이미 받음. 이건 프론트 변경이라 프론트 세션(이 폴더)이 할 일 —
  요청 주시면 바로 함(이번 턴에는 안 건드림).
- 5절 3번(처리 완료 = 삭제): 되돌릴 수 없는 게 맞음. 상태 칸을 넣으려면 `marker_reports`/
  `feedback`에 `status`·`resolved_at`이 필요 — 2단계 뒤에 같이 검토.
- 5절 6번(행사 낱말 없는 글이 버려짐): 4-3 전까지는 관리자가 직접 올릴 수 없는 게 맞음.
  `is_map_worthy()` 조정은 자동화 쪽 소관(`docs/OPEN_ITEMS.md` 3절과 같이 봐야 함).

**계획 변경 (2026-10-05, 사용자 요청):** 4-2 중 **장소 수정**(건물·호실 바꾸고 좌표 다시 잡기)을
중간고사 전에 끝냄 — 그 다음 작업(행사 수정 전체, 4-3)이 이 위에 얹히므로. 우선순위:
1) tombstone(5절 2번) → 2) `hand_edited_fields` + ingest가 손댄 칸 건너뛰기 → 3) 장소 수정
(`PATCH /admin/markers/:id`: `building_code`·`room`·`location_raw`) → 4) `hidden_at`(4-1).

장소 수정 설계 제안(백엔드 확인 필요):
- 좌표: Worker에 건물 사전이 없으므로 D1 `buildings(code PK, name, lat, lng)` 테이블을
  `maps/kaist/buildings.json`에서 생성한 SQL로 채움. 화면은 건물 목록을 `GET /admin/buildings`로 받아
  고르게 함(직접 좌표 입력 없음). 좌표는 `geocode_source='manual'`.
- 손댄 칸은 `hand_edited_fields`(JSON 배열, 예 `["building_code","lat","lng"]`)에 기록. ingest 업서트는
  이 칸들을 SET에서 뺌 — 그래야 자동 수집이 다시 와도 손댄 장소가 안 돌아감.
- 응답: `PATCH` 후 `GET /markers`에 즉시 반영.

**배포 기록 (2026-10-05, Claude Code 세션):** 커밋 `43426fd`, `wrangler deploy` 버전
`2b556ef6`. 라이브 확인: `/admin` 200 (시크릿 입력 화면 정상, 콘솔 오류 없음),
`/markers`·`/special-period` 200, `/admin/markers` 인증 없이 401. 실제 데이터로 9개 화면
훑기는 시크릿이 필요해서 아직 안 함 — 사용자가 `/admin`에서 직접 한 번 훑어 주면 됨.
(시크릿 없이 데이터 화면은 확인 못 함 — "미검증" 항목.)
