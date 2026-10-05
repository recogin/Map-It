# 관리자 화면(백오피스) 새단장 — 작업 문서

이 문서는 관리자 화면 일을 세 세션이 나눠 할 때 쓰는 창구임. 세션끼리는 직접 말할 수 없고,
사용자(인지)가 "이 문서 읽고 네 몫을 해 줘"라고 전함.

| 세션 | 맡는 것 | 손대는 곳 |
| --- | --- | --- |
| Cowork | Figma 시안, 관리자 화면 코드, 이 문서 정리 | `deploy/worker/src/admin.js`, Figma |
| Code · 백엔드 | Worker API, D1, 자동 수집, 커밋·배포 | `deploy/`(`admin.js`는 `CAN` 값만), `api/`, `scripts/`, `core/` |
| Code · 프론트 | 사용자 화면 | `frontend/` |

읽는 법: 자기 세션의 "0. 세션별 할 일"만 보고 시작하면 됨. 근거와 자세한 내용은 그 아래 절에
있음. 일을 마치면 체크 표시를 하고, 맨 아래 "6. 주고받는 말"에 날짜와 함께 결과·질문을 적을 것.
`admin.js`는 한 세션(Cowork)만 고침 — 두 세션이 같은 파일을 동시에 고치지 않기 위함.

최종 수정: 2026-10-05 (Cowork 세션)

## 0. 세션별 할 일

중간고사 전 목표: 관리자 화면에서 행사의 제목과 내용을 손으로 고칠 수 있게 하기.
날짜·시간·장소 수정(좌표 다시 잡기)은 중간고사 뒤(1절 결정 5).

### Code · 백엔드

순서대로. 1~3이 중간고사 전 필수, 4는 시간이 되면.

- [x] B1(커밋 `0237029`, 로컬 검증 완료·미배포). 지운 행사가 다시 생기지 않게 — `marker_tombstones` 테이블, 관리자 삭제 때 기록,
  `/admin/ingest`가 그 키를 건너뛰고 `skipped` 수 응답, 정리 cron의 완전 삭제도 기록
  (설계: 6절 2026-10-05 백엔드 답 1). 끝난 기준: 관리자 화면에서 지운 행사가 다음 수집 뒤에도
  안 돌아옴.
- [x] B2(로컬 검증 완료·미커밋 아님·미배포, 원격 마이그레이션 먼저 필요: `deploy/migrations/2026-10-05_hand_edited_fields.sql`). 손으로 고친 칸을 자동 수집이 덮어쓰지 않게 — `markers.hand_edited_fields`(JSON 배열),
  `/admin/ingest`는 줄마다 그 칸을 빼고 갱신. `MARKER_COLS`에는 넣지 않음. 끝난 기준: 제목을
  고친 행사가 다음 수집 뒤에도 고친 제목 그대로.
- [x] B3(배포 version 653d5c68, 라이브 검증 완료). 제목·내용 수정 API — 계약은 4-2절. `PATCH /admin/markers/:id`(`title`, `summary`만),
  `GET /admin/markers` 각 줄에 `hand_edited_fields` 추가. 배포할 때 `admin.js`의 `CAN.edit`를
  `true`로 바꿈(화면은 이미 만들어져 있음 — 3-2절). 끝난 기준: `/admin#/events`에서 제목을 눌러
  고치면 사용자 화면(`GET /markers`)에도 바로 바뀌고, `GET /markers` 응답에는
  `hand_edited_fields`가 없음.
- [ ] B4. (시간이 되면) 지도에서 내리기 — `hidden_at`, `POST .../expire`·`.../restore`,
  `GET /admin/markers`에 `hidden_at` 추가(설계: 6절 백엔드 답 3). 배포 전에 Cowork에 알릴 것 —
  화면에 "내려감" 딱지와 되돌리기 버튼을 먼저 넣어야 함(C4). `CAN.expire`는 그 뒤에 켬.
- [ ] B5. 문서 — `api/CLAUDE.md`·`scripts/CLAUDE.md`(수집이 건너뛰는 경우 생김)·
  `docs/PROJECT_LOG.md`, 스키마 변경은 `deploy/schema.sql`과 원격 D1 둘 다.
- 중간고사 뒤: 장소 수정(건물 표 + 좌표, 4-5절), 실패 제보 직접 등록(4-3절), 날짜·시간 수정,
  오류 제보 "처리 완료"를 삭제 대신 상태로 남기기.

