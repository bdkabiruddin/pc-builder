# Architecture

> This document describes the architecture **as implemented**. Sections that describe work not yet
> built are marked **(planned)**. Decision rationale lives in [DECISION_LOG.md](./DECISION_LOG.md).

## 1. Shape: a modular monolith

One deployable Next.js application, internally split into modules with enforced boundaries. A
second entry point (a background worker) will be added when the first background workload
(scheduled price ingestion) lands. It reuses the same modules.

Microservices are not justified. The domain is cohesive, the team is small, and every workload
fits one PostgreSQL database. Boundaries are kept clean enough that a module (for example pricing
ingestion) could be extracted later if measured load requires it.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Next.js App Router (src/app)                                             │
│   Pages (Server Components)  ·  Route Handlers /api/v1  ·  Server Actions │
│   thin: parse + validate input → call application service → render/JSON │
└───────────────┬──────────────────────────────────────────────────────────┘
                │ imports
┌───────────────▼──────────────────────────┐   ┌───────────────────────────┐
│ Application & infrastructure (src/server) │   │ UI components             │
│  catalog · builds · pricing · auth · ...  │   │ (src/components)          │
│  repositories (Drizzle) · config · logging│   │  ui/ primitives           │
│  errors · http helpers                    │   │  feature components       │
└───────────────┬──────────────────────────┘   └────────────┬──────────────┘
                │ imports                                    │ imports (pure helpers only)
┌───────────────▼────────────────────────────────────────────▼──────────────┐
│ Domain (src/domain): pure TypeScript, no I/O, no framework                │
│  hardware registry · compatibility engine · power model · build model ·   │
│  pricing math · (planned) recommendation · performance                     │
└──────────────────────────────────────────────────────────────────────────┘
                │
        PostgreSQL (production) / PGlite embedded PostgreSQL (dev & tests)
