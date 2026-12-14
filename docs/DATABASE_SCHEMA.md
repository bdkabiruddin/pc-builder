# Database Schema

PostgreSQL (production) and PGlite (development and tests) run the same SQL migrations. The schema
is defined in `src/server/db/schema.ts`. Migrations are generated into `drizzle/` with
`npm run db:generate`, then committed and reviewed. They are applied by `npm run db:migrate`, which
also syncs the category/attribute registry and reference data (currencies, regions).

> Never edit a migration that has been applied anywhere. Change the schema, generate a new migration
> and review its SQL.

## Entity overview

```
categories 1─* attribute_definitions
categories 1─* products *─1 manufacturers
products 1─* spec_values *─1 attribute_definitions
spec_values *─1 data_sources
products 1─* product_images, product_identifiers
products 1─* price_observations *─1 retailers *─1 regions *─1 currencies
price_observations *─1 data_sources, currencies, regions
compatibility_rule_settings (rule overrides)
audit_log (append-only)
```

## Tables

### Catalog

| Table                   | Key columns                                                                                                                                                                                                                                                                                                                                                                                                          | Constraints & indexes                                                                                                                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `categories`            | `code` PK, `label`, `plural_label`, `slug` (unique), `group_name`, `sort_order`                                                                                                                                                                                                                                                                                                                                      | Mirror of the code registry                                                                                                                                                                                                                                                             |
| `attribute_definitions` | `key` PK, `category_code` FK, `label`, `unit`, `filter_kind`, `is_critical`, `deprecated_at`                                                                                                                                                                                                                                                                                                                         | Removed attributes are deprecated, never deleted                                                                                                                                                                                                                                        |
| `manufacturers`         | `slug`, `name`, `website_url`, `catalog_sync_enabled`, `catalog_sync_config` jsonb, `catalog_sync_note`, runtime: `catalog_sync_last_run_at`, `catalog_sync_blocked_until`, `catalog_sync_last_error`                                                                                                                                                                                                                | Official-page sync settings per manufacturer (D-023).                                                                                                                                                                                                                                   |
| `data_sources`          | `id`, `kind` (enum `source_kind`), `name`, `publisher`, `url`, `retrieved_at`, `notes`                                                                                                                                                                                                                                                                                                                               |                                                                                                                                                                                                                                                                                         |
| `products`              | `id`, `category_code` FK, `manufacturer_id` FK, `slug` unique, `name`, `model_number`, `product_line`, `generation`, `release_date`, `lifecycle`, `record_status`, `manufacturer_url`, `documentation_url`, `specs` jsonb (projection), `completeness`, `verified_share`, `search_text`, `search_vector` (generated tsvector), `origin` (`curated`/`official`), `image_url`, `official_title`, `official_checked_at` | Unique `(manufacturer_id, model_number)` where model number is not null. GIN on `specs` and `search_vector`. CHECK 0 ≤ completeness, verified_share ≤ 1. Official page photo and title (D-023); `origin = official` marks products added from manufacturers' pages (created as drafts). |
| `spec_values`           | `id`, `product_id` FK (cascade), `attribute_key` FK, `value` jsonb, `status`, `confidence`, `verification`, `source_id` FK, `source_url`, `note`, `recorded_at/by`, `reviewed_at/by`, `superseded_at`                                                                                                                                                                                                                | **Partial unique index: one `selected` value per (product, attribute).** CHECK: `superseded_at` set ⇔ status is superseded.                                                                                                                                                             |
| `product_images`        | `product_id` FK, `url`, `alt`, `sort_order`, `license`, `source_url`                                                                                                                                                                                                                                                                                                                                                 | Not used by the UI yet                                                                                                                                                                                                                                                                  |
| `product_identifiers`   | `product_id` FK, `scheme` (ean/upc/mpn/sku/asin), `value`                                                                                                                                                                                                                                                                                                                                                            | Unique `(scheme, value)`, for retailer matching and duplicate detection                                                                                                                                                                                                                 |

### Pricing