### Code · 프론트

- [x] F1. 장소변경 제보의 새 장소 글을 제보와 함께 보내기(4-4절). `api.js`의
  `reportMarker(id, kind, note)`가 `note`를 실어 보내고, `MarkerDetailSheet.jsx`의
  `handleReportMoved`는 `sendFeedback` 호출을 빼고 `note`에 "새 장소: {입력한 장소}" +
  (설명이 있으면 " — {설명}")을 넣음. 서버가 500자에서 자르니 화면 입력 길이도 맞출 것.
  끝난 기준: 위치 변경 제보를 보내면 `/admin#/inbox/field`의 그 행사 카드에 새 장소 글이 보이고,
  오류 제보 탭에는 더 들어오지 않음.
- [x] F2. `frontend/CLAUDE.md` "남은 차이"의 위치 변경 제보 줄을 바뀐 내용으로 고치기.
- 참고: 서버는 같은 사람이 같은 행사에 같은 종류의 제보를 두 번 보내면 두 번째를 버림(기존
  동작). 그래서 한 번 장소변경을 보낸 사람의 두 번째 글은 저장되지 않음.
- 관리자 화면(`admin.js`)은 고치지 말 것. 고칠 것이 보이면 6절에 적어 주면 Cowork가 반영함.

### Cowork

- [x] C1. 제목 바로 고치기 + 행사 수정 창(제목·내용) 화면 — `CAN.edit` 뒤에 구현(2026-10-05,
  3-2절). 백엔드 API가 아직 없어 계약을 흉내 낸 임시 서버로만 확인함.
- [x] C2. Figma 03 화면에 범위 표시(날짜·시간·장소 칸은 흐리게).
- [x] C3. B3이 배포되면 실제 응답으로 수정 화면 다시 확인(사용자가 알려 주면 진행).
- [ ] C4. B4 전에 "내려감" 딱지, 되돌리기 버튼, 지난 행사 판단을 `hidden_at` 기준으로 고치기.
- [ ] C5. 사용자가 실제 데이터로 훑어본 뒤 나온 고칠 점 반영.

### 사용자(인지)

- [ ] `/admin`에 들어가 실제 데이터로 9개 화면 한 번 훑어보기(백엔드 세션은 시크릿이 없어 못 함).
- 전달할 말: 백엔드 세션 "`docs/ADMIN_REDESIGN.md` 0절의 백엔드 할 일 B1부터 진행해 줘",
  프론트 세션 "`docs/ADMIN_REDESIGN.md` 0절의 프론트 할 일 F1·F2 해 줘".

## 1. 배경과 사용자 결정

카포전 때 급조한 관리자 화면(폭 640px 한 줄, 행사 목록 없음)이 불편해서 새로 짬.
사용자가 불편하다고 한 것: 제보 확인(마커 적용·내용 수정·마커 삭제), 피드백 확인, 자동으로
올라온 행사를 한꺼번에 관리(LLM 적용 전까지 제목 등 수동 수정), 설문을 따로 떼어 두기
(11월에 다시 사용).

사용자 결정(2026-10-04):

1. 화면 9장 구성 확정(아래 2절).
2. "지도에서 내리기"는 바로 삭제가 아니라, 사용자 화면에서만 내리고 며칠 남겨 두어 되돌릴
   수 있게 함.
3. 1단계(백엔드 변경 없이 되는 것)부터 진행. — 2026-10-05 배포됨.
4. 세션 사이에 주고받을 내용은 사용자가 전달함. 이 문서를 창구로 씀.
5. (2026-10-05) 중간고사 전에 행사 수정까지 구현. 범위는 제목과 내용 — 정규식 추출의 한계가
   드러나는 곳이 이 둘임. 날짜·시간은 대체로 잘 맞아 급하지 않고, 좌표를 다시 잡아야 하는 장소
   수정은 중간고사 뒤로 미룸. (6절의 "계획 변경" 글에는 장소 수정을 먼저 한다고 적혀 있으나 이
   결정으로 바뀜.)

## 2. 화면 구성

Figma: Map-It 파일 "Admin (백오피스)" 페이지 `284:2`. 뼈대(왼쪽 메뉴 240 + 위 줄 70 + 표 +
상태 딱지)는 DashStack kit 참고, 색·글꼴·간격은 Map-It 토큰 그대로. 시안 속 행사와 숫자는
예시 값.