```

### Dependency rules (enforced by ESLint `no-restricted-imports`)

| Layer               | May import                                        | Must not import                                                  |
| ------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| `src/domain/**`     | other domain modules, `zod`                       | `next`, `react`, `@/server`, `@/app`, `@/components`, DB drivers |
| `src/server/**`     | domain, its own modules, infrastructure libraries | `@/app`, `@/components`                                          |
| `src/components/**` | domain (pure helpers and types), other components | `@/server` (prevents leaking server code into client bundles)    |
| `src/app/**`        | everything                                        | –                                                                |

Every module under `src/server` starts with `import "server-only"`, so a mistaken import from a
Client Component fails the build.

## 2. Directory layout

```
src/
  app/                       Next.js routes. Route groups keep URLs clean.
    api/v1/                  Versioned public JSON API (Route Handlers)
  components/
    ui/                      Design-system primitives (Button, Badge, Card, ...)
    builder/ catalog/ ...    Feature components (presentational + client state)
  domain/
    shared/                  Result types, branded ids, invariants
    hardware/                Category registry, attribute registry, spec sheets
    compatibility/           Engine, rule contracts, rule catalogue
    power/                   Power estimation model
    build/                   Build model: slots, completion, totals
    pricing/                 Money, currency, price selection & freshness
  server/
    config/                  Environment validation (zod), feature flags
    db/                      Drizzle schema, client factory, migrations, seed
    catalog/                 Product repository + catalog service
    builds/                  Build evaluation & persistence services
    http/                    Route-handler wrapper, problem+json errors
    logging/                 Structured logger (pino)
    errors/                  Application error hierarchy
  lib/                       Client-safe shared code: API contracts (types), share-link codec, cn()
drizzle/                     Generated SQL migrations (committed, reviewed)
data/seed/                   Curated seed dataset (see HARDWARE_DATA_MODEL.md §7)
tests/                       Integration tests and test utilities
e2e/                         Playwright end-to-end and accessibility tests
docs/                        Documentation
```

## 3. Runtime & rendering model

- **Next.js 16 App Router with Cache Components** (`cacheComponents: true`). Pages are Server
  Components. Data that depends on the request (session, search params) streams inside
  `<Suspense>` boundaries. Catalog reads that are shared across users can be cached with
  `"use cache"` + `cacheTag`, and admin writes invalidate them through `updateTag`/`revalidateTag`
  **(planned with admin editing)**.
- **Node.js runtime only.** The database driver and PGlite need Node APIs. No Edge runtime routes.
- **Client Components only where interaction requires it.** The builder workspace, the component
  picker and theme switching are clients. Catalog lists, product pages and shared build pages are
  server-rendered.
- **Business logic never lives in components.** Components call application services (server) or
  HTTP endpoints (client). Display-only formatting helpers come from the domain.

### Builder evaluation flow

```
Builder (client) ── POST /api/v1/builds/evaluate {items:[{category, productId, quantity}]}
   │                    │
   │                    ├─ validate body (zod)
   │                    ├─ catalog.loadComponentSnapshots(productIds)   (one query)
   │                    ├─ domain.evaluateBuild(snapshot, ruleSettings)  (pure)
   │                    │      ├─ compatibility engine → findings + verdict
   │                    │      ├─ power model → load estimate + PSU recommendation
   │                    │      └─ build model → completion, missing slots
   │                    └─ pricing.priceBuild(items, region)              (one query)
   ◄────────────────── BuildEvaluation JSON (verdict, findings, power, pricing, completion)
```

The client holds only the selected item list. Every verdict comes from the server, using the
current catalog data and rule settings, so there is a single source of truth and no copy of
compatibility logic in the browser. Requests are debounced, and stale responses are discarded by
request sequence.

## 4. Persistence

- **PostgreSQL** is the system of record. **Drizzle ORM** defines the schema in TypeScript. Drizzle
  Kit generates SQL migrations, which are committed and reviewed (D-003).
- `DATABASE_URL` selects the driver:
  - `postgres://…` → `node-postgres` pool (staging/production, and dev with a local server)
  - `pglite://<dir>` → embedded PGlite persisted on disk (zero-setup local development)
  - `pglite://memory` → in-memory PGlite (tests)
- Both drivers run the same migrations. PGlite is single-connection and **must not be used in
  production**. The environment validator rejects `pglite://` when `NODE_ENV=production`.
- Specifications are stored per attribute with provenance (`spec_values`). A denormalized
  `products.specs` JSONB projection makes reads and faceted filtering fast. The projection is
  rebuilt in the same transaction as any spec change. See [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md).

## 5. Cross-cutting concerns

| Concern          | Implementation                                                                                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration    | `src/server/config/env.ts`. Zod-validated once at startup, typed access. The app fails fast on invalid config.                                                                                                  |
| Logging          | `pino` JSON logs with request ids and secret redaction (`src/server/logging`).                                                                                                                                  |
| Errors           | `AppError` hierarchy (`NotFound`, `Validation`, `Conflict`, `Forbidden`, …). Route handlers map them to RFC 9457 problem+json. Unexpected errors are logged with a correlation id and returned as generic 500s. |
| Validation       | Zod at every trust boundary: HTTP bodies/queries, env, imports, seed data, specification values.                                                                                                                |
| Security headers | Set in `next.config.ts` (CSP, HSTS in production, frame-ancestors, referrer policy). See [AUTHENTICATION_AND_SECURITY.md](./AUTHENTICATION_AND_SECURITY.md).                                                    |
| Auth             | Better Auth (email + password, verification, reset, sessions) with role-based access control **(planned, Phase 2b)**.                                                                                           |
| Background jobs  | pg-boss on PostgreSQL **(planned, first needed for price ingestion)**.                                                                                                                                          |
| Caching          | Next.js Cache Components for shared reads. Redis deferred (D-006).                                                                                                                                              |

## 6. Module catalogue

| Module         | Layer(s)              | Responsibility                                                                                                                                                                                                                                                     | Status                                                           |
| -------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| hardware       | domain                | Category & attribute registry, typed spec sheets                                                                                                                                                                                                                   | Implemented                                                      |
| compatibility  | domain                | Rule engine, rule catalogue, verdicts                                                                                                                                                                                                                              | Implemented (core rule set)                                      |
| power          | domain                | Load estimation, PSU sizing                                                                                                                                                                                                                                        | Implemented                                                      |
| build          | domain                | Slots, completion, item invariants                                                                                                                                                                                                                                 | Implemented                                                      |
| pricing        | domain + server       | Money, price kinds, freshness, store offers, price by store, regions and shops                                                                                                                                                                                     | Implemented                                                      |
| collector      | server                | Scheduled jobs reading shop and manufacturer pages: robots.txt, polite fetcher, extraction, sitemap discovery, matching; price collection (D-022, [PRICE_COLLECTION.md](./PRICE_COLLECTION.md)) and catalog sync (D-023, [OFFICIAL_PAGES.md](./OFFICIAL_PAGES.md)) | Implemented                                                      |
| catalog        | server + app          | Product storage, search, filters, detail pages                                                                                                                                                                                                                     | Implemented (read side); admin editing planned                   |
| builds         | server + app          | Evaluation API, builder UI, saved builds and share pages                                                                                                                                                                                                           | Implemented                                                      |
| identity       | —                     | Accounts, sessions                                                                                                                                                                                                                                                 | Not planned: no accounts (D-018)                                 |
| recommendation | domain + server       | Profile-based build generation                                                                                                                                                                                                                                     | Planned (Phase 5)                                                |
| performance    | domain + server       | Benchmark storage, workload analysis                                                                                                                                                                                                                               | Planned (Phase 5)                                                |
| community      | domain + server + app | Open data downloads (CC BY-SA 4.0), correction suggestions and their review queue (D-024, [OPEN_DATA.md](./OPEN_DATA.md)); gallery, ratings, comments later                                                                                                        | Open data and corrections implemented; gallery planned (Phase 6) |
| admin          | app + server          | Catalog, rules, data, users management                                                                                                                                                                                                                             | Planned (Phase 3/6)                                              |
| assistant      | server                | Pluggable AI proposal generator                                                                                                                                                                                                                                    | Planned (Phase 7)                                                |

The roadmap tracks the authoritative status: [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md).

## 7. Scalability notes

- Catalog reads are dominated by list and filter queries. The `products.specs` JSONB has a GIN
  index, hot numeric attributes get expression indexes as usage data shows the need, and full-text
  search uses a generated `tsvector` column with a GIN index plus `pg_trgm` for fuzzy suggestions.
- Build evaluation is CPU-light: tens of rules over at most a few dozen components. The expensive
  part is loading component snapshots, which is a single indexed query.
- Price observations are append-only and will grow fastest. They are indexed by
  `(product_id, region_code, observed_at desc)`. Partitioning by month is the planned next step
  once volume warrants it.
