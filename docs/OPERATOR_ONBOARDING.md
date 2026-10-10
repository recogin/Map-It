# Map-It — 운영자 온보딩 가이드

6주차 수업 피드백("Map-It이 기술로 도입되면 운영자가 할 정보 수집·로컬라이징·
초기 셋업 흐름을 명확히 정리해야 한다")에 대응해서 작성. STadium(POSTECH,
2026-11-14)·충남대(10월 말~11월 초) 실증 직전 참고용이기도 함.

**먼저 읽을 것:** 이 문서는 "지금 코드로 당장 할 수 있는 것"과 "아직 코드가
안 받쳐줘서 패치가 필요한 것"을 구분해서 적음. `docs/IMPLEMENTATION.md`
§4-1a가 말하는 "설정만으로 새 인스턴스를 찍어내는 플랫폼"은 아직 목표고,
지금은 그 중간 단계임 — 과장하지 않음.

---

## 1. 새 캠퍼스/이벤트를 올릴 때 — 경로 두 가지

### 경로 A. 손 큐레이션 (짧은 단발 행사 — STadium 같은 하루짜리에 적합)

카포전(POKA WAR 2026)에서 쓴 방식. `archive/events/push_kapo_venues.py`가
재사용 가능한 템플릿(자세한 패턴은 그 파일 docstring).

1. 장소·일정을 사람이 직접 조사 (공식 자료·주최 측 문의).
2. 각 장소의 좌표를 구함 — Kakao 지도에서 길게 눌러 좌표 복사, 또는
   OSM(openstreetmap.org)에서 건물 찾아 좌표 확인.
3. `archive/events/push_kapo_venues.py`를 복사해서 새 스크립트 작성 —
   장소 상수 + 일정 리스트 + `natural_key`(재실행해도 중복 안 생기게) +
   `expires_at`(KST→UTC 변환, `to_utc_iso` 패턴 그대로).
4. `python -m scripts.<새 스크립트>` 실행 → `POST /admin/ingest`로 D1에 올라감.
5. `/admin`(§3 참고)에서 확인·수정.

**장점:** 하루 안에 끝남, 코드 패치 없음. **한계:** "범용화 증명"은 아님 —
다음에 또 수작업.

### 경로 B. Building Dictionary (반복 쓸 캠퍼스 — 충남대처럼)

NFR-05("config 변경만으로 신규 환경 추가") 실증 대상. 지금 코드 기준
**이대로는 안 되고 아래 "지금 막힌 것"의 패치가 먼저 필요함.**

1. 캠퍼스 bbox(`min_lat,min_lon,max_lat,max_lon`) 확보 — 구글맵에서 캠퍼스
   테두리 좌표 4개 읽으면 됨.
2. `maps/<env>/`(예: `maps/cnu/`) 디렉토리 만들고, `maps/kaist/config.yaml`을
   본떠 같은 모양으로 작성 — **지금은 코드가 이 파일을 안 읽지만**, 다음에
   코드가 읽게 바뀔 때를 위해 관례로 같이 적어둠.
3. `.env`에 `MAPIT_ENV=cnu`(그 캠퍼스 이름)를 넣고 `core/geocoder.py`의
   `fetch_all_buildings(bbox=...)`를 그 bbox로 돌려서 `maps/<env>/buildings.json`
   을 만듦(Overpass/OSM 데이터 기반, Kakao API 아님 — PRD FR-04 설명은 구현과
   다름, 실제로는 OSM 사용). `MAPIT_ENV`를 안 바꾸면 기본값 `kaist` 경로를
   그대로 덮어쓰니 주의(2026-10-10부터 환경변수화됨, 아래 참고).
4. 크롤러 연결 여부 결정 — 그 캠퍼스 포털/공지 구조를 조사해서 자동
   수집할지(`core/crawler.py` 확장 필요, 구조가 KAIST와 다를 가능성 큼),
   아니면 제출 큐(FR-12, `POST /submissions`)로 사람이 직접 텍스트/링크를
   넣는 쪽으로 할지. 소규모면 후자가 훨씬 쌈.