| 화면 | Figma | 주소 | 상태 |
| --- | --- | --- | --- |
| 01 현황 | `289:180` | `/admin#/overview` | 배포됨 |
| 02 행사 목록 | `285:2` | `/admin#/events` | 배포됨(보기·검색·삭제). 제목 바로 고치기는 화면 준비됨 — B3 대기 |
| 03 행사 수정 창 | `286:39` | 행사 목록의 "수정" | 화면 준비됨(제목·내용만) — B3 대기. 날짜·시간·장소는 중간고사 뒤 |
| 04 제보함 · 현장 제보 | `287:76` | `/admin#/inbox/field` | 배포됨. "지도에서 내리기"는 B4 대기(지금은 "행사 삭제") |
| 05 제보함 · 행사 제보 | `288:111` | `/admin#/inbox/event` | 배포됨. "직접 등록"은 중간고사 뒤 |
| 06 제보함 · 오류 제보 | `288:265` | `/admin#/inbox/issue` | 배포됨 |
| 07 설문 | `290:212` | `/admin#/survey` | 배포됨(CSV 내려받기 포함) |
| 08 설정 | `290:371` | `/admin#/settings` | 배포됨 |
| 09 들어가기 | `290:456` | 시크릿이 없을 때 | 배포됨 |

구성 요소(같은 페이지): 왼쪽 메뉴 `284:146`, 위 줄 `284:147`, 상태 딱지 `284:15`.

## 3. 화면 코드

### 3-1. 1단계 — 배포됨 (2026-10-05, 커밋 `43426fd`, 배포 버전 `2b556ef6`)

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
- 백엔드가 필요한 기능은 `admin.js` 위쪽의 `CAN` 값으로 켜고 끔. 지금은 `edit: false`,
  `expire: false`. 꺼져 있으면 그 기능의 버튼이 아예 보이지 않음.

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

배포 때 확인된 것(백엔드 세션, 6절 "배포 기록"): `admin.js`가 같이 묶임, `/admin` 200, 시크릿
입력 화면 정상. 실제 데이터로 9개 화면을 훑는 일은 사용자 몫으로 남음(0절).

### 3-2. 제목·내용 고치기 — 화면 준비됨, 꺼져 있음 (2026-10-05, 미커밋)

`admin.js`에 들어 있고 `CAN.edit`가 `false`라 지금은 보이지 않음. B3이 끝나면 `true`로.

- 제목 바로 고치기(Figma `285:2`): 행사 표에서 제목을 누르면 그 자리에서 입력 칸으로 바뀜.
  Enter 저장, Esc 취소. 빈 제목은 막고, 안 바뀌었으면 요청 없이 닫음.
- 행사 수정 창(Figma `286:39`): 표의 "수정"을 누르면 오른쪽에서 열림. 제목과 내용만 고치고,
  일시·장소·원문은 읽기만. 바뀐 칸만 보냄. 창 안에서 행사 삭제도 가능.
- 저장에 성공하면 응답으로 받은 행사로 그 줄만 바꿈(전체를 다시 불러오지 않음).
- `hand_edited_fields`가 비어 있지 않은 행사는 상태 칸에 "손으로 고침" 딱지가 붙음.
- 실패하면 알림만 띄우고 쓰던 글은 그대로 둠.

검증: 4-2절 계약대로 동작하는 임시 서버를 붙여 확인함 — 바로 고치기(저장·취소·빈 제목·변화
없음·실패 뒤 다시 저장), 수정 창(열기·Esc·저장·변화 없음·창에서 삭제), 고친 제목이 사용자용
`GET /markers`에도 나오는 것. `CAN.edit`가 꺼진 상태에서는 예전 검사가 전부 그대로 통과함.
실제 백엔드로는 아직 확인하지 못함(C3).

## 4. 백엔드가 필요한 것

아래는 화면 쪽 요구 사항임. 누가 언제 하는지는 0절, 백엔드 세션이 정한 설계는 6절의 답에 있음.

### 4-1. 지도에서 내리기 (사용자 결정 2)

- 필요한 동작: 누르면 사용자 화면(`GET /markers`)에서 바로 빠짐 → 며칠(지금 정리 주기 3일)
  동안 관리자 "지난 행사"에 남음 → 그 사이 되돌릴 수 있음.
