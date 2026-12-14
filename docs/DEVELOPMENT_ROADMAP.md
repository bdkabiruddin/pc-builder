# Development Roadmap

Phases follow the brief, re-ordered where dependencies required it. Status is updated at every
milestone review (see [../CHANGELOG.md](../CHANGELOG.md) for measured results).
✅ done & tested · 🟡 partial · ⬜ not started.

## Phase 1: Discovery & architecture ✅

- ✅ Repository audit ([PROJECT_OVERVIEW.md §2](./PROJECT_OVERVIEW.md#2-initial-repository-assessment-2026-12-13))
- ✅ Requirements and feature inventory ([PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md))
- ✅ Architecture, decisions, risks, testing strategy
- ✅ Domain, hardware data model, compatibility engine and database design

## Phase 2: Foundation 🟡

- ✅ Next.js 16 / React 19 / TypeScript strict / Tailwind 4
- ✅ ESLint with layer boundaries, Prettier, Vitest, Playwright + axe
- ✅ Env validation, structured logging, error hierarchy, problem+json API wrapper
- ✅ Drizzle schema, migrations, dual driver (PostgreSQL / PGlite)
- ✅ Security headers, in-process rate limiter
- ✅ Design tokens, light/dark theme, UI primitives
- 🟡 CI workflow written; jobs verified locally (PostgreSQL job needs its first GitHub run)
- ~~2b: Authentication~~: dropped, no user accounts by design (D-018)
- ✅ CI on the self-hosted runner (CT 106) + real-PostgreSQL suite (`npm run test:postgres`)

## Phase 3: Hardware catalog 🟡

- ✅ Category & attribute registry (15 categories, 186 attributes)
- ✅ Spec provenance model, append-only history, projection maintenance, completeness score
- ✅ Catalog import format with whole-file validation; curated seed (227 products, unverified)
- ✅ Official product names enforced on import (D-019); countries and shops (D-020)
- ✅ Hardware explorer, category listings (search, manufacturer, sort, currency, pagination), product
  detail with provenance and data quality
- ✅ Spec facet filters with counts, unknown counts, chips, spec sorting and data-quality filter (B-07)
- ✅ Component comparison (2–4 products, differences, objective "best") and compare tray
- ⬜ Admin catalog management, verification workflow, conflict resolution (B-05)
- ⬜ Import UI with dry-run diff and duplicate detection

## Phase 4: PC builder 🟡

- ✅ Slot model, conditional requirements, completion, quantities
- ✅ Compatibility engine 1.0.0: 35 rules, lane-sharing planner
- ✅ Power estimation & PSU recommendation
- ✅ Build pricing with honest totals and currency switching
- ✅ Builder UI: picker, live evaluation, findings with evidence, local drafts, share links, print
- ✅ Picker with catalog filters and per-candidate compatibility (hide incompatible)
- ✅ Saved builds without accounts: share links, private edit key/link, revisions, save as new,
  unlisted share pages (B-04, D-018)
- ⬜ Export (JSON/CSV/Markdown) (B-09) · build comparison (B-10)

## Phase 5: Intelligence ⬜

- Build profiles & requirement model → recommendation engine (search over the catalog, scored,
  validated by the compatibility engine, explained)
- Benchmark datasets (import, provenance, measured vs modeled)
- Workload-specific limiting-resource analysis
- Alternative configurations & replacement suggestions with data-backed deltas

## Phase 6: Community & administration 🟡

- ✅ Open data under CC BY-SA 4.0: JSON with per-value provenance and CSV per category (D-024)
- ✅ Correction suggestions without accounts, with a source link, reviewed before they change
  anything (CLI review queue, reports for photos, shop prices and duplicates) (D-024)
- ⬜ Public gallery, featured builds, ratings, comments
- Admin: users, retailers, rule settings, benchmarks, templates, audit log viewer, analytics

## Phase 7: Advanced ⬜

- Pricing providers (manual, CSV feed, partner APIs), BD retailers, price history charts, alerts,
  labelled FX conversion
- AI assistant behind a provider interface (off by default), proposals validated by the engine

## Phase 8: Production readiness ⬜

- Security review (OWASP ASVS L2), nonce/hash CSP, load test, manual screen-reader audit,
  migration rehearsal on PostgreSQL, deployment runbook verification

---

## Prioritized backlog

| ID   | Pri | Item                                                                                                                                                                                                                                                                   | Notes                                         |
| ---- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| B-01 | P0  | Verify seed data against manufacturer documentation (add per-value source URLs) before any public deployment. Most manufacturer sites block automated reading, so this needs a person or vendor data feeds. Start with `market-bd-partner-gpus.json` (low confidence). | D-010                                         |
| B-02 | P0  | CI on the self-hosted runner (CT 106): **done**. All jobs, including real PostgreSQL 17 and Playwright, pass on the runner.                                                                                                                                            | R6                                            |
| B-03 | —   | ~~Authentication & RBAC~~: dropped (no accounts, D-018). Admin access control to be designed separately.                                                                                                                                                               | D-018                                         |
| B-04 | P1  | Saved builds with revisions + share pages: **done** without accounts (D-018)                                                                                                                                                                                           |                                               |
| B-05 | P1  | Admin catalog editing, verification workflow, conflict view (suggestion review: B-24)                                                                                                                                                                                  | Needed to fix data at scale                   |
| B-06 | P1  | Admin rule settings UI with history                                                                                                                                                                                                                                    | Engine and table already support settings     |
| B-07 | P1  | Spec facet filters: **done**. Remaining: expression indexes for hot numeric facets once usage is measured                                                                                                                                                              | D-015                                         |
| B-08 | P1  | Complete motherboard data (slots, M.2 lane sharing, headers, EPS) for seed boards                                                                                                                                                                                      | Most "unverified" verdicts come from this gap |
| B-09 | P2  | Export (JSON/CSV/Markdown)                                                                                                                                                                                                                                             | Print view exists                             |
| B-10 | P2  | Build comparison view                                                                                                                                                                                                                                                  |                                               |
| B-11 | P1  | Shop prices: countries, shop directory, manual import and **automatic collection from shop pages with prices by store are done** (D-020, D-022). Remaining: price history chart, more shops configured, shop-provided feeds.                                           | See PRICE_COLLECTION.md                       |
| B-12 | P3  | Monitor bandwidth check (resolution × refresh × bit depth vs link, DSC)                                                                                                                                                                                                |                                               |
| B-13 | P3  | Standoff/VRM clearance, radiator thickness, vertical GPU mount, RGB ecosystem checks                                                                                                                                                                                   | Needs data first                              |
| B-14 | P2  | Redis-backed rate limiter before running more than one instance                                                                                                                                                                                                        | D-006                                         |
| B-15 | P3  | Nonce/hash-based CSP                                                                                                                                                                                                                                                   | Phase 8                                       |
| B-16 | P1  | Price-range filter, price sort and "in stock" filter in the catalog (store a current price summary per product and country after each collection run)                                                                                                                  | Ranges are shown already                      |
| B-17 | P2  | Build comparison (two saved builds side by side)                                                                                                                                                                                                                       | B-04 done                                     |
| B-18 | P2  | Shop filter on catalog and picker ("sold by …") once shop prices exist                                                                                                                                                                                                 | D-020                                         |
| B-19 | P1  | Admin screen to review shop page links (candidates, broken) with the shop page side by side; until then `npm run listings`                                                                                                                                             | D-022                                         |
| B-20 | P1  | Review shops' terms of service; ask the large shops for a data feed; switch off any shop that objects                                                                                                                                                                  | R3, D-022                                     |
| B-21 | P2  | Alerts when a shop's extraction breaks (many links failing at once) and a per-shop health view                                                                                                                                                                         | D-022                                         |
| B-22 | P1  | Official pages for manufacturers still off: Intel, Kingston, Samsung, WD, Seagate, NVIDIA, Fractal (config) and AMD, MSI, Gigabyte (blocked: ask for feeds or add links by hand)                                                                                       | D-023                                         |
| B-23 | P1  | Specifications for products added from official pages (they start unknown): per-manufacturer spec-table readers or a reviewed data entry flow                                                                                                                          | D-023, D-010                                  |
| B-24 | P1  | Admin screen to review suggestions (source page side by side, accept/reject, bulk reject), until then `npm run contributions`; notify the maintainer when the queue grows                                                                                              | D-024, R15                                    |
| B-25 | P2  | Export accepted on-site corrections to `data/` (with their links) so fresh installs and the repository get them                                                                                                                                                        | D-024                                         |
| B-26 | P2  | Public history per product (accepted and rejected suggestions, superseded values) and a contributors' credit page                                                                                                                                                      | D-024                                         |
