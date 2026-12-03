-- Map-It — Cloudflare D1 스키마 (docs/DEPLOYMENT.md)
-- 적용: wrangler d1 execute mapit --remote --file=deploy/schema.sql
--
-- markers 테이블은 core/db.py 의 MarkerRecord 와 필드가 1:1. 추가된 것:
--   natural_key  — 재-push 시 업서트 키 (source_url 또는 title|date_start|building_code 해시)
--   ended_reports 는 저장하지 않고 marker_reports 에서 COUNT 로 계산한다.

CREATE TABLE IF NOT EXISTS markers (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  natural_key     TEXT    NOT NULL UNIQUE,
  environment     TEXT    NOT NULL DEFAULT 'kaist', -- maps/<env>/ 키. 캠퍼스 구분(2026-10-10, 다중 캠퍼스 준비)

  title           TEXT    NOT NULL,
  date_start      TEXT    NOT NULL,      -- YYYY-MM-DD
  date_end        TEXT,
  time_start      TEXT,                  -- HH:MM
  time_end        TEXT,
  is_multiday     INTEGER NOT NULL DEFAULT 0,

  building_code   TEXT,
  building_name   TEXT,
  room            TEXT,
  location_raw    TEXT,
  location_changed INTEGER NOT NULL DEFAULT 0,
  summary         TEXT,
  category        TEXT,                  -- 세미나/강연 | 행사/공연 | 동아리 행사 | NULL(미분류). LLM 분류(2026-10-12), PATCH로만 채워짐
  raw_text        TEXT,                  -- 추출 직전 원문 전체(/admin/ingest가 채움). LLM 분류용 입력, 관리자 응답에만 포함(공개 API엔 안 내려줌)
  daily_recurring INTEGER NOT NULL DEFAULT 0, -- true면 date_start~date_end 매일 time_start~time_end만(연속 아님). 관리자 수동 지정, PATCH로만 채워짐(2026-10-14)
  zone_id         TEXT,                  -- 구간형 행사(공사·축제 구간 등)를 묶는 공유 키. NULL이면 평범한 점 마커(2026-10-17)
  zone_order      INTEGER,               -- 같은 zone_id 안에서 선으로 이을 순서. zone_id 없으면 의미 없음
  event_group_id  TEXT,                  -- 마커 행 여러 개=행사 1건으로 묶는 공유 키(끊긴 구간, 순차 다중 장소 등). 핀은 각자 찍히고 집계만 묶임. NULL이면 평범한 마커(2026-10-30)
  food            TEXT,                  -- 간식 | 식사 | NULL(없음/미확인). 분류와 별개인 "혜택" 플래그, PATCH로만 채워짐(2026-10-25)
  food_note       TEXT,                  -- food 보충 메모, 80자 이내

  result          TEXT,                  -- kaist | postech | NULL(미정) — 카포전 경기 결과, admin에서만 설정

  lat             REAL,
  lng             REAL,
  geocode_source  TEXT,

  source_url      TEXT,
  image_url       TEXT,                  -- 포스터 이미지(공개 URL 또는 R2 업로드 결과). /admin/ingest가 채움, 공개 API에도 내려감(2026-10-16)
  expires_at      TEXT    NOT NULL,      -- ISO8601, UTC. WHERE expires_at > now 로 TTL 필터
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  hand_edited_fields TEXT                -- JSON 배열, 관리자가 손댄 칸. /admin/ingest가 그 칸은 덮어쓰지 않음
);

CREATE INDEX IF NOT EXISTS idx_markers_expires ON markers (expires_at);

CREATE TABLE IF NOT EXISTS marker_reports (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  marker_id    INTEGER NOT NULL,
  kind         TEXT    NOT NULL,          -- ended | moved | wrong
  note         TEXT,
  client_hash  TEXT,
  created_at   TEXT    NOT NULL,
  UNIQUE (marker_id, kind, client_hash)
);

CREATE INDEX IF NOT EXISTS idx_reports_marker ON marker_reports (marker_id, kind);

CREATE TABLE IF NOT EXISTS feedback (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  message      TEXT NOT NULL,
  client_hash  TEXT,
  created_at   TEXT NOT NULL
);