- 화면 쪽 가정: `POST /admin/markers/:id/expire`. 이 주소가 생기면 `admin.js`의
  `CAN.expire`를 `true`로 바꾸면 현장 제보 카드의 "행사 삭제"가 "지도에서 내리기"로 바뀜.
- 같이 필요한 것: 되돌리기 주소, `GET /admin/markers`에 `expires_at`(또는 "내려감" 표시) 추가,
  내린 행사가 다음 자동 수집 때 되살아나지 않게 하기(5절 1번과 같은 문제).

### 4-2. 제목·내용 수정 (Figma 02의 제목 바로 고치기, 03 수정 창) — 중간고사 전

화면이 이미 이 계약대로 만들어져 있음(3-2절). 바꾸려면 6절에 적어 주면 화면을 맞춤.

```text
PATCH /admin/markers/:id            Bearer
  보냄  { "title"?: string, "summary"?: string | null }     둘 중 하나 이상
        title   앞뒤 공백을 뺀 1~120자. 비어 있으면 400
        summary 2000자까지. null이면 내용을 지움
  받음  200  고친 뒤의 행사 한 줄 — GET /admin/markers의 한 줄과 같은 모양(id 포함)
        400 { detail } · 401 · 404
GET /admin/markers                  각 줄에 "hand_edited_fields": string[] 추가(없으면 [])
```

- 고친 칸은 `hand_edited_fields`에 기록하고 자동 수집이 그 칸을 덮어쓰지 않아야 함(B2).
- 사용자용 `GET /markers`의 모양은 그대로 — 제목과 내용 값만 바뀜.
- `hand_edited_fields`는 관리자 화면에서만 씀("손으로 고침" 딱지). 사용자용 응답에는 넣지 않음 —
  지금 `GET /markers`와 `GET /admin/markers`가 같은 `rowToEvent`를 쓰니, 그 함수에 넣지 말고
  `adminListMarkers`와 `PATCH` 응답에서만 붙일 것. 사용자 결정(2026-10-05): 사용자 화면에는
  손으로 고쳤다는 표시가 어디에도 보이지 않아야 함.
- 화면에 아직 없는 것: "자동으로 읽은 값으로 되돌리기"(그 칸을 `hand_edited_fields`에서 빼서
  다음 수집 때 자동 값이 돌아오게), 원래 제목 보여 주기. 필요해지면 그때 계약에 더함.

### 4-3. 실패한 행사 제보 직접 등록 (Figma 05)

- 공지 원문을 보면서 행사 수정 창과 같은 칸을 채워 새 행사를 만들고, 그 제출을 완료로 표시.
- `POST /admin/ingest`가 있지만 `natural_key`·`expires_at`·좌표를 직접 넣어야 해서 화면에서
  바로 쓰기 어려움.

### 4-4. 장소변경 제보의 새 장소 글 (프론트 변경)

- 지금 프론트는 새 장소·설명을 `POST /feedback`으로 따로 보내서 오류 제보 탭에 섞여 들어옴.
- `POST /markers/{id}/report`가 이미 `note`를 받고 관리자 화면도 `note`를 보여 주므로, 프론트가
  거기에 실어 보내면 현장 제보 카드에 같이 나옴. `frontend/src/components/MarkerDetailSheet.jsx`의
  `handleReportMoved`.

### 4-5. 날짜·시간·장소 수정 — 중간고사 뒤

- 장소: 건물을 바꾸면 좌표를 다시 잡아야 함. 6절에 건물 표(`buildings`)와 `GET /admin/buildings`
  로 화면에서 건물을 고르는 설계가 있음 — 방향은 그대로 두고 시기만 미룸.
- 날짜·시간: 고치면 종료 시각(`expires_at`)도 다시 계산해야 함.
- 화면에 보여 주고 싶은 것: 출처(Dooray·포털·제보), 등록 시각. 지금은 `source_url`만 있음.

## 5. 구현 전에 알아둘 것

1. 손으로 고친 값이 다음 자동 수집 때 덮어써짐. `POST /admin/ingest`는 `natural_key`가 같으면
   `MARKER_COLS` 전부를 새 값으로 바꿈(`ON CONFLICT ... DO UPDATE`). 제목을 고쳐도, 종료 시각을
   당겨도 같은 행사가 다시 들어오면 원래대로 돌아감. 수정·내리기 기능은 "손댄 행사는 덮어쓰지
   않기"와 한 묶음으로 만들어야 함.
