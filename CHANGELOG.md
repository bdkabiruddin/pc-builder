# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Milestone review: filters, comparison, compatibility-aware picker, larger catalog (2026-12-13)

**Added**

- Spec facet filters on every category page: value, range and yes/no filters derived from the
  attribute registry, plus derived counts (M.2 slots, x16 slots, GPU outputs). Each option shows a
  count and each facet an "unknown" count. Active-filter chips, spec sorting (e.g. VRAM high to low)
  and a data-quality filter. Works as a plain GET form without JavaScript (D-015).
- The same filters in the builder's picker, with every candidate checked against the rest of the
  build. Incompatible parts are hidden by default and can be shown, with the reason (D-017). Load more.
- Component comparison: Compare toggle and tray, `/compare` page (differences, objective "best",
  only-differences view, currency switch), "Compare with" suggestions on product pages.
- API: filter and facet parameters on `GET /api/v1/products`, `GET /api/v1/compare`,
  `POST /api/v1/builds/candidates`.
- Catalog expanded from 53 to 176 real products (all unverified; uncertain specs left unknown).
- Search matches letter/digit fragments ("x3d", "14600").

**Fixed**

- `next dev` blocked its own dev resources (HMR) when opened from another device via the LAN IP.
  This machine's LAN addresses are now allowed in development (`DEV_ALLOWED_ORIGINS` adds more).
- No Cross-Origin-Opener-Policy console warning on plain-HTTP origins: COOP is now sent with HSTS
  on HTTPS production builds only.

**Changed**

- Engine 1.1.0: `cooler.socket` v2 reports "requires attention" instead of "incompatible" when the
  cooler lists a socket with the same mounting (D-016).

**Measured** (local, 2026-12-13)

- Unit + integration: 254 tests in 26 files passing, including SQL/in-memory filter parity on the
  seed data.
- Coverage: `src/domain` 96.4 % lines / 86.5 % branches; `src/server` 88.4 % lines / 77.1 % branches.
- E2E + accessibility: 31 Playwright tests passing on the final build.

### Milestone review: foundation, catalog and anonymous builder (2026-12-13)

**Added**

- Phase 1 documentation: overview and challenges to the brief, PRD and feature inventory,
  architecture, decision log (D-001…D-014), risks, testing strategy, roadmap.
- Domain layer: 15-category registry; 186-attribute registry with Zod schemas; spec facts with
  provenance-aware confidence; completeness scoring; build slots and completion; power model
  (`2026.12-1`); money and price selection with freshness; share-link codec.
- Compatibility engine 1.0.0 with 35 rules, an M.2/PCIe lane-sharing planner, five outcomes,
  severity-aware verdicts, evidence and missing-data reporting, rule versioning, admin settings
  hook, and crash isolation.
- PostgreSQL schema (Drizzle) with provenance-tracked spec values, append-only price history, rule
  settings and audit log. Dual driver: PostgreSQL / embedded PGlite.
- Curated seed dataset: 53 real products, all values unverified, uncertain specs left unknown,
  launch MSRPs as reference prices.
- API v1: health, categories, manufacturers, products (search/filter/sort/price), product detail,
  build evaluation. Problem+json errors, request ids, rate limiting, security headers.
- UI: home, hardware explorer, category listings, product detail with provenance and data quality,
  methodology page, and the builder (picker dialog, live evaluation, findings with evidence, power
  breakdown, honest pricing, local drafts, share links, print). Light/dark themes, responsive.
- CI workflow (quality, PostgreSQL migrations + idempotent seed, Playwright E2E + axe).

**Fixed during the milestone**

- JSONB string values such as `"2280"` were re-parsed into numbers by Drizzle's `jsonb` type,
  breaking M.2 size matching and seed idempotency. Replaced with an exact-round-trip JSONB column
  type, with a regression test.
- Builder "Add to build" links caused an update loop (React #185). URL actions now run once per
  value, and no-op store updates no longer notify subscribers.
- Light-theme contrast failures found by axe (muted text, status badges). Tokens darkened.

**Measured at this milestone** (all run locally, 2026-12-13)

- Unit + integration: 203 tests in 20 files, all passing.
- Coverage: `src/domain` 96.3 % lines / 85.9 % branches; `src/server` 85.2 % lines / 74.4 % branches.
- E2E + accessibility (Playwright, Chromium): 22 tests, all passing.
- `next build`: succeeds. Catalog and product routes are partially prerendered.
