# API Documentation

Base path: `/api/v1`. All responses are JSON. Errors use RFC 9457 problem details
(`application/problem+json`):

```json
{
  "type": "https://pc-builder.dev/problems/validation-failed",
  "title": "Invalid build",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "requestId": "5872142e-…",
  "issues": [{ "path": "items", "message": "Invalid input: expected array, received string" }]
}
```

| Code                | Status | Meaning                                                                             |
| ------------------- | ------ | ----------------------------------------------------------------------------------- |
| `VALIDATION_FAILED` | 422    | Invalid body or query. `issues` lists every problem.                                |
| `NOT_FOUND`         | 404    | Unknown product or resource                                                         |
| `CONFLICT`          | 409    | Duplicate or conflicting data                                                       |
| `RATE_LIMITED`      | 429    | Too many requests. See `Retry-After`.                                               |
| `UNAVAILABLE`       | 503    | Temporarily refused (e.g. the review queue is full). Try again later.               |
| `INTERNAL`          | 500    | Unexpected error. Details are logged server-side under `requestId`, never returned. |

Every response carries `x-request-id`. Clients may send their own `x-request-id` (≤ 64 chars).
Types for every payload are in `src/lib/contracts.ts`.

---

## `GET /api/v1/health`

Liveness and database readiness. `200 {"status":"ok","database":"pglite"|"postgres","engineVersion":"1.0.0"}`,
or `503 {"status":"degraded",…}`.

## `GET /api/v1/categories`

The category registry with product counts and attribute metadata (`key`, `label`, `unit`,
`filter`, `critical`, `description`).

## `GET /api/v1/manufacturers?category=gpu`

Manufacturers with product counts, optionally limited to a category.

## `GET /api/v1/products`

| Query              | Type                                                                                                    | Default                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `category`         | category code (`cpu`, `gpu`, …). Required for specification filters and facets.                         | all                                            |
| `q`                | text, ≤ 120 chars (prefix full-text search; letter/digit fragments such as `x3d` or `14600` also match) | –                                              |
| `manufacturer`     | manufacturer slug                                                                                       | –                                              |
| `quality`          | `any`, `complete` (every applicable critical spec known), `verified` (complete and all verified)        | `any`                                          |
| `sort`             | `relevance`, `name`, `newest`, `completeness`, or a spec sort `<facetId>.asc` / `<facetId>.desc`        | `relevance`                                    |
| `f.<facetId>`      | value filter (repeat for several values = OR); `true`/`false` for yes/no facets                         | –                                              |
| `f.<facetId>.min`  | inclusive lower bound for range facets                                                                  | –                                              |
| `f.<facetId>.max`  | inclusive upper bound for range facets                                                                  | –                                              |
| `facets`           | `1` to include facet counts (with `category`)                                                           | `0`                                            |
| `page`, `pageSize` | 1–1000, 1–100                                                                                           | 1, 24                                          |
| `currency`         | `USD`, `BDT`, `EUR`, `GBP`, `INR`                                                                       | the region's currency, else `DEFAULT_CURRENCY` |
| `region`           | a supported country: `BD`, `US`, `IN`, `GB`, `DE` (others → 422)                                        | `DEFAULT_REGION`                               |

Facet ids are attribute keys (`gpu.length_mm`, `cooler.sockets`, …) plus derived counts
(`motherboard.m2_slot_count`, `motherboard.x16_slot_count`, `gpu.output_count`). The list per
category comes from `GET /api/v1/categories` (`filter` ≠ `none`) and
`src/domain/hardware/filters.ts`. Different facets combine with AND. **A product whose value is
unknown never matches an active filter for that facet.** Invalid or unknown filter parameters are
ignored, not rejected.

Example: `/api/v1/products?category=gpu&f.gpu.chip_vendor=NVIDIA&f.gpu.length_mm.max=300&sort=gpu.vram_gb.desc&facets=1`