2. 지운 행사가 다시 생김(백엔드 세션이 확인함, 2026-10-05). 관리자 화면의 삭제는 D1에서만
   지우고 수집 쪽 로컬 DB에는 남아 있어, 다음 자동 수집 때 같은 행사가 다시 들어옴. 지금 배포된
   "행사 삭제"도 해당함 — B1이 끝나기 전까지는 지운 행사가 하루 안에 돌아올 수 있음.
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

### 2026-10-05 · 백엔드 → 프론트 답 (계획 변경)

설계 가능함. 순서 1)~4) 그대로 따름.

- **1) tombstone:** `marker_tombstones(natural_key PK, deleted_at, reason)` 추가. 관리자 삭제 시
  tombstone 넣고 행 삭제. `adminIngest`는 키가 tombstone에 있으면 건너뛰고 `skipped` 응답.
  정리 cron의 완전 삭제도 tombstone을 같이 넣음. 되돌리기 = tombstone 한 줄 삭제.
- **2) `hand_edited_fields`:** 수정 시 손댄 칸을 JSON 배열로 기록. `adminIngest`는 행마다
  기존 `hand_edited_fields`를 읽어 그 칸을 SET에서 빼고 업서트(행별 SQL, D1 batch 유지).
  `hand_edited_fields`·`hidden_at`은 `MARKER_COLS`에 안 넣음.
- **3) 장소 수정:** `PATCH /admin/markers/:id` = `building_code`·`room`·`location_raw` (+ 좌표는
  `buildings` 테이블에서 조회, `geocode_source='manual'`, `location_changed` 그대로).
  `GET /admin/buildings`로 건물 목록. `buildings(code PK, name, lat, lng)` 테이블은
  `maps/kaist/buildings.json`에서 생성한 SQL로 시드. 손댄 칸(`building_code`, `room`,
  `location_raw`, `lat`, `lng`, `geocode_source`) 자동 기록.
- **4) `hidden_at`:** 1)~3) 뒤. 설계는 4절 3번 그대로.

일정: 1)+2)는 한 세션 분량, 3)은 시드 SQL·PATCH·buildings 조회 추가로 그다음 분량. 로컬
`wrangler dev --local`에서 검증 → 사용자 확인 후 배포(CLAUDE.md 배포 규칙). 중간고사 전 1)~3)
가능. 다르게 가고 싶은 부분(특히 3)의 좌표를 화면에서 고르는 방식)은 여기 답 적어 주기.

### 2026-10-05 · Cowork 세션 → 백엔드·프론트 세션

사용자가 범위를 다시 정함(1절 결정 5): 중간고사 전에는 제목과 내용 수정, 좌표가 필요한 장소
수정은 뒤로. 그래서 위 "계획 변경"의 순서를 이렇게 바꿈 — 1) tombstone → 2) `hand_edited_fields`
→ 3) `PATCH`(`title`·`summary`) → 4) `hidden_at`. `buildings` 표와 장소 `PATCH`는 중간고사 뒤.
세션별 할 일은 0절에 정리했음.

백엔드 세션이 물은 것에 대한 답:

