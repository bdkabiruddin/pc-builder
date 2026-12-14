# Decision Log

Lightweight architecture decision records. Each entry: context → decision → consequences.
Status is one of _Accepted_, _Superseded by D-xxx_, or _Proposed_. Add new entries at the bottom and
never rewrite accepted ones. Supersede them instead.

---

## D-001 Modular monolith on Next.js App Router

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The brief prefers Next.js and warns against needless microservices. The domain
(catalog, builds, compatibility, pricing) is tightly related and shares one dataset.

**Decision.** Ship a single Next.js 16 application with internal modules (`domain`, `server`,
`components`, `app`) and import boundaries enforced by ESLint. Background work will run in a separate
worker process built from the same codebase.

**Consequences.** One deployable, one database, simple local development. Module boundaries must be
guarded in code review and lint. If a module ever needs independent scaling, its service interfaces
are already the seam.

## D-002 Pure-TypeScript domain layer

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The compatibility engine, power model and pricing math are the core value and must be
exhaustively testable and reusable (API, worker, AI-proposal validation).

**Decision.** `src/domain` contains only pure functions and types. No I/O, no framework imports.
Zod is allowed for value schemas.

**Consequences.** Fast, deterministic unit tests. The same engine validates user builds, imports and
AI proposals. Repositories must translate DB rows into domain snapshots.

## D-003 Drizzle ORM instead of Prisma

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The brief prefers Prisma "or another well-justified solution". The schema needs CHECK
constraints, partial unique indexes (for example "one selected value per product attribute"),
generated `tsvector` columns, GIN indexes on JSONB, and raw full-text queries.

**Decision.** Use Drizzle ORM (0.45.x stable) with drizzle-kit for SQL migrations.

**Rationale.** Drizzle expresses CHECK constraints, partial and expression indexes, and generated
columns in the schema itself. Prisma needs hand-edited migrations or unsupported types for several
of these. Drizzle has no code-generation step or query-engine binary, its SQL-first query builder
suits analytical catalog queries, and it supports both node-postgres and PGlite with identical
schema code (see D-004).

**Consequences.** Migrations are plain SQL files that can be reviewed in PRs. Developers need some
SQL fluency. We pin the stable 0.45 line and will evaluate the 1.0 release when it leaves RC.

## D-004 PGlite for zero-setup development and tests; PostgreSQL in production

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The development machine has no Docker and no PostgreSQL server. Integration tests need
a real PostgreSQL dialect (JSONB, tsvector, partial indexes). SQLite would diverge.

**Decision.** `DATABASE_URL` selects the driver: `postgres://` → node-postgres pool,
`pglite://path` or `pglite://memory` → PGlite (PostgreSQL compiled to WASM). The same migrations run
on both. Production refuses `pglite://`.

**Consequences.** `npm install && npm run db:setup && npm run dev` works without any services.
Integration tests run against real PostgreSQL semantics in-process. PGlite is single-connection and
its extension set is limited (`pg_trgm` is available), so production-only features must still be
verified against a real server in CI (planned GitHub Actions service container).

## D-005 Specifications stored per attribute with provenance, plus a JSONB projection

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The brief requires per-value source tracking, confidence, verification state, history and
support for conflicting values. New categories must not need schema changes. Catalog filtering must
stay fast.

**Alternatives.** (a) One table per category: strongly typed but needs migrations for new categories
and has no per-value provenance. (b) JSONB only: flexible but no per-value provenance or history.
(c) Pure EAV: provenance-friendly but slow and awkward to read.

**Decision.** Hybrid. `spec_values` holds each attribute value as a row with source, confidence,
verification status and lifecycle (`selected`, `candidate`, `superseded`, `rejected`). A partial
unique index enforces at most one selected value per `(product, attribute)`. `products.specs`
(JSONB) is a projection of the selected values plus their confidence and verification, rebuilt
transactionally and used for reads and filters. The attribute registry is defined in code with zod
schemas and mirrored to `attribute_definitions` for referential integrity.

**Consequences.** Writes go through one service that maintains the projection. Adding a category
means adding registry entries and seed rows, with no migration.

## D-006 Defer Redis; PostgreSQL covers cache, queue and rate limiting initially

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The brief suggests Redis. Current needs are page and data caching (handled by Next.js
Cache Components), a small number of background jobs and basic rate limiting.

