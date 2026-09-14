-- Map-It — Cloudflare D1 스키마 (docs/DEPLOYMENT.md)
-- 적용: wrangler d1 execute mapit --remote --file=deploy/schema.sql
--
-- markers 테이블은 core/db.py 의 MarkerRecord 와 필드가 1:1. 추가된 것:
--   natural_key  — 재-push 시 업서트 키 (source_url 또는 title|date_start|building_code 해시)
--   ended_reports 는 저장하지 않고 marker_reports 에서 COUNT 로 계산한다.

CREATE TABLE IF NOT EXISTS markers (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  natural_key     TEXT    NOT NULL UNIQUE,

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

  result          TEXT,                  -- kaist | postech | NULL(미정) — 카포전 경기 결과, admin에서만 설정

  lat             REAL,
  lng             REAL,
  geocode_source  TEXT,

  source_url      TEXT,
  expires_at      TEXT    NOT NULL,      -- ISO8601, UTC. WHERE expires_at > now 로 TTL 필터
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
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
