# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Open data and community corrections (2026-12-14)

**Added**

- **Open data** (D-024, [docs/OPEN_DATA.md](docs/OPEN_DATA.md)): the catalog under CC BY-SA 4.0
  (`data/LICENSE`; code stays MIT). `GET /api/v1/open-data` gives everything with each value's
  source, link, verification and confidence; `/api/v1/open-data/<category>.csv` gives one
  category for spreadsheets. Photos, shop prices and drafts are excluded. New `/open-data` page,
  linked from the footer; `data/README.md` explains the files and rules.
- **Suggest a correction** on every product page, no account: any specification of the category
  (missing ones first, inputs by type and unit), official name, part number, official page,
  release date, or a report (photo, shop price, shop page, duplicate). A source link is required
  for values. Missing values in "Data quality" open the form with that value chosen; product pages
  show how many suggestions are waiting. `POST /api/v1/products/{slug}/contributions`.
- Nothing changes until a person reviews: `npm run contributions -- list | show | accept | reject`.
  Accepted values come from the "community" source with the contributor's link, are verified only
  when the link is on the manufacturer's site, and supersede (never delete) the old value. Every
  decision is audited.
- Abuse limits: hidden-field bot trap, duplicate detection, 5 per minute and 50 per day per client,
  503 when 2000 are pending (`RATE_LIMIT_CONTRIBUTE_PER_MINUTE`, `RATE_LIMIT_CONTRIBUTE_PER_DAY`,
  `CONTRIBUTIONS_MAX_PENDING`). No personal data is stored.
- GitHub "Data correction" issue form; `specSources` in data files for per-value links.
- Migration `0005_community_contributions`: `contributions`, `products.corrections`.

**Changed**

- Re-imports keep reviewed corrections: a source repeating its earlier value no longer replaces a
  newer value from another source, corrected product details are kept while imports still state
  the old value, and a corrected part number still matches the old one in data files. The catalog
  job's link re-check skips products whose part number or official page a person corrected.
- Adding or changing a value's source link counts as a change (the old row stays in history).
- Methodology explains suggestions and review; risks R15 (wrong accepted values, unwatched queue)
  and R16 (data license) added.

**Measured** (local, 2026-12-14)

- `npm run check`: 44 files, 373 unit and integration tests, lint, types, format and build pass.
- `npm run test:postgres` (PostgreSQL 17): 9 files, 92 tests pass.
- Playwright: 56 passed, 5 skipped (phone-only tests on desktop), including axe on `/open-data`
  and the suggestion form in light and dark.
- Dev database: the seed re-import changed nothing; the open dataset has 234 products and 2,693
  values with sources (576 KB).

### Official pages, photos and automatic new components (2026-12-13)

**Added**

- Weekly catalog sync from manufacturers' own sites (D-023, [docs/OFFICIAL_PAGES.md](docs/OFFICIAL_PAGES.md)):
  `npm run catalog:sync` for cron, or `POST /api/internal/jobs/sync-catalog`. It follows the same
  rules as the price bot, under its own name (`PCBuilderCatalogBot`).
- Every product can show its **official product page** and **photo**, taken from the
  manufacturer's page. Photos are shown from there with a credit, never copied. Product pages,
  catalog cards, picker rows and compare columns show photos.
- **New components are added automatically** under their official names (trademark signs, brand,
  site and category words removed; checked against the naming rules), with part number, link and
  photo, as drafts. A draft goes live when a shop in Bangladesh is confirmed to sell it.
  Specifications are never guessed.
- Nine manufacturers enabled (ASUS with its Bangladesh pages, Corsair, be quiet!, NZXT, Cooler
  Master, Thermaltake, Seasonic; Lian Li and Thermalright for links only). The others are off,
  each with the reason (blocked, no sitemap, or not configured yet).
- Exact part-number matching (a longer number is another variant; page text never counts) with
  self-checks: links made by part number, to shop or official pages, are re-checked each run and
  sent back to review if they fail.
- Job leases are short (20 minutes) and renewed while a run is alive: a run that dies frees its
  job within 20 minutes, and the next run marks it as failed instead of leaving it "running".
- `npm run catalog:review` for drafts and pages waiting for review. Migration
  `0004_official_pages`.

**Changed**

- Content Security Policy allows https images (manufacturer photos).
- Re-importing catalog data no longer clears official links found by the catalog job.

### Automatic shop prices and price by store (2026-12-13)

**Added**