**Decision.** No Redis at first. Rate limiting and caching sit behind small interfaces with
in-process implementations. Background jobs will use pg-boss.

**Revisit when** the app runs on more than one instance (shared rate-limit state needed), or cache
hit rates or p95 latency show the need. Adding a Redis adapter does not change callers.

## D-007 Server-authoritative build evaluation

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The builder needs instant compatibility feedback. The domain engine could run in the
browser, but then the browser would need the rule settings and full specifications.

**Decision.** The client sends item ids to `POST /api/v1/builds/evaluate`, and the server returns
the full evaluation. The client debounces requests and drops out-of-order responses.

**Consequences.** One source of truth, always using current data and admin rule settings. About one
small request per change, which is acceptable. The pure engine could still be run in the browser
later for offline mode without duplicating logic.

## D-008 Unknown is a first-class compatibility outcome

**Date:** 2026-12-13 · **Status:** Accepted

**Decision.** Rules declare the specifications they need. If any is missing, the rule returns
`UNKNOWN` (never `COMPATIBLE`) and lists the missing attributes. The overall verdict can be
"Compatible" only if every applicable rule ran on known data. Findings carry a confidence derived from
the weakest specification they used, so unverified data lowers the stated confidence.

## D-009 Money as integer minor units with explicit price kinds

**Date:** 2026-12-13 · **Status:** Accepted

**Decision.** Amounts are stored as `bigint` minor units with an ISO-4217 currency code. Every price
records its kind (`live`, `feed`, `manual`, `msrp`, `estimated`), observation time and source. Build
totals never treat a missing price as zero. They report how many items are priced. Currency
conversion is shown as a converted estimate with the rate date.

## D-010 Seed data policy

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** The product needs a usable catalog in development, and the brief forbids fabricated
specifications and passing mock data off as real.

**Decision.** The seed dataset contains **real products** with only the specifications the curator is
confident about. Every value is recorded as `unverified` from the source "curated seed dataset". Specs
the curator is unsure of are **left missing**, so the engine reports them as unknown. Prices in the
seed are limited to widely published launch MSRPs, marked `msrp` and `unverified`. No retailer prices
are seeded. Before production use, an admin verification pass against manufacturer documentation is
required (tracked in the roadmap).

**Consequences.** Development builds show realistic "unknown / unverified" states, which is the
behavior we want to exercise. The UI never shows seed data as verified.

## D-011 npm as the package manager

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** Only npm is available on the development machine. A single-package repository does not
need workspaces.

**Decision.** Use npm with a committed `package-lock.json`. Revisit pnpm if the repository becomes a
workspace.

## D-012 Better Auth for identity

**Date:** 2026-12-13 · **Status:** Proposed (Phase 2b)

**Context.** We need email/password with verification and reset, session management, account
deletion and roles. Auth.js discourages credentials auth and lacks built-in verification and reset
flows. Lucia is deprecated.

**Decision (proposed).** Better Auth with its Drizzle adapter, database sessions and the admin/role
plugin. Email delivery goes through a provider interface: a console/log transport in development and
SMTP in production. No paid service is required.

## D-013 Playwright + axe for end-to-end and accessibility testing

**Date:** 2026-12-13 · **Status:** Accepted

**Decision.** Playwright (Chromium) drives a production build backed by a dedicated embedded
database. `@axe-core/playwright` scans key pages in both themes and fails on serious or critical
WCAG 2.1 A/AA violations.

**Consequences.** The first run caught real light-theme contrast failures and an update loop in the
builder that unit tests could not find. CI installs browsers with `--with-deps`.

## D-014 Exact-round-trip JSONB column type

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** Drizzle's built-in `jsonb` column JSON-parses string values that node-postgres and PGlite
have already decoded, so the stored string `"2280"` was read back as the number `2280`. That
corrupted typed spec values and broke seed idempotency.

**Decision.** All JSONB columns use `jsonbExact<T>()` (a `customType`), which serializes on write and
passes decoded values through on read. A regression test covers string values that look like
numbers.

## D-015 Faceted filtering in SQL with an in-memory reference implementation

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** Users need detailed, specific filters on every specification, in the catalog and in the
builder's picker, and they must stay fast as the catalog grows.

