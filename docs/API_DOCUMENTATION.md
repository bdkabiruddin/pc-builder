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

| Query              | Type                                          | Default            |
| ------------------ | --------------------------------------------- | ------------------ |
| `category`         | category code (`cpu`, `gpu`, …)               | all                |
| `q`                | text, ≤ 120 chars (prefix full-text search)   | –                  |
| `manufacturer`     | manufacturer slug                             | –                  |
| `sort`             | `relevance`, `name`, `newest`, `completeness` | `relevance`        |
| `page`, `pageSize` | 1–1000, 1–100                                 | 1, 24              |
| `currency`         | `USD`, `BDT`, `EUR`, `GBP`, `INR`             | `DEFAULT_CURRENCY` |
| `region`           | ISO region, e.g. `BD`                         | `DEFAULT_REGION`   |

Response: `{ items: ProductListItem[], total, page, pageSize, currency }`. Each item includes the
`specs` sheet (with provenance per value), `completeness`, `verifiedShare` and `price` (the best
current price in the currency, with `kind`, `freshness` and `availability`, or `null`).
Rate limited: `RATE_LIMIT_SEARCH_PER_MINUTE`.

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
products; each product must exist, be published, and belong to the stated category.

Response (`DraftEvaluation`):

| Field             | Content                                                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compatibility`   | `CompatibilityReport`: verdict, findings with evidence, counts, rule versions, errors. See [COMPATIBILITY_ENGINE.md](./COMPATIBILITY_ENGINE.md).   |
| `power`           | Lines with basis (`spec`, `derived`, `modeled`), `sustainedW`, `recommendedPsuW`, `gpuVendorRecommendationW`, `confidence`, `modelVersion`         |
| `completion`      | `percent`, `requirements[]` (with reasons for conditional slots), `missing[]`                                                                      |
| `pricing`         | `subtotal` (priced lines only), `pricedCount`, `itemCount`, `unpricedItemIds`, `referencePricedCount`, `stalePricedCount`, per-line selected price |
| `priceCurrencies` | Currencies with price data for these products, and how many products each covers                                                                   |
| `items`           | Resolved names, slugs and manufacturers (`itemId` = `<category>-<index>`)                                                                          |
| `evaluatedAt`     | ISO timestamp                                                                                                                                      |

Rate limited: `RATE_LIMIT_EVALUATE_PER_MINUTE`.

---

## Versioning policy

- Additive changes (new fields, new rule ids) happen within `v1`.
- Removing or renaming fields, or changing semantics, requires `/api/v2`.
- Rule ids are stable. A rule's meaning never changes without a version bump (`ruleVersion`).

## Planned endpoints

Authentication (`/api/auth/*`, Better Auth), saved builds (`/api/v1/builds` CRUD, revisions,
duplication), admin catalog and rule settings, price providers. See the roadmap.
