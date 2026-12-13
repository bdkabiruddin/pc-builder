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

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests:

1. **quality:** typecheck, lint, format check, unit + integration tests with coverage, production build
2. **postgres:** migrations from scratch on a PostgreSQL 17 service container, then the seed twice
   (the second run must change nothing)
3. **e2e:** Playwright (Chromium) functional and axe accessibility tests against a production build

> The workflow has been written and its steps run locally, but it has not run on GitHub yet.