- Scheduled price collection from shop product pages (D-022, [docs/PRICE_COLLECTION.md](docs/PRICE_COLLECTION.md)):
  `npm run prices:collect` for cron, or `POST /api/internal/jobs/collect-prices` with
  `JOBS_TOKEN`. It obeys robots.txt, finds pages through sitemaps (never site search), sends one
  request per shop at a time (6 s apart, or the shop's crawl-delay), identifies itself honestly and
  pauses a shop that rate-limits or blocks it, with no workarounds.
- Strict matching of shop pages to catalog products. Bundles, ready-made PCs, other variants and
  other part types are rejected, and uncertain matches go to a review queue
  (`npm run listings`). The box part number on a page confirms a match.
- Price history with safety checks: unchanged values only update "last seen". Large jumps or
  prices far from other shops wait for a second sighting. "To be announced" means no price. Pages
  that change product or disappear stop feeding prices.
- Product pages list each shop's price and stock (in stock and cheapest first) with check time and
  a link. Catalog, picker and compare show a price range with shop and in-stock counts.
- Builder and shared builds: **Price by store**, with each shop's total and coverage, the
  cheapest mixed total, and an "In stock only" switch. The summary and phone status bar show the
  lowest total.
- Shops page: each shop's tracking status. Methodology: "How prices are collected".
- Eight Bangladeshi shops enabled (Star Tech, Ryans, Skyland, PC House, Potaka IT, UCC, UCP,
  Ultra Technology). TechLand BD is off because it blocks bots.
- Migration `0003_price_collection`: `retailer_listings`, `collection_runs`, `job_leases`, the
  `scraped` price kind, and shop collection settings.

**Changed**

- Taka is written the Bangladeshi way: `৳1,23,400`.
- D-020's "never scraped" is superseded by D-022 (product owner decision). Risk R3 updated.

### Mobile-optimized layout (2026-12-13)

**Added**

- Bottom tab bar on phones (Builder, Components, Shops, Methodology). The header shows the logo,
  the country as a code (e.g. "BD") and the theme toggle (D-021).
- Builder: a status bar pinned to the bottom on phones and tablets (verdict, completion, load,
  price), linking to the full summary.
- Catalog filters open as a full-screen sheet on phones and tablets, with "Show N results".
- Phone end-to-end tests (`e2e/mobile.spec.ts`), including accessibility checks.

**Changed**

- Part picker is full-screen on phones. Slot rows no longer overlap. "Optional" reasons are on
  their own line, and phones show a short "Add" label.
- Compare on phones: labels above values, so two or three products fit side by side.
- Touch screens get larger buttons, filter rows, toggles and links (40–48 px). Form fields use
  16 px text on phones, so focusing them no longer zooms the page. No text under 11 px.
- Next.js dev badge hidden (`devIndicators: false`).

### Countries, shops and Bangladesh-market products (2026-12-13)

**Added**

- Country selector in the header: Bangladesh (default), United States, India, United Kingdom,
  Germany. The choice is remembered in a cookie and decides the shops and the currency on catalog,
  product, compare, shared-build and builder pages (D-020).
- Shops page (`/shops`): 21 places that sell PC components in Bangladesh (shops, authorized
  distributors, a marketplace), each confirmed from its own website with the date and source.
  It also lists well-known shops in the other four countries, labelled "not yet checked by us".
- Product pages show "Prices in <country>": each shop's latest recorded price, or a plain "no shop
  prices recorded" with a link to that country's shops. The US launch price stays as a labelled
  reference.
- Shop prices can be recorded in import files (`prices`: shop, product, amount, link, date). They
  are never scraped.
- API: `GET /api/v1/regions`, `GET /api/v1/retailers?region=`. `region` on compare. A region
  without a currency now prices in that country's currency. Unsupported regions are rejected.
- 51 products common in Bangladeshi shops (227 in total): Ryzen 5 5500/5600G/7500F/8400F/8500G,
  Ryzen 7 5700G, Core i3-12100(F), i5-12400, i5-13400F, i5-12600K, i5-13600K, i7-12700K,
  i7-13700K, i9-13900K, A520/A620/B450/B550/B650/H610/B760 boards, value SSDs, single memory
  modules, Bronze/Gold PSUs, two budget cases and five partner graphics cards. Values from ASUS's
  official pages are recorded with those pages as the source. The partner cards are marked low
  confidence, because the other manufacturers' pages could not be read automatically.

**Changed**

- Product names must be the manufacturer's official names, never shop listing titles (D-019).
  Imports reject prices, shop phrases, emoji and a repeated brand. Nine names were corrected (e.g.
  "Radeon RX 7800 XT (reference)" → "Radeon RX 7800 XT", Crucial kits → "32GB Kit (2x16GB)
  DDR5-5600 UDIMM"). Their pages moved to the new slug, and saved builds are unaffected.
- An import file may declare its own data source (`source`); otherwise `_source.json` applies.
- `DEFAULT_REGION` must be a supported country.
- Migration `0002_retailer_details`: shop kind, description, locations, source and check date.

### Milestone review: saved builds without accounts, CI on our own server (2026-12-13)

**Added**

- Save & share without an account (D-018): saving creates an unlisted link `/b/<slug>`. A secret
  edit key (stored hashed on the server) stays in the creator's browser, and an optional private
  edit link (key in the URL fragment) lets other devices edit. Every save is an immutable
  revision, with history shown on the shared page. Builds can also be saved as new.
- Shared build page: read-only parts list with prices, verdict, completion, power, findings
  re-checked with current data on every view, revision history, currency switch, copy link,
  native share, "open a copy in the builder", print. Not indexed by search engines.
- Builder: build name, Save & share / Save changes / Save as new, share panel, list of builds
  saved in this browser. "Clear" became "New build" (detaches the saved link).
- API: `POST /api/v1/builds`, `GET` and `PUT /api/v1/builds/{slug}`. Migration `0001_saved_builds`.
- CI runs on the self-hosted runner in Proxmox CT 106 (registered for this repository).
  `npm run test:postgres` runs the integration suite on a throwaway real PostgreSQL 17 server.
- The embedded development database applies pending migrations automatically when opened.

**Removed**

- The planned user accounts (Better Auth, D-012): superseded by D-018.
- The "Share link" button for unsaved drafts (old `?b=` links still open).

**Measured** (local, 2026-12-13)

- Unit + integration: 259 tests in 27 files passing. Integration suite on real PostgreSQL 17.12:
  passing, and the double seed is idempotent.
- E2E + accessibility: 33 Playwright tests passing on the final build.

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