Response: `{ items: ProductListItem[], total, page, pageSize, currency, facets? }`. Each item includes
the `specs` sheet (with provenance per value), `completeness`, `verifiedShare` and `price` (the best
current price in the currency, with `kind`, `freshness` and `availability`, or `null`) and
`offers` (shop prices in the region: `low`, `high`, `pricedStores`, `inStockStores`,
`listedStores`; `null` when no shop lists it or `currency` is not the region's). Every product
summary also has `imageUrl`: the photo on the manufacturer's official page, or `null` (D-023). Each facet
has `options` (value, label, count, selected) or a `range` (min/max of known values), plus
`knownCount` / `unknownCount`. Counts apply every _other_ active filter. Rate limited:
`RATE_LIMIT_SEARCH_PER_MINUTE`.

## `GET /api/v1/compare?p=<slug>&p=<slug>`

Optional `region` and `currency` as for `/api/v1/products`.

Side-by-side comparison of 2–4 products from **one** category. Response: `{ products:
ProductListItem[], comparison: { category, rows[], differingRows } }`. Each row has `key`, `label`,
`unit`, `cells[]` (display value, verification and confidence, or `null` when unknown), `differs`,
`better` (`higher`/`lower`/`null`) and `best[]` (column indexes; only for objective attributes and
never for unknown values). Mixed categories or fewer than two products → 422; unknown slugs → 404.

## `POST /api/v1/builds/candidates`

Parts for one build slot, filtered like the catalog and **checked against the rest of the build**
by the compatibility engine.

```json
{
  "items": [{ "category": "cpu", "productId": "uuid", "quantity": 1 }],
  "category": "motherboard",
  "replaceIndex": 1,
  "q": "b650",
  "sort": "relevance",
  "quality": "any",
  "filters": [["f.motherboard.form_factor", "ATX"]],
  "onlyCompatible": true,
  "page": 1,
  "pageSize": 20,
  "currency": "USD",
  "region": "US"
}
```

`region` (a supported country) selects whose shop prices are shown. Without `currency`, that
country's currency is used.

For single-item slots (CPU, motherboard, case, …) a candidate replaces the current part. Each item
carries `compatibility: { status, reason, issues }`. The status is the worst _interaction_ finding
involving the candidate: findings about the candidate alone, such as "no display output", are
ignored here. With `onlyCompatible`, incompatible candidates are dropped and counted in
`hiddenIncompatible`. Unknown results are never hidden. At most 400 matching candidates are
checked per request (`truncated: true` when more matched). Facets are included. Rate limited:
`RATE_LIMIT_SEARCH_PER_MINUTE`.

## `GET /api/v1/products/{slug}`

`ProductDetail`: summary fields plus `provenance[]` (per attribute: value, confidence,
verification, source kind/name/URL, recorded/reviewed dates, number of alternative values) and
`unknownAttributes[]`.

## `POST /api/v1/builds/evaluate`

Evaluates a draft build. It is stateless and stores nothing.

```json
{
  "items": [
    { "category": "cpu", "productId": "uuid", "quantity": 1 },
    { "category": "memory", "productId": "uuid", "quantity": 2 }
  ],
  "currency": "USD",
  "region": "US"
}
```

Validation: at most 64 items; quantity 1–16 and within the category's slot rules; no duplicate
products; each product must exist, be published, and belong to the stated category. `region` must
be a supported country; without `currency`, that country's currency is used.

Response (`DraftEvaluation`):

| Field             | Content                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `compatibility`   | `CompatibilityReport`: verdict, findings with evidence, counts, rule versions, errors. See [COMPATIBILITY_ENGINE.md](./COMPATIBILITY_ENGINE.md).                                                                                                                                                                                                                                           |
| `power`           | Lines with basis (`spec`, `derived`, `modeled`), `sustainedW`, `recommendedPsuW`, `gpuVendorRecommendationW`, `confidence`, `modelVersion`                                                                                                                                                                                                                                                 |
| `completion`      | `percent`, `requirements[]` (with reasons for conditional slots), `missing[]`                                                                                                                                                                                                                                                                                                              |
| `pricing`         | `subtotal` (priced lines only), `pricedCount`, `itemCount`, `unpricedItemIds`, `referencePricedCount`, `stalePricedCount`, per-line selected price                                                                                                                                                                                                                                         |
| `priceCurrencies` | Currencies with price data for these products, and how many products each covers                                                                                                                                                                                                                                                                                                           |
| `byStore`         | `{ all, inStockOnly }` or `null`. Each has `stores[]` (per shop: `lines[]` with the shop's offer or `null`, `total` of what it can sell, `pricedItems`, `inStockItems`, `complete`; complete shops first, then by total) and `bestMix` (each part from the cheapest shop that can sell it: `total`, `pricedItems`, `complete`, `stores`). Out-of-stock and stale offers are never counted. |
| `items`           | Resolved names, slugs and manufacturers (`itemId` = `<category>-<index>`)                                                                                                                                                                                                                                                                                                                  |
| `evaluatedAt`     | ISO timestamp                                                                                                                                                                                                                                                                                                                                                                              |

Rate limited: `RATE_LIMIT_EVALUATE_PER_MINUTE`.

---

## Saved builds (no accounts)

### `POST /api/v1/builds`

Body: `{ "title": "My rig", "items": [{ "category": "cpu", "productId": "uuid", "quantity": 1 }] }`
(title optional, ≤ 120 characters after trimming; 1–64 items, validated like `/builds/evaluate`).
Response `201`: `{ slug, editToken, revision: 1, path: "/b/<slug>" }`. **`editToken` is returned
only once.** Keep it to save new revisions. Rate limited: `RATE_LIMIT_SAVE_PER_MINUTE`.

### `GET /api/v1/builds/{slug}?rev=<n>`

Public. Returns `{ slug, title, revision, latestRevision, createdAt, savedAt, items[], revisions[] }`
for the latest revision, or revision `n`. Unknown slugs or revisions → 404.

### `PUT /api/v1/builds/{slug}`

Header `x-edit-token: <editToken>`, same body as POST. Saves a new revision and returns
`{ slug, revision }`. A missing or wrong token → 403. More than 200 revisions → 409 (save as new).

## Corrections and open data (D-024)

### `POST /api/v1/products/{slug}/contributions`

Suggests a correction for a published product. No account; nothing changes until a reviewer
accepts it ([OPEN_DATA.md](OPEN_DATA.md)). One of:

```json
{ "kind": "spec", "field": "cpu.tdp_w", "value": 65, "sourceUrl": "https://…", "note": "optional" }
{ "kind": "spec", "field": "motherboard.m2_slots", "text": "2 x M.2 2280 PCIe 4.0 x4", "sourceUrl": "https://…" }
{ "kind": "product", "field": "name", "value": "Ryzen 5 5600G", "sourceUrl": "https://…" }
{ "kind": "report", "field": "shop-price", "text": "Star Tech shows a different price", "sourceUrl": "https://… (optional)" }
```

- `spec`: `field` is an attribute key of the product's category; `value` must match the attribute's
  type and vocabulary. Structured attributes (slot and port lists) take `text` instead.
- `product`: `field` is `name` (checked against the naming rule), `modelNumber`,
  `manufacturerUrl` or `releaseDate` (`YYYY-MM-DD`).
- `report`: `field` is `photo`, `shop-price`, `shop-link`, `duplicate` or `other`; `text` is 10–1000
  characters.
- `sourceUrl` (http/https, ≤ 500 characters) is required except for reports; `note` ≤ 500.
  `website` must be absent or empty.

Response `201 { number, reference: "C-12", duplicate: false, status: "pending" }`, or `200` with
`duplicate: true` and the existing reference when the same suggestion is already pending. A value
equal to the current one → 422. Limits: `RATE_LIMIT_CONTRIBUTE_PER_MINUTE` (5) and
`RATE_LIMIT_CONTRIBUTE_PER_DAY` (50) per client → 429; `CONTRIBUTIONS_MAX_PENDING` (2000) pending
in total → 503.

### `GET /api/v1/open-data`

The open dataset under CC BY-SA 4.0: `{ name, description, license, excluded[], contribute,
generatedAt, counts, attributes[], manufacturers[], shops[], products[] }`. Each product has
`specs: { "<key>": { value, verification, confidence, source: { kind, name }, sourceUrl } }`.
Published products only; no photos or prices. Built from the live data and cached for 10
minutes. `?download` adds `Content-Disposition: attachment`. 30 requests per minute per client.

### `GET /api/v1/open-data/{category}.csv`

One category as CSV (`text/csv`, UTF-8 with BOM): `slug, manufacturer, name, part_number,
official_page`, then one column per attribute key. Values only. Unknown categories → 404.

## Scheduled jobs

### `POST /api/internal/jobs/collect-prices`

Starts a price collection run (D-022) for a scheduler. Requires `Authorization: Bearer
<JOBS_TOKEN>`; answers 404 when `JOBS_TOKEN` is not configured and 401 for a wrong token. Optional
body: `{ "retailers": ["star-tech"], "discover": true, "maxMinutes": 50 }`. Answers `202 {
accepted: true }` at once; the run continues after the response. A run already in progress makes
the new one a no-op.

### `POST /api/internal/jobs/sync-catalog`

Starts a catalog sync from official manufacturer pages (D-023): official links and photos, new
components as drafts. Same token and behaviour as `collect-prices`. Optional body:
`{ "manufacturers": ["asus"], "discover": true, "maxMinutes": 50 }`. `GET` lists the latest runs
of both jobs (`job` field).

### `GET /api/internal/jobs/collect-prices`

Same token. The latest 10 runs: `trigger`, `status` (`running`/`succeeded`/`partial`/`failed`),
times and per-shop counts (`stats.shops[]`: refreshed, changed, unchanged, noPrice, suspect,
failed, gone, discoveryPages, confirmed, candidates).

## Countries and shops

The web pages take the visitor's country from the `pcb_region` cookie (set by the header
selector). The API never reads it: pass `region` explicitly (D-020).

### `GET /api/v1/regions`

`{ default: "BD", items: [{ code, name, currency }] }`: the countries users can choose.

### `GET /api/v1/retailers?region=BD`

Shops, distributors and marketplaces in one country (default `DEFAULT_REGION`), alphabetically:
`{ region, items: [{ slug, name, region, kind, websiteUrl, description, locations, sourceUrl,
verifiedOn, pricedProducts }] }`. `verifiedOn` is the date the shop was confirmed (`null` when not
yet checked). `pricedProducts` counts products with a recorded price from that shop.

## Versioning policy

- Additive changes (new fields, new rule ids) happen within `v1`.
- Removing or renaming fields, or changing semantics, requires `/api/v2`.
- Rule ids are stable. A rule's meaning never changes without a version bump (`ruleVersion`).

## Planned endpoints

Admin catalog, review of suggestions, shop and price entry, rule settings, and price feeds. See the roadmap. There is no
authentication API: the product has no user accounts (D-018).
