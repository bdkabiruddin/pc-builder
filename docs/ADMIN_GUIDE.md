# Admin Guide

> The administration UI is **not built yet** (roadmap B-05, B-06). Until it exists, catalog data is
> managed through import files and the services described here. This guide covers what works
> today and what is planned.

## Managing catalog data today

### Import products and specifications

1. Write a JSON file in the catalog import format (see
   [HARDWARE_DATA_MODEL.md §4](./HARDWARE_DATA_MODEL.md#4-import-format)) with **one data source**
   per file: for example, one manufacturer's spec pages, with `verification: "verified"` only if
   every value was checked against official documentation.
2. Put it in `data/seed/` (or call `importCatalog()` from a script) and run `npm run db:seed`.
3. The whole file is validated first. If anything is invalid, nothing is written and every problem
   is listed with its path.
4. Re-running is safe: identical values are skipped, and changed values supersede the old ones
   (history is kept).

### Product names

Use the manufacturer's official name from its product page or box label, without the manufacturer,
and put the box part number in `modelNumber` (D-019). Never copy a shop's listing title. The import
rejects names with prices, currencies, shop phrases ("best price", "original", "warranty", "in
BD"…), emoji, `|` or a repeated manufacturer. To fix a name, set the new `name` and add the old one
to `formerNames`. The product keeps its id (saved builds are unaffected) and gets the new URL slug.

### Add or update shops

Shops live in `data/seed/retailers.json`, one country each (`region`: `BD`, `US`, `IN`, `GB`,
`DE`). Record `kind` (`retailer`, `distributor`, `marketplace`), the website, locations, and for a
shop you confirmed, `sourceUrl` (the page that confirms it) and `verifiedOn` (the date). Run
`npm run db:seed`. Shops are matched by `slug`, so editing an entry updates it. To add a country,
add it to `src/domain/pricing/regions.ts` (with its currency) and run the seed.

### Shop prices

Prices and stock are collected automatically from enabled shops' product pages (D-022). See
[PRICE_COLLECTION.md](./PRICE_COLLECTION.md) for the schedule, the rules the bot follows, and how
to enable a shop. Day to day:

- `npm run listings` shows shop pages waiting for review. Confirm or reject them with
  `npm run listings -- confirm <id>` or `reject <id>`. `--status=broken` lists pages that keep
  failing or now show another product.
- Run history: `GET /api/internal/jobs/collect-prices` (with `JOBS_TOKEN`) or the
  `collection_runs` table.
- To stop collecting from a shop, set its `collection.enabled` to `false` in `retailers.json` and
  run `npm run db:seed`. `PRICE_COLLECTION_ENABLED=false` stops all collection.

Prices for shops that are not collected can still be added by hand: put an entry in a `prices`
array of an import file (product slug, shop slug, amount and currency as shown, `availability`,
page `url`, `observedAt`), then run `npm run db:seed`.

### Official pages, photos and new components

The weekly catalog sync (D-023, [OFFICIAL_PAGES.md](./OFFICIAL_PAGES.md)) links products to their
official page and photo and adds new models as drafts. `npm run catalog:review -- list` shows the
drafts and the pages waiting for review. `publish <slug>` puts a draft live (drafts go live by
themselves once a Bangladeshi shop sells them), `archive <slug>` drops it, and `link <page-id>
<product-slug>` uses a reviewed page as a product's official page. Manufacturers are switched on or
off in `data/seed/manufacturers.json`.

### Correct a wrong value

Import the corrected value from a better source, with the link in `specSources`. The previous value
becomes `superseded` and stays visible in history (`spec_values`). Never edit `products.specs`
directly: it is a projection and is rebuilt from `spec_values`.

### Review suggestions from visitors

Visitors suggest corrections from product pages (D-024, [OPEN_DATA.md](./OPEN_DATA.md)). Product
pages show how many are waiting. Review them regularly:

```bash
npm run contributions -- list                      # pending, oldest first (--status=accepted|rejected)
npm run contributions -- show C-12                 # details, note, official page
npm run contributions -- accept C-12 --by=<your-name>
npm run contributions -- reject C-12 --reason="the source shows 65 W" --by=<your-name>
```

1. Open the source link. Accept only if it shows the suggested value for **this** product (same
   part number, not a sibling model).
2. Values from the manufacturer's own site become verified/high; others unverified/medium.
   Override with `--verification=` and `--confidence=` only with a reason (`--note=`).
3. Slot and port lists arrive as text: accept with the value in the catalog format,
   `--value='<json>'` (the same JSON as in `data/seed`); it is validated before it is saved.
4. A part number another product already has is refused: the two are probably the same product.
   Fix the duplicate by hand.
5. Reports (photo, shop price, shop page, duplicate, other) change nothing by themselves: fix the
   problem (e.g. `npm run listings`, `npm run catalog:review`), then `accept` with a `--note`.

Accepted corrections keep working when the seed is imported again. To carry them into `data/` (so
fresh installs get them), copy them into the seed files with their links (B-25).

### Disable or tune a compatibility rule (kill switch)

Until the UI exists, use SQL:

```sql
insert into compatibility_rule_settings (rule_id, enabled, updated_by, note)
values ('memory.profile', false, 'admin:you', 'False positives on board X, investigating')
on conflict (rule_id) do update set enabled = excluded.enabled, updated_by = excluded.updated_by,
  note = excluded.note, updated_at = now();

-- Tune a parameter:
insert into compatibility_rule_settings (rule_id, params, updated_by)
values ('gpu.case-length', '{"tightMarginMm": 15}', 'admin:you')
on conflict (rule_id) do update set params = excluded.params, updated_by = excluded.updated_by, updated_at = now();
```

Settings take effect on the next evaluation. Disabled rules appear in `rulesDisabled` in every
report, so they stay visible.

### Audit trail

`audit_log` records `product.create`, `product.update`, `spec.record` and `spec.propose` with actor
and before/after data.

## Planned admin features

| Feature                                                                                         | Backlog |
| ----------------------------------------------------------------------------------------------- | ------- |
| Catalog CRUD with per-value provenance editing and verification workflow (candidate → selected) | B-05    |
| Conflict view (attributes with several non-rejected values)                                     | B-05    |
| Rule settings UI with change history                                                            | B-06    |
| CSV/JSON upload with dry-run diff and duplicate detection                                       | Phase 3 |
| Shop and price entry screens, shop-provided price feeds (BDT first)                             | B-11    |
| Users and roles, moderation queue, featured builds, analytics                                   | Phase 6 |