| Table                | Key columns                                                                                                                                                                                                                                                                                                                                                                                                         | Constraints                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `currencies`         | `code` PK (ISO 4217), `name`, `minor_units`                                                                                                                                                                                                                                                                                                                                                                         | CHECK code format, minor units 0–4                                                                                                                                                                              |
| `regions`            | `code` PK (ISO 3166-1 alpha-2), `name`, `default_currency` FK                                                                                                                                                                                                                                                                                                                                                       | Seeded: BD, US, IN, GB, DE                                                                                                                                                                                      |
| `retailers`          | `id`, `slug`, `name`, `website_url`, `region_code` FK, `kind` (checked), `description`, `locations`, `source_url`, `verified_at`, `is_active`, `collection_enabled`, `collection_config` jsonb, `collection_note`, runtime: `collection_blocked_until`, `collection_last_error`, `collection_last_run_at`                                                                                                           | Shops per country (D-020) and their price collection settings (D-022). Index on `region_code`.                                                                                                                  |
| `price_observations` | `product_id` FK, `retailer_id` FK?, `region_code` FK?, `currency_code` FK, `amount_minor` bigint, `kind` (`live`/`feed`/`scraped`/`manual`/`msrp`/`estimated`), `availability`, `url`, `observed_at`, `last_seen_at`, `listing_id` FK?, `source_id`                                                                                                                                                                 | **Append-only values.** For collected prices `last_seen_at` is the only field updated (same value seen again). CHECK amount > 0; offers have a retailer. Index `(product_id, currency_code, observed_at desc)`. |
| `retailer_listings`  | `product_id` FK, `retailer_id` FK, `url`, `status` (`candidate`/`confirmed`/`rejected`/`gone`/`broken`), `match_method`, `match_score`, `match_reasons`, `external_title`, `external_sku`, `current_observation_id` FK?, `last_availability`, `last_checked_at`, `last_success_at`, `next_check_at`, `consecutive_failures`, `last_error`, `last_http_status`, `pending_amount_minor`, `reviewed_at`, `reviewed_by` | A product's page at a shop (D-022). UNIQUE `(retailer_id, url)`; at most one `confirmed` per product and shop (partial unique index); index `(status, next_check_at)` for due checks.                           |
| `collection_runs`    | `job` (`price-collection`/`catalog-sync`), `trigger`, `status`, `started_at`, `finished_at`, `stats` jsonb, `error`                                                                                                                                                                                                                                                                                                 | One row per scheduled job run, with counts.                                                                                                                                                                     |
| `manufacturer_pages` | `manufacturer_id` FK, `url`, `status` (`linked`/`created`/`candidate`/`ignored`/`error`, checked), `product_id` FK?, `category_code`, `title`, `name`, `model_number`, `image_url`, `score`, `reasons`, `checked_at`                                                                                                                                                                                                | Every official page the catalog job read and what became of it (D-023). UNIQUE `(manufacturer_id, url)`.                                                                                                        |
| `job_leases`         | `name` PK, `holder`, `expires_at`                                                                                                                                                                                                                                                                                                                                                                                   | At most one running job per name across processes.                                                                                                                                                              |

The current price is derived by query (`loadCurrentPrices`: latest observation per product, retailer,
kind and region). It is never stored.

### Administration

| Table                         | Purpose                                                                                                                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compatibility_rule_settings` | `rule_id` PK, `enabled`, `severity`, `params` jsonb, `note`, `updated_by/at`                                                                                                                       |
| `audit_log`                   | Identity PK, `actor`, `action`, `entity_type`, `entity_id`, `before`/`after` jsonb, `created_at`. Written by catalog services (`product.create`, `product.update`, `spec.record`, `spec.propose`). |

### Saved builds (no accounts, D-018)

| Table                   | Key columns                                                                                                         | Constraints                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `saved_builds`          | `id`, `slug` (unique, `^[A-Za-z0-9]{10}$`), `edit_token_hash` (SHA-256 hex), `title`, `latest_revision`, timestamps | CHECK slug format, title 1–120 chars, revision ≥ 1                           |
| `saved_build_revisions` | `id`, `build_id` FK (cascade), `number`, `title`, `created_at`                                                      | Unique `(build_id, number)`; immutable                                       |
| `saved_build_items`     | `id`, `revision_id` FK (cascade), `position`, `category_code` FK, `product_id` FK (**restrict**), `quantity`        | Unique `(revision_id, position)`; CHECK quantity 1–16; index on `product_id` |

Revision numbers are allocated with an atomic `latest_revision + 1` update inside the save
transaction, so concurrent saves cannot collide.

### Planned (not yet in the schema)

Nothing: there are no user accounts by design (D-018).

## JSONB handling

All JSONB columns use a custom `jsonbExact` column type. Drizzle's built-in `jsonb` re-parses
string values the driver has already decoded, which turned the string `"2280"` into the number
`2280`. A regression test in `tests/integration/catalog.test.ts` covers this.

## Full-text search

`search_text` (lower-cased manufacturer, name, line, model, generation and category label) feeds the
generated column `search_vector = to_tsvector('simple', search_text)`. Queries use prefix matching
(`rtx:* & 4070:*`) built by `toPrefixTsQuery`, which only keeps letters and digits, so user input
cannot inject tsquery syntax. `pg_trgm` fuzzy matching is a possible later addition.

## Scaling notes

- `price_observations` will grow fastest. Partition by month when volume warrants it.
- Add expression indexes for hot numeric facet attributes (e.g. `((specs->'gpu.length_mm'->>'value')::numeric)`)
  once facet filters land (B-07).
