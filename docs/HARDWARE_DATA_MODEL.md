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
- **Community submissions use `mode: "candidate"`** and never change what users see until a
  reviewer selects them.
- Re-importing an identical value from the same source is a no-op, using key-order-independent
  JSON comparison, so imports are idempotent.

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
      "msrp": { "amount": 479, "currency": "USD", "date": "2024-11-07" }
    }
  ]
}
```

The whole file is validated before anything is written: schema, every spec value against its
attribute, category membership, and duplicates within the file. The import then runs in one
transaction. Products are matched by manufacturer + model number, or by slug when there is no model
number. A slug collision with a different product is reported as a possible duplicate.

## 5. Seed dataset policy (D-010)

Current size: **176 products** across all 15 categories (`data/seed/*.json`, including the
`expansion-*.json` files).

`data/seed/*.json` with the shared source `_source.json`:

- Real products only. Values the curator was **not** confident about are left out and show up as
  unknown. **All values are `unverified` / `medium`.**
- Prices: only widely published launch MSRPs (`kind: msrp`), which are references, not offers.
- Before any public deployment, verify the dataset against manufacturer documentation (backlog
  B-01) and record per-value source URLs.

## 6. Curation guidelines

1. Prefer manufacturer documentation (spec pages, manuals, CPU/QVL support lists) and record the URL.
2. Never fill a value by analogy ("the other board in this series has 4 SATA ports").
3. If two sources conflict, record both (one selected, one candidate), mark the selected one
   `disputed` until resolved, and add a note.
4. Model one SKU per product. Board-partner GPUs differ in length, power and connectors from
   reference designs.
5. For lane sharing, transcribe the manual's table into `disables`/`reduces`. Leave it undefined if
   the manual isn't available.
