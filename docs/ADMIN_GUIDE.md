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

### Record shop prices

Never scrape shop websites. Open the shop's product page and add an entry to a `prices` array in an
import file: product slug, shop slug, amount and currency as shown, `availability`, the page `url`
and `observedAt` (the date you looked). Then run `npm run db:seed`. Prices are append-only history,
and the newest per shop is shown. A price older than the freshness window is marked as possibly out
of date. Feeds that a shop provides itself use `kind: "feed"`.

### Correct a wrong value

Import the corrected value from a better source. The previous value becomes `superseded` and stays
visible in history (`spec_values`). Never edit `products.specs` directly: it is a projection and is
rebuilt from `spec_values`.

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
