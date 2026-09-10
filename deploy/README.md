# deploy/ — Cloudflare 배포

전체 설계와 카포전 스코프는 [`../docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md).

```
deploy/
  schema.sql        D1 스키마 (markers · marker_reports · feedback)
  worker/           Cloudflare Worker — 읽기 API + 사용자 제보
    wrangler.toml
    src/index.js
```

프론트(`frontend/`)는 Cloudflare Pages에 별도 배포한다 — `docs/DEPLOYMENT.md` §6.

## 최초 설정 (한 번)

```bash
cd deploy/worker
npx wrangler login
npx wrangler d1 create mapit                     # 출력된 database_id 를 wrangler.toml 에 붙여넣기
npx wrangler d1 execute mapit --remote --file=../schema.sql
npx wrangler secret put INGEST_SECRET            # 임의의 긴 문자열 — .env 의 MAPIT_INGEST_SECRET 과 동일하게
npx wrangler deploy                              # → https://mapit-api.<계정>.workers.dev
```

배포 URL을 레포 루트 `.env` 의 `MAPIT_WORKER_URL` 에 넣는다.
`wrangler.toml` 의 `ALLOWED_ORIGIN` 을 Pages 도메인으로 좁힌다(배포 안정화 후).

## 마커 올리기 / 제보 내려받기 (레포 루트에서)

```bash
python -m scripts.push_to_d1          # 로컬 markers.db → D1 (만료 안 된 것)
python -m scripts.push_to_d1 --all    # 전부
python -m scripts.pull_reports        # 현장 제보·의견 조회
```

## 로컬에서 Worker 돌려보기

```bash
cd deploy/worker
echo 'INGEST_SECRET = "dev-secret"' > .dev.vars   # gitignore 됨
npx wrangler dev --local                          # http://localhost:8787
```
