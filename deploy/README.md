# Cloudflare deployment

Map-It is deployed as two Cloudflare Workers backed by one D1 database:

- Frontend: <https://mapit.recogin.workers.dev>
- API and admin: <https://mapit-api.recogin.workers.dev>

See [`../docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md) for architecture, routes,
secrets, cron behavior, and operating procedures. The repository configuration
is already linked to the production D1 database; do not create another database
for a routine deployment.

## API Worker (`deploy/worker/`)

Requires Node.js 22.12+ and an authenticated Wrangler session.

```powershell
cd deploy\worker
npm ci
npm run dev
```

Local D1 uses the schema from `deploy/schema.sql`. Before applying schema
changes, validate them locally:

```powershell
npm run schema:local
```

For a reviewed production schema change, apply the migration to remote D1 and
deploy the API Worker:

```powershell
npm run schema:remote
npx wrangler deploy
```

The existing `INGEST_SECRET` is a Worker secret and must never be committed.
Routine API changes should be verified locally before deployment.

## Frontend Worker (`frontend/`)

The React/Vite frontend is deployed separately as static assets served by a
Worker. Put `VITE_KAKAO_JS_KEY` in `frontend/.env` (see `frontend/.env.example`).
The production API address comes from the tracked `frontend/.env.production`,
which Vite applies automatically to production builds. Then build and deploy:

```powershell
cd frontend
npm ci
npm run lint
npm run deploy
```

The deploy script builds the frontend and runs Wrangler from this directory.
