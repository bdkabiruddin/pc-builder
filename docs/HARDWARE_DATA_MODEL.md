# Hardware Data Model

Hardware data is the foundation of every verdict. This document covers how categories, attributes,
values and provenance are modeled, and the rules for curating them.

## 1. Categories

Defined in `src/domain/hardware/categories.ts` (15 categories) and mirrored into the `categories`
table by `syncRegistry()` (run by `npm run db:migrate`).

| Code                      | Slot rule (required · max items · max quantity)               |
| ------------------------- | ------------------------------------------------------------- |
| `cpu`                     | always · 1 · 1                                                |
| `cpu_cooler`              | conditional (not needed if `cpu.cooler_included`) · 1 · 1     |
| `motherboard`             | always · 1 · 1                                                |
| `memory`                  | always · 4 · 4                                                |
| `gpu`                     | conditional (not needed if `cpu.integrated_graphics`) · 4 · 4 |
| `storage`                 | always · 8 · 8                                                |
| `case`, `psu`             | always · 1 · 1                                                |
| `case_fan`                | never · 4 · 12                                                |
| `os`, `keyboard`, `mouse` | never · 1 · 1                                                 |
| `monitor`                 | never · 4 · 4                                                 |
| `audio`                   | never · 2 · 1                                                 |
| `accessory`               | never · 8 · 8                                                 |

**Adding a category:** append it to `CATEGORY_CODES` (append only: share links encode the index),
add its definition and attributes, add summary attributes in `summary.ts`, run `npm run db:migrate`.
No SQL migration is needed.

## 2. Attribute registry

`src/domain/hardware/attributes/*.ts`, merged in `attributes/index.ts` (186 attributes). Each
attribute has:

| Property      | Purpose                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `key`         | `<prefix>.<name>`, e.g. `gpu.length_mm`. The unit is in the suffix (`_mm`, `_w`, `_gb`, `_mts`, `_mhz`, `_ghz`, `_mbps`). |
| `schema`      | Zod schema. Values are **validated without coercion** (`"300"` is rejected for a number).                                 |
| `unit`        | Display unit                                                                                                              |
| `filter`      | `enum`, `multi`, `range`, `boolean` or `none`: drives catalog facets (B-07)                                               |
| `critical`    | True when a rule or the power model reads it. Drives the completeness score.                                              |
| `description` | Clarifies definitions (e.g. "AMD PPT or Intel PL2")                                                                       |

Closed vocabularies (`values.ts`) prevent silent mismatches: sockets, memory types, form factors,
PSU form factors, M.2 sizes, display connectors, radiator sizes.

### Filters and comparison metadata

- `filter` drives the catalog and picker facets (`src/domain/hardware/filters.ts`). Facets are built
  from every attribute whose `filter` is not `none`, plus derived counts over structured values:
  `motherboard.m2_slot_count`, `motherboard.x16_slot_count` and `gpu.output_count`. The SQL
  translation (`src/server/catalog/filtering.ts`) is parity-tested against the in-memory
  semantics on the full seed dataset (`tests/integration/filtering.test.ts`).
- `better` (`higher` or `lower`) marks attributes where a direction is objectively better, such as
  cache size, VRAM, read speed or CAS latency. The compare view marks the "best" value only for
  these attributes. Use-case-dependent attributes (power draw, clocks vs. cores, size) have no
  `better`.

### Structured values

| Attribute                                                      | Shape                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `motherboard.cpu_support`                                      | `[{ family, minBios?, biosRequirementUnknown?, note? }]`. An entry with neither `minBios` nor `biosRequirementUnknown` means _every BIOS supports it_, so never omit the flag when unsure.                                             |
| `motherboard.pcie_slots`                                       | `[{ label, physical: x1/x4/x8/x16, lanes, gen, source?: cpu/chipset }]`                                                                                                                                                                |
| `motherboard.m2_slots`                                         | `[{ label, sizes[], pcieGen?, pcieLanes?, sata, source?, disables?, reduces?, disablesInSataMode? }]`. `disables` uses `sata:<n>`, `m2:<label>`, `pcie:<label>`. **`undefined` = sharing undocumented; `[]` = documented no sharing.** |
| `motherboard.eps_connectors`                                   | e.g. `["8", "4"]`                                                                                                                                                                                                                      |
| `motherboard.display_outputs`, `gpu.outputs`, `monitor.inputs` | `[{ type, version?, count }]`. An empty list means _none_.                                                                                                                                                                             |
| `case.radiator_support`                                        | `{ front?: [240, 280, 360], top?: [...], rear?, side?, bottom? }`                                                                                                                                                                      |