**Decision.** Filter semantics are defined once in the pure domain (`filters.ts`: parse/serialize URL
parameters, matching, facet aggregation). The server translates them to SQL over the `products.specs`
projection (`filtering.ts`), with one aggregate query per facet, each applying every other active
filter. An integration test asserts that SQL and in-memory results are identical across the seed
data. Unknown values never match an active filter and are reported as `unknownCount`.

**Consequences.** One URL format serves the catalog form, the picker and the API. Facet queries scale
with the number of facets (≈ 20–30 per category). If profiling shows the need, add expression
indexes for hot numeric facets or precompute facet tables. A search engine is not needed at the
current scale.

## D-016 Cooler mounting families as platform reference data

**Date:** 2026-12-13 · **Status:** Accepted

**Context.** Cooler socket lists lag behind new sockets. LGA1851 keeps LGA1700 cooler mounting, and
AM5 keeps AM4 mounting, per Intel and AMD. A strict list check reported false incompatibilities.

**Decision.** `cooler.socket` v2 consults `COOLER_MOUNT_FAMILIES`. A socket that shares mounting with
a listed socket yields **requires attention** ("confirm with the manufacturer"), never compatible.
Engine version 1.1.0.

## D-017 Compatibility-aware picker with a bounded check

**Date:** 2026-12-13 · **Status:** Accepted

**Decision.** `POST /api/v1/builds/candidates` runs the full engine for every candidate matching the
filters (up to 400 per request) against the rest of the build. Incompatible candidates can be
hidden. Unknown ones never are. Findings about the candidate alone (e.g. a CPU without graphics
before a GPU is chosen) do not mark it incompatible.

**Consequences.** Each engine run takes well under a millisecond, so a request checks hundreds of
candidates quickly. When more match, the response says so (`truncated`) and the UI asks the user to
narrow the search.

## D-018 No user accounts: builds are saved and shared through links

**Date:** 2026-12-13 · **Status:** Accepted (product owner decision)

**Context.** The product owner does not want user accounts but wants builds to be saved and shared
by URL.

**Decision.** Builds are saved without identity. Saving creates a random 10-character public slug
(`/b/<slug>`, ≈ 58 bits) and a 256-bit edit token. The server stores only the SHA-256 hash of the
token and compares it in constant time. The token stays in the creator's browser (localStorage).
It can also travel in a _private edit link_ whose key sits in the URL fragment (`#key=`), which
browsers never send to servers. Every save is an immutable revision (at most 200 per build).
Shared pages are unlisted (`noindex`), read-only, and re-evaluated with current data on every view.
Saved items reference products with `ON DELETE RESTRICT`.

**Consequences.** No passwords, email delivery or personal data to protect, so the account
security surface is gone. Losing the edit key means the build can no longer be changed (it can
still be copied and saved as a new build). Anyone holding a private edit link can edit, so the UI
warns about it. Moderation and public galleries, if ever wanted, need a separate design (for
example an explicit "publish" step).

## D-019 Product names come from the manufacturer, never from shop listings

**Date:** 2026-12-13 · **Status:** Accepted (product owner decision)

**Context.** Shops in Bangladesh and elsewhere list the same product under many different titles
("… Best Price in BD", "… 3 Years Warranty", "Original Box", a price, the brand repeated). Names
taken from listings would produce duplicates and misleading titles.

**Decision.** A product's `name` is the manufacturer's official product name, as on its product
page or box label, without the manufacturer (stored separately) and without shop additions. The
box-label part number goes in `modelNumber`. `validateProductName` (pure domain function) rejects
prices and currencies, shop phrases (best/price/offer/original/warranty/in BD…), emoji, listing
separators and a repeated manufacturer. Every product upsert enforces it, so imports fail instead
of storing a listing title. Shop offers reference our product by slug, so a shop's title is never
stored. Corrections use `formerNames` in the import file: the existing product keeps its id
(saved builds are unaffected) and gets the canonical URL slug for its corrected name.

**Consequences.** Nine earlier names with our own disambiguators ("(reference)", "(5 fans)",
"(2023)", generic memory titles) were corrected to the manufacturer's names. The rule is a
heuristic: it blocks typical listing noise, while reviewers still check names against the
manufacturer source.

## D-020 The visitor chooses a country; shops and prices follow it

**Date:** 2026-12-13 · **Status:** Accepted (product owner decision)