-- SUS(System Usability Scale, Brooke 1996) 10문항 응답. q1~q10은 1~5 Likert
-- 원점수 그대로 저장(가공 안 함) — sus_score는 조회 시 계산(§Worker adminReadSus).
-- 표준 도구 사용 요청(3주차 교수님 피드백) 반영, docs/FIELD_SURVEY.md 참고.
-- v6: SUS + affiliation(세그멘테이션) + Raw NASA-TLX(작업부하) 통합 단일 설문.
-- affiliation/tlx_* 는 DB 레벨에선 nullable(SQLite ALTER TABLE 제약 + 과거
-- SUS-only 응답과의 호환)이지만, Worker 쪽 postSusSurvey()가 신규 제출에는
-- 필수로 검증한다. 근거: docs/SURVEY_INSTRUMENT.md.
CREATE TABLE IF NOT EXISTS sus_responses (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  q1             INTEGER NOT NULL,
  q2             INTEGER NOT NULL,
  q3             INTEGER NOT NULL,
  q4             INTEGER NOT NULL,
  q5             INTEGER NOT NULL,
  q6             INTEGER NOT NULL,
  q7             INTEGER NOT NULL,
  q8             INTEGER NOT NULL,
  q9             INTEGER NOT NULL,
  q10            INTEGER NOT NULL,
  affiliation     TEXT,
  tlx_mental      INTEGER,
  tlx_physical    INTEGER,
  tlx_temporal    INTEGER,
  tlx_performance INTEGER,
  tlx_effort      INTEGER,
  tlx_frustration INTEGER,
  comment         TEXT,
  client_hash     TEXT,
  created_at      TEXT NOT NULL
);

-- "현재 접속자" 근사치용 하트비트. 새 폴링을 추가한 게 아니라, 프론트가 이미
-- 45초마다 부르는 GET /markers에 얹어서 client_hash의 last_seen만 갱신한다
-- (Worker recordHeartbeat()). client_hash가 PK라 행 수는 "지금까지 다녀간
-- 순유입자 수" 수준으로만 늘어나고, 요청 수만큼 늘진 않는다.
CREATE TABLE IF NOT EXISTS active_sessions (
  client_hash TEXT PRIMARY KEY,
  last_seen   TEXT NOT NULL
);

-- 시간대별 방문자 그래프용(관리자 요청, 2026-09-18). client_hash가 그 시간(KST)
-- 안에 처음 왔을 때만 한 행 기록되고(hour_bucket까지 PK), 같은 시간 안 재폴링은
-- 안 쌓인다 — "그 시간에 다녀간 순유입자 수"라 하루치 데이터가 작게 유지된다.
CREATE TABLE IF NOT EXISTS visit_log (
  client_hash TEXT NOT NULL,
  hour_bucket TEXT NOT NULL,
  PRIMARY KEY (client_hash, hour_bucket)
);

-- 첫 유입 경로(first-touch, 2026-11-11 — 1학년 대상 배포 채널 비교용). client_hash당
-- 1행, 처음 들어온 ?ref= 값만 남긴다. visit_log를 ALTER하지 않고 새 테이블로 둔 이유는
-- visit_log가 (client_hash, hour_bucket) PK라 ref를 붙이면 시간마다 중복 저장되기 때문.
CREATE TABLE IF NOT EXISTS visit_source (
  client_hash TEXT PRIMARY KEY,
  ref         TEXT NOT NULL,
  first_seen  TEXT NOT NULL
);

-- 사용자 제출 큐(POST /analyze 복구, 2026-09-30 — docs/IMPLEMENTATION.md §4-10).
-- 즉시 처리 안 하고 pending으로 쌓아두면 scripts/process_submissions.py가
-- 노트북 watcher(10초 폴링) 또는 GitHub Actions(매시)가 lease를 점유해 처리한다.
-- token은 GET /submissions/:token 조회용 — 순번(id) 대신 랜덤값이라 남의
-- 제출(텍스트·이메일)을 추측으로 못 본다.
CREATE TABLE IF NOT EXISTS submissions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  token        TEXT NOT NULL UNIQUE,
  text         TEXT,
  url          TEXT,
  email        TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',
  result       TEXT,
  client_hash  TEXT,
  created_at   TEXT NOT NULL,
  processed_at TEXT,
  claim_token  TEXT,
  claim_until  TEXT
);

-- 지운 행사의 natural_key 묘비. 관리자 삭제·정리 cron이 마커를 지울 때 여기 넣고,
-- /admin/ingest는 이 키를 건너뛴다 — 로컬 markers.db에 남은 행사가 다음 push에서
-- 되살아나는 걸 막기 위함(docs/ADMIN_REDESIGN.md 5절 2번).
CREATE TABLE IF NOT EXISTS marker_tombstones (
  natural_key  TEXT PRIMARY KEY,
  deleted_at   TEXT NOT NULL,
  reason       TEXT
);

-- "특별 기간"(축제/대회 등) 배너·마커색 — 이력 관리 없이 "현재값 하나"만
-- 유지(프론트 요청, 2026-10-01). id=1로 고정해 항상 한 행만 있게 강제하고,
-- 관리자가 POST /admin/special-period로 덮어쓴다. active 여부는 저장 안 하고
-- GET /special-period가 매번 start_date~end_date로 계산(날짜 지나도 수동으로
-- 끌 필요 없게).
CREATE TABLE IF NOT EXISTS special_period (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  name         TEXT,
  start_date   TEXT,
  end_date     TEXT,
  marker_color TEXT,
  updated_at   TEXT
);