### CPU memory speed fields

`cpu.memory_max_speed_mts` is the official speed of the **newest** supported generation with one
DIMM per channel. CPUs supporting both DDR4 and DDR5 also set `cpu.memory_max_speed_ddr4_mts`.
`cpu.memory_max_speed_2dpc_mts` is the rating with two DIMMs per channel.

## 3. Values, provenance and history

Each value is a row in `spec_values` (see [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)):

- **source** (`data_sources`): kind (`manufacturer`, `retailer`, `review`, `community`, `import`,
  `curated_seed`, `estimate`), name, URL, publisher, retrieval date. A per-value `source_url` can
  point to the exact page or PDF.
- **confidence**: `high`, `medium`, `low` (curator's assessment of the source)
- **verification**: `verified` (checked against official documentation), `unverified`, `disputed`
- **status**: `selected` (current), `candidate` (proposed, awaiting review), `superseded`
  (history), `rejected`

Invariants (enforced in the database and in `spec-service.ts`):

- At most one `selected` value per product and attribute (partial unique index).
- Values are never updated in place. A new selected value marks the previous one `superseded`.
- Every write records an actor and an audit-log entry.
- **Community suggestions never touch `spec_values` until reviewed.** They wait in the
  `contributions` queue (D-024, [OPEN_DATA.md](./OPEN_DATA.md)); an accepted one is recorded as the
  selected value from the "Community contributions (reviewed)" source with the contributor's link,
  verified only when that link is on the manufacturer's own site.
- Re-importing an identical value from the same source (same value, verification, confidence and
  source link) is a no-op, using key-order-independent JSON comparison, so imports are idempotent.
- **A source repeating itself does not undo a newer value.** When the selected value came from
  another source, an import whose value equals what that import's source last stated is a no-op;
  only a changed value replaces it. This keeps reviewed corrections through re-imports of the seed.

`products.specs` is a projection of the selected values: `{ [key]: { value, confidence,
verification, sourceKind } }`. That is exactly the domain `SpecSheet`, rebuilt in the same
transaction by `rebuildSpecProjection()`.

### Completeness

`computeCompleteness()` scores the share of **applicable** critical attributes that are known.
For example, radiator size is not applicable to air coolers, and M.2 size is not applicable to
3.5" drives. It also computes the share of known critical values that are verified. Both are
stored on `products` and shown in the catalog.

## 4. Import format

`CatalogImportFile` in `src/server/catalog/seed-import.ts`:

```json
{
  "source": {
    "kind": "manufacturer",
    "name": "...",
    "url": "...",
    "verification": "verified",
    "confidence": "high"
  },
  "manufacturers": [{ "slug": "amd", "name": "AMD", "websiteUrl": "https://www.amd.com" }],
  "products": [
    {
      "category": "cpu",
      "manufacturer": "amd",
      "name": "Ryzen 7 9800X3D",
      "modelNumber": "...",
      "productLine": "...",
      "generation": "...",
      "releaseDate": "2024-11-07",
      "specs": { "cpu.socket": "AM5" },
      "specSources": { "cpu.socket": "https://…" },
      "msrp": { "amount": 479, "currency": "USD", "date": "2024-11-07" }
    }
  ]
}
```

`specSources` (optional) gives the link where a value can be checked, per attribute key; it is
stored as the value's `source_url`. The whole file is validated before anything is written: schema,
every spec value against its attribute, category membership, source links only for values in the
file, and duplicates within the file. The import then runs in one
transaction. Products are matched by manufacturer + model number, or by slug when there is no model
number. A slug collision with a different product is reported as a possible duplicate.

## 5. Seed dataset policy (D-010)

Current size: **227 products** across all 15 categories, and **38 shops** in five countries
(`data/seed/*.json`).

Each file uses the shared source `_source.json` unless it declares its own `source`:

| File(s)                                            | Source                                                                                                 | Confidence |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------- |
| base, `expansion-*.json`, `market-bd-curated.json` | `_source.json`: curated from manufacturer specifications, unverified                                   | medium     |
| `market-bd-official-asus.json`                     | ASUS product pages read on 2026-12-13 (each product links its page); not yet reviewed by a person      | high       |
| `market-bd-partner-gpus.json`                      | Board-partner cards from general knowledge; manufacturer pages refused automated reading on 2026-12-13 | low        |
| `retailers.json`                                   | Shops per country; Bangladeshi entries list the page where each shop was confirmed                     | –          |

- Real products only. Values the curator was **not** confident about are left out and show up as
  unknown. **All values are `unverified`.** A product can carry values from two sources (e.g. an
  official page for some attributes and the curated source for others). The two entries then share
  identical product fields and never record the same attribute.
- `market-bd-*` adds parts common in Bangladeshi shops: AM4/LGA1700 CPUs, A520/A620/B450/B550/H610
  boards, value SSDs, single memory modules, Bronze PSUs, budget cases and partner graphics cards.
- Prices: only widely published launch MSRPs (`kind: msrp`), which are references, not offers. No
  shop prices are in the seed. Shop prices are added from a shop's page by hand (`kind: manual`)
  or from the shop's own feed (`kind: feed`), never scraped.
- Before any public deployment, verify the dataset against manufacturer documentation (backlog
  B-01) and record per-value source URLs.

### Product names (D-019)

`name` is the manufacturer's official product name, as on the product page or box label, without
the manufacturer (stored separately): `Ryzen 5 5600G`, `PRIME H610M-E D4`,
`GeForce RTX 4060 VENTUS 2X BLACK 8G OC`. The box part number goes in `modelNumber`. Never use a shop's
listing title. `validateProductName` rejects prices and currencies, shop phrases ("best price",
"original", "warranty", "in BD"…), emoji, `|` separators and a repeated manufacturer, and every
product upsert enforces it. To correct a name, change `name` and list the old one in
`formerNames`. The product keeps its id and takes the canonical slug of the new name.

### Shops and shop prices in import files

```json
{
  "retailers": [
    {
      "slug": "star-tech",
      "name": "Star Tech",
      "region": "BD",
      "kind": "retailer",
      "websiteUrl": "https://www.startech.com.bd",
      "locations": "Outlets in several cities; head office in Dhaka",
      "sourceUrl": "https://www.startech.com.bd/component",
      "verifiedOn": "2026-12-13"
    }
  ],
  "prices": [
    {
      "product": "amd-ryzen-5-5600g",
      "retailer": "star-tech",
      "amount": 13500,
      "currency": "BDT",
      "availability": "in_stock",
      "url": "https://…product page…",
      "observedAt": "2026-12-13"
    }
  ]
}
```

(The price above only illustrates the format. No shop prices are recorded yet.) `region` must be a
supported country (D-020) and `kind` one of `retailer`, `distributor`, `marketplace`. A price takes
its country from the shop. Unknown products or shops fail the whole file. Re-importing the same
observation (shop, product, amount, time) adds nothing.

## 6. Curation guidelines

1. Prefer manufacturer documentation (spec pages, manuals, CPU/QVL support lists) and record the URL.
2. Never fill a value by analogy ("the other board in this series has 4 SATA ports").
3. If two sources conflict, record both (one selected, one candidate), mark the selected one
   `disputed` until resolved, and add a note.
4. Model one SKU per product. Board-partner GPUs differ in length, power and connectors from
   reference designs.
5. For lane sharing, transcribe the manual's table into `disables`/`reduces`. Leave it undefined if
   the manual isn't available.
