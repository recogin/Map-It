-- 기존 D1(markers 테이블이 이미 있는 DB)에 zone_id/zone_order 칼럼을 추가하는 1회성 마이그레이션.
-- deploy/schema.sql은 새 DB용이라 CREATE TABLE IF NOT EXISTS만 있어서 기존 테이블에는 칸이 안 생김.
-- 이미 적용된 DB에서 다시 실행하면 "duplicate column" 에러가 나므로 한 번만 돌릴 것.
--   로컬:  npx wrangler d1 execute mapit --local  --file=../migrations/2026-10-17_zone.sql
--   원격:  npx wrangler d1 execute mapit --remote --file=../migrations/2026-10-17_zone.sql

ALTER TABLE markers ADD COLUMN zone_id TEXT;
ALTER TABLE markers ADD COLUMN zone_order INTEGER;