**Context.** Shops and prices are national (Bangladesh first). The product owner wants users to
pick a country and see that country's shops and prices. There are no accounts (D-018).

**Decision.** Supported countries are a domain list (`src/domain/pricing/regions.ts`: BD, US, IN,
GB, DE), each with a default currency. The choice is stored in a first-party cookie (`pcb_region`,
one year, `SameSite=Lax`, no tracking) set by the header selector. Server pages read it (falling
back to `DEFAULT_REGION`) to choose the shops and the currency. The builder sends it with each API
request. The JSON API stays stateless: `region` is a request parameter, and when given without a
currency the country's currency is used. Shops (`retailers`) record their country, kind (shop,
distributor, marketplace), locations, website, and where and when they were confirmed. Prices are
never scraped from shop websites. They come from manual entry with a date and link (`kind
manual`) or from a shop's own feed (`kind feed`). Product pages list each shop's latest price in
the chosen country, or say plainly that none is recorded.

**Consequences.** Pages that show prices render per request. A currency picked by hand in the
builder applies until the country changes. The Bangladesh shop list (21 entries) was confirmed
from each shop's own website on 2026-12-13. The other countries' shops are well-known chains not
yet checked by us and are labelled so.

## D-021 Mobile navigation and touch sizing

**Date:** 2026-12-13 · **Status:** Accepted (product owner asked for a mobile-optimized app)

**Context.** On a 390 px phone the header could show only one nav link next to the country
selector. The builder's status sat below 15 part slots. Filters opened above a long results list.
The compare label column left room for one product. Every form field used 14 px text, which
makes iOS zoom in on focus. Many tap targets were 16–28 px.

**Decision.** Phones get a fixed bottom tab bar for the four main sections and a compact header
(logo, country code, theme). The builder pins a one-line status bar above the tab bar. The part
picker and the catalog filters become full-screen. Compare stacks labels above values. Touch
sizing uses Tailwind's `pointer-coarse:` variants, so touch screens of any width get 40–48 px
controls while mouse users keep the dense desktop layout. Form fields are 16 px below `sm`. The
Next.js dev badge is turned off (`devIndicators: false`) because it covered the tab bar when the
dev server is used from a phone; errors still show.

**Consequences.** Fixed bars use about 56 px (tab bar) plus 56 px (builder status) of a phone's
height. Pages pad their bottom accordingly. Two elements are named "Main" navigation, but only one
is ever displayed.

## D-022 Collect shop prices and stock automatically from public product pages

**Date:** 2026-12-13 · **Status:** Accepted (product owner decision). Supersedes the "never
scraped" part of D-020.

**Context.** The product owner wants prices and stock gathered automatically and regularly from
the shops, shown as a price range per product and as a build price per shop. Bangladeshi shops
offer no price APIs or feeds. The original brief says not to _assume_ that scraping retailer
websites is permitted (risk R3). A survey of 12 shops on 2026-12-13 found that their robots.txt
allows product pages but disallows site search, that they publish sitemaps, and that most pages
carry structured product data (JSON-LD or microdata). One shop (TechLand BD) answers bots with a
challenge page.

**Decision.**

