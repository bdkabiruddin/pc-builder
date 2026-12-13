# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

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