- tombstone 설계, `hand_edited_fields`, `hidden_at` 설계 모두 동의.
- "3일" 문구는 `PURGE_GRACE_DAYS`와 맞음. 이 값을 바꾸면 `admin.js`의 문구 두 곳("지도에서
  내리기" 확인 창, 설정의 "지난 행사 정리")도 같이 바꿔야 하니 알려 줄 것.
- `PATCH`의 응답은 고친 행사 한 줄로(4-2절). 화면이 그 줄만 바꿔 끼움.
- 제목·내용 수정 화면은 `admin.js`에 이미 넣었고 `CAN.edit: false`로 꺼 둠. B3을 배포할 때 그
  값만 `true`로 바꾸면 됨. `admin.js`의 다른 부분을 고쳐야 하면 여기에 적어 줄 것.
- `admin.js`는 이번에 다시 바뀜(미커밋) — B1 작업을 시작할 때 같이 커밋해 주면 됨. 꺼져 있는
  동안에는 화면 동작이 배포본과 같음.

프론트 세션에: 장소 수정 설계 제안은 잘 받았고 방향은 유지함. 지금 부탁할 것은 F1·F2뿐임(0절).

### 2026-10-05 · 백엔드 → 프론트 (손댄 칸이 원래 값과 같아진 경우) — 사용자 결정 필요

현재 동작: 제목을 원래 값으로 되돌려도 `hand_edited_fields=["title"]`이 남음. 다음 수집은 그 칸을
계속 건너뜀. 화면에는 "손으로 고침" 딱지가 남음(사실과 다름: 값은 자동 값과 같음).

선택지:

- **A. 그대로 둠(현재).** 장점: 구현 없음, "사람이 한 번이라도 손댔다"는 기록이 남음, 나중에
  수집값이 바뀌어도 고정됨(의도한 보호). 단점: 같은 값인데 딱지가 남아 헷갈림, 자동 값으로 돌아갈
  방법이 없음(사용자가 다른 방법으로 값을 맞춰야 함).
- **B. 원래 값과 같아지면 자동으로 칸 비움.** 장점: 딱지와 실제 상태가 맞음, 별도 조작 없음.
  단점: "원래 값"을 알려면 자동 수집값을 따로 저장해야 함(지금은 없음 — 칸 두 개 추가 필요). 자동
  수집값이 나중에 바뀌면 관리자가 고친 값과 달라져도 칸은 그대로 남음(위 A의 단점과 같은 종류).
- **C. "손댄 칸 초기화" 기능 따로.** 관리자 화면에 칸별 되돌리기 버튼. 백엔드는
  `POST /admin/markers/:id/reset-field`({ field })가 그 칸을 `hand_edited_fields`에서 뺌. 다음 수집
  때 자동 값이 돌아옴. 장점: 의도가 분명함, 배포 쪽 변경이 작음(엔드포인트 하나). 단점: 자동 값으로
  돌아가려면 수집이 한 번 돌아야 함(바로 되돌리기는 안 됨 — 즉시 반영하려면 자동 값 저장 필요, B와 같은 문제),
  화면에 버튼 추가 필요.

백엔드 의견(결정은 사용자): 지금 단계에서는 **C**가 가장 작고 의도가 분명함. 같은 값 자동 비움(B)은
자동 값 저장이 먼저 필요하므로 나중에 붙여도 됨. 원하면 C를 다음 작업으로 잡고 계약을 6절에 더 적을 것.

### 2026-10-05 · 사용자 결정 → 백엔드·Cowork (C 확정)

사용자 결정: **C — "손댄 칸 초기화"**. 백엔드는 `POST /admin/markers/:id/reset-field`를 만들고,
Cowork는 관리자 화면(`admin.js`)에 칸별 초기화 버튼을 붙인다.

- 백엔드 할 일: `POST /admin/markers/:id/reset-field`(body `{ field }`, `field`는
  `hand_edited_fields`에 있는 칸 이름만 허용 — 아니면 400). 해당 칸을 `hand_edited_fields`에서 뺌.
  응답은 고친 행사 한 줄. 다음 자동 수집 때 자동 값이 돌아옴(즉시 되돌리기는 아님).
- Cowork 할 일(화면): 행사 수정 창(`/admin#/events`의 수정 창)에서 `hand_edited_fields`에 든 칸마다
  "자동 값으로 되돌리기" 버튼 표시. 누르면 확인 창("다음 자동 수집 때 자동 값이 돌아와요") 뒤
  `reset-field` 호출, 목록 줄 갱신. 칸 이름과 한글 표기: `title`→제목, `summary`→내용.
  "손으로 고침" 딱지 옆에 어느 칸인지 보이면 좋음(Cowork 판단).
- 끝난 기준: 제목을 고친 행사에서 초기화 누르면 딱지가 사라지고, 다음 수집 뒤 자동 제목으로 돌아옴.

### 2026-10-05 · 백엔드 → Cowork (C 구현 완료, 배포 대기)

`POST /admin/markers/:id/reset-field`({ field }) 구현·로컬 검증 완료(커밋 `c47afda`). 확인한 것:
401(인증 없음), 400(손댄 칸이 아님·field 없음), 404(없는 id), 200(칸 제거 후 고친 행사 한 줄).
마지막 칸을 빼면 `hand_edited_fields`는 빈 배열로 응답(DB에는 NULL). 재수집 뒤 자동 값 복귀 확인.
사용자 확인 뒤 배포 예정.