5. `scripts/push_to_d1.py`로 D1에 업로드.

## 2. ⚠ 지금 막힌 것 / 결정이 필요한 것

- [x] **`core/geocoder.py`의 경로가 KAIST에 하드코딩됨 — 해결(2026-10-10,
  커밋 `3f1bbd7`).** `BUILDINGS_JSON`·`BUILDING_ALIASES_JSON`·
  `BUILDINGS_SKIPPED_JSON`이 `.env`의 `MAPIT_ENV`(기본값 `kaist`)로
  `maps/<env>/*.json`을 고르게 바뀜. 경로 B를 쓸 땐 `.env`에 `MAPIT_ENV=cnu`
  같은 값만 넣으면 됨(모듈 임포트 시점에 읽으므로 스크립트 시작 전에 설정).
- [x] **`markers` 테이블에 캠퍼스/환경 칸 없음 — 해결(2026-10-10, 커밋 `5cfb23d`).**
  `markers.environment`(기본값 `kaist`) 추가, `GET /markers`·`/markers/search`에
  `?environment=` 필터 추가(파라미터 없으면 지금처럼 전부 — 하위 호환). 로컬 검증
  완료, 원격 미적용(아래 "남은 일" 참고).
  - **아직 남은 일:** ① 원격 D1에 `deploy/migrations/2026-10-10_environment.sql`
    적용 + Worker 배포(그래야 라이브에 실제로 생김). ② ~~`scripts/push_to_d1.py`가
    `environment`을 안 보냄~~ — **해결(2026-10-10, 커밋 `e32d817`)**, `MarkerRecord.environment`
    (로컬 저장 단계, `.env`의 `MAPIT_ENV` 기본값 반영)을 그대로 보냄. 충남대
    데이터를 올릴 땐 `.env`에 `MAPIT_ENV=cnu`만 넣으면 됨(`core/geocoder.py`와
    같은 스위치). `archive/events/push_kapo_venues.py`류 손 큐레이션 스크립트는
    여전히 직접 `"environment": "cnu"`를 명시해야 함(경로 A는 DB를 안 거쳐서
    이 자동 반영 대상이 아님). ③ 프론트(`AgendaView`/`MapView.jsx`)는 아직 이 파라미터를 안 씀 —
    여러 캠퍼스를 **동시에** 띄우려면 프론트가 `?environment=`로 거르도록
    바꿔야 함. 그 전까지는 행사 기간이 안 겹치게 운영하는 게 안전함(기존 조언
    그대로 유지).

## 3. 현장 운영 체크리스트 (행사 당일)

- `.env`: `MAPIT_WORKER_URL`, `MAPIT_INGEST_SECRET` 채워져 있는지 확인(로컬
  스크립트로 push할 때 필요).
- `/admin` 접근 — 영구 키 또는 강의실·외부 컴퓨터처럼 공용 기기면 기한부
  임시 키(`TEMP_ADMIN_SECRET`/`TEMP_ADMIN_EXPIRES`, `docs/DEPLOYMENT.md` §2
  "발표·시연용 기한부 임시 키" 참고 — 발표용으로 만들었지만 현장 운영에도
  똑같이 재사용 가능).
- 현장 중 할 일: 제보함(현장/행사/오류 탭) 모니터링, 끝난 행사는 관리자가
  직접 "종료 처리"(제보 수로 자동 처리 안 됨, B8/B9), 필요하면 특별 기간
  배너/마커색 설정(`POST /admin/special-period`).
- 행사 끝난 뒤: 따로 정리할 필요 없음 — `expires_at` 지나면 3일 유예 뒤
  자동 purge + tombstone(재유입 방지, B1). 급하게 지워야 하면
  `DELETE /admin/markers/:id`.

---

## 참고

경로 B가 실제로 코드 패치 없이 되게 만드는 작업은 `docs/IMPLEMENTATION.md`
§4-1a·§4-12, 백로그는 `docs/OPEN_ITEMS.md` §0·§9. 배포 전체 구조는
`docs/DEPLOYMENT.md`.
