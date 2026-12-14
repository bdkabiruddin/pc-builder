# Deployment Guide

## Requirements

- Node.js ≥ 22.12 (see `.nvmrc`)
- PostgreSQL 15+ (17 is used in CI). PGlite is for development and tests only.
- A reverse proxy or platform that terminates TLS (HSTS is sent in production)

## Build and run (self-hosted)

```bash
npm ci
export DATABASE_URL=postgres://user:pass@host:5432/pcbuilder
npm run db:migrate          # applies drizzle/*.sql, syncs registry & reference data
npm run db:seed             # optional: curated seed dataset (UNVERIFIED data, see D-010)
npm run build
npm start                   # next start, port 3000 (PORT to override)
```

Behind a proxy, set `TRUST_PROXY=true` so rate limits apply per client.

### Health checks

`GET /api/v1/health` returns 200 when the database answers `select 1`, and 503 otherwise. Use it for
readiness probes.

### Migrations in production

1. Take a backup.
2. Run `npm run db:migrate` **before** starting the new application version (migrations are
   additive by policy; destructive changes are split across releases).
3. The command is idempotent. Re-running applies nothing new.

### Scheduled price collection (cron)

Shop prices and stock are collected by a scheduled job (D-022, details in
[PRICE_COLLECTION.md](./PRICE_COLLECTION.md)). Set `PUBLIC_BASE_URL`, then schedule one of:

```cron
# Preferred: a separate process on the app host
0 */6 * * *  cd /srv/pc-builder && DATABASE_URL=… PUBLIC_BASE_URL=https://… npm run prices:collect >> /var/log/pc-builder-prices.log 2>&1
```

```cron
# Containers: call the protected endpoint (JOBS_TOKEN set in the app's environment)
0 */6 * * *  curl -fsS -X POST -H "Authorization: Bearer $JOBS_TOKEN" https://<host>/api/internal/jobs/collect-prices
```

Weekly, the catalog sync adds official links, photos and new components (D-023,
[OFFICIAL_PAGES.md](./OFFICIAL_PAGES.md)):

```cron
30 3 * * 0  cd /srv/pc-builder && DATABASE_URL=… npm run catalog:sync >> /var/log/pc-builder-catalog.log 2>&1
```

Runs never overlap (a database lease). The run history is in `collection_runs` and at
`GET /api/internal/jobs/collect-prices`. Do not run the collector from the CI runner: it needs the
production database and should leave from the app's own address.

### Scaling notes

- The app is stateless except for the in-process rate limiter. With more than one instance,
  implement the Redis-backed `RateLimiter` first (D-006) or rate-limit at the proxy.
- Database connections: `DATABASE_POOL_MAX` per instance. Size it against PostgreSQL
  `max_connections`.

## Local development

```bash
npm install
npm run db:setup     # creates .data/pglite (embedded PostgreSQL) and seeds it
npm run dev          # http://localhost:3000
```

With Docker you can use a real PostgreSQL server instead:

```bash
docker compose up -d
echo 'DATABASE_URL=postgres://pcbuilder:pcbuilder@localhost:5432/pcbuilder' > .env.local
npm run db:setup && npm run dev
```

Reset the embedded database with `rm -rf .data/pglite && npm run db:setup`.

## Running a production build locally (no PostgreSQL)

```bash
npm run build
DATABASE_URL=pglite://./.data/pglite ALLOW_EMBEDDED_DATABASE=true npm start
```

## Previewing on a local network (plain HTTP)

Production builds send HSTS and `upgrade-insecure-requests`, so browsers on other devices would try
to load assets over HTTPS from a plain-HTTP preview. For a LAN preview only:

```bash
HTTPS_ONLY=false npm run build
DATABASE_URL=pglite://./.data/pglite ALLOW_EMBEDDED_DATABASE=true npx next start -H 0.0.0.0 -p 3000
# open http://<this machine's LAN IP>:3000 from another device
```

## CI

CI runs on **our own server**, not on GitHub-hosted machines: a self-hosted GitHub Actions runner in
Proxmox CT 106 (`gh-runner`, 192.168.0.154, runner `gh-runner-pc-builder` in
`/home/runner/r5`, labels `self-hosted, linux, emneslab`), registered to this repository only.
Infrastructure details live in the `emneslab` repository (`docs/hosting.md`).

`.github/workflows/ci.yml` runs on pushes to `main`, on pull requests and on manual dispatch:

1. **quality:** typecheck, lint, format check, unit + integration tests with coverage, production build
2. **postgres:** `npm run test:postgres` starts a throwaway PostgreSQL 17 server inside the job
   (the `embedded-postgres` package: no Docker, no system install), migrates from scratch, seeds
   twice (the second run must change nothing) and runs the whole integration suite against it
3. **e2e:** Playwright (Chromium) functional and axe accessibility tests against a production build.
   The first run installs Chromium's system libraries through the runner's passwordless sudo.

Run the PostgreSQL job locally with `npm run test:postgres`. It needs no PostgreSQL installation.

Runner maintenance: `systemctl status actions.runner.bdkabiruddin-pc-builder.gh-runner-pc-builder`
on CT 106. Re-register with a token from
`gh api -X POST repos/bdkabiruddin/pc-builder/actions/runners/registration-token -q .token`.