- A scheduled collector (cron → CLI, or an authenticated endpoint) reads the public product pages
  of shops that are explicitly enabled in the catalog data, under strict rules: robots.txt first
  and on every request, sitemaps instead of search, one request per shop at a time with at least
  6 s between requests (or the site's crawl-delay), an honest User-Agent linking to an explanation
  page, and no circumvention of blocks of any kind (a block pauses the shop).
- Pages are linked to catalog products by strict matching (D-019 names stay the manufacturer's).
  Only unambiguous matches are confirmed automatically; the rest wait for review.
- Values are append-only history; implausible values wait for a second sighting; a page that no
  longer shows the product stops feeding prices.
- The UI shows per-store prices and stock with their check time, ranges in lists, and build totals
  per store plus the cheapest mix. Out-of-stock and stale offers are never counted in totals.

**Consequences.** Prices exist for Bangladesh without shop cooperation, and they are as fresh as
the schedule (default 6 h). The legal risk (R3) is reduced by the rules above but not removed:
shops' terms of service still need review, and a shop's request to stop is honoured by switching
it off. Matching needs a review step for uncertain pages (CLI today, admin screen later). Shop
markup changes can break extraction for a shop. Repeated failures surface as `broken` links and
in run statistics.

## D-023 Official pages, photos and automatic new components from manufacturers' sites

**Date:** 2026-12-13 · **Status:** Accepted (product owner request)

**Context.** The product owner wants components added automatically on a schedule, named as the
manufacturer names them (D-019), and every component to show its official page and photo.
Manufacturer sites differ a lot. A survey of 27 of them on 2026-12-13 found that some block bots
(MSI, Gigabyte, Montech 403; Noctua 429), one disallows product pages in robots.txt (G.Skill), and
some have no usable sitemap. Others work: ASUS (with Bangladesh pages), Corsair, be quiet!, NZXT,
Cooler Master, Thermaltake, Seasonic, Lian Li and Thermalright. Memory and SSD makers publish one
page per family, not per model. Pages rarely state specifications in a form that can be read
reliably.

**Decision.**

- A weekly catalog job (cron → CLI, or authenticated endpoint) reads enabled manufacturers' sites
  under the D-022 rules, with its own User-Agent (`PCBuilderCatalogBot`).
- It links products to their official page and photo by strict matching (box part number, or
  official title), and creates **drafts** for models not in the catalog, under the cleaned
  official name, with part number, link and photo. Specifications are never guessed: new products
  start with unknown specifications.
- Drafts go live automatically once a shop in the default country is confirmed to sell them (the
  price collector looks for drafts' shop pages too). Before that, a person can publish or drop them.
- Family pages (memory, SSDs, some PSUs) only give links and photos, matched by family name.
- Photos are shown from the manufacturer's site (no copy, no proxy, no referrer), credited and
  linked; the CSP allows https images.

**Consequences.** The catalog grows with what Bangladeshi shops actually sell, under official
names, and products gain links and photos. New products have no specifications, so compatibility
results for them are unknown until data is added. Manufacturer photos are copyrighted (risk R14):
they are credited and linked and can be removed per manufacturer. Site changes can break a
manufacturer's configuration; the run statistics and the review queue show it.

## D-024 Open data and reviewed community corrections

**Date:** 2026-12-14 · **Status:** Accepted (product owner request)

**Context.** The product owner wants the data open so that users can contribute updates and make
it more accurate. The site has no accounts (D-018). The brief requires that unverified community
submissions never overwrite official specifications, and that verified, community, imported and
estimated data stay distinguishable. Most products' specifications come from an unverified
curated seed (D-010), and products added from official pages start without specifications (D-023),
so outside help is where accuracy will come from.

**Decision.**

- **License.** Data (`data/` and the live downloads) under CC BY-SA 4.0, attribution "PC Builder
  contributors"; code stays MIT. Share-alike keeps improvements open; 4.0 covers database rights.
  Manufacturer photos, shop prices and drafts are excluded.
- **Downloads.** `GET /api/v1/open-data` (JSON with per-value provenance) and
  `/api/v1/open-data/<category>.csv`, built from the live database and cached for 10 minutes.
- **Suggestions without accounts.** A form on every product page (and the same API) takes one
  value, product detail or problem report with a source link. Validation uses the attribute
  registry and the naming rule; abuse is limited by a hidden field, per-client limits (minute and
  day), duplicate detection and a cap on the pending queue. No personal data is stored.
- **Review before change.** Suggestions wait in a `contributions` queue. A reviewer accepts or
  rejects each with the CLI (`npm run contributions`) until an admin screen exists (B-05).
  Accepted values become the selected value from a "community" source with the contributor's link;
  the previous value is superseded, never deleted. Verification is derived from the source: the
  manufacturer's own site → verified/high, anything else → unverified/medium.
- **Corrections survive imports.** A source repeating its earlier value no longer replaces a newer
  value from another source; a source stating a new value still does. Accepted product-detail
  corrections are kept as markers on the product with the same "latest claim wins" rule, and
  imports still find a product by its corrected-away part number.
- **GitHub too.** An issue form for data corrections, and per-value `specSources` links in data
  files for pull requests.

**Consequences.** Accuracy can improve without accounts while nothing changes unreviewed. Review
is manual work, and the queue needs someone to watch it (R15). On-site corrections live in the
database until they are exported to `data/` (B-25). Changing the data license later needs the
agreement of every contributor, so it should be settled before contributions arrive (R16).
