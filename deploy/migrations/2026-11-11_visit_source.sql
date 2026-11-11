-- 기존 D1(테이블이 이미 있는 DB)에 visit_source 테이블을 추가하는 1회성 마이그레이션.
-- deploy/schema.sql은 새 DB용이라 CREATE TABLE IF NOT EXISTS만 있어서 기존 DB엔 그대로
-- 적용해도 안전하지만(이 테이블은 ALTER가 아니라 신규 CREATE라 중복 실행도 안전함).
--   로컬:  npx wrangler d1 execute mapit --local  --file=../migrations/2026-11-11_visit_source.sql
--   원격:  npx wrangler d1 execute mapit --remote --file=../migrations/2026-11-11_visit_source.sql

CREATE TABLE IF NOT EXISTS visit_source (
  client_hash TEXT PRIMARY KEY,
  ref         TEXT NOT NULL,
  first_seen  TEXT NOT NULL
);
