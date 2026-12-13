# Domain Model

The domain layer (`src/domain`) is pure TypeScript. It has no I/O and imports no framework. This
document explains its concepts and invariants. Code is the reference for exact types.

## Bounded contexts

```
            ┌─────────────┐  specs   ┌─────────────────┐
            │  Hardware   │────────▶│  Compatibility   │
            │  (catalog)  │         │  engine          │
            └─────┬───────┘         └────────┬─────────┘
                  │ components                │ findings
            ┌─────▼───────┐  items   ┌────────▼─────────┐
            │   Build     │────────▶│  Build evaluation │◀── Power model
            └─────┬───────┘         └────────┬─────────┘
                  │                           │
            ┌─────▼───────┐                   │
            │  Pricing    │───────────────────┘ totals
            └─────────────┘
```

## Hardware

- **Category** (`CategoryCode`): one of `cpu, cpu_cooler, motherboard, memory, gpu, storage, case,
psu, case_fan, os, monitor, keyboard, mouse, audio, accessory`. Each category defines its build
  slot rules (min/max items, whether quantities are allowed, when it is required).
- **Attribute**: a named, typed specification such as `cpu.socket` or `gpu.length_mm`. It is defined
  once in the attribute registry with a zod schema, unit, label, filter kind, and a flag for whether
  compatibility rules depend on it. Units are encoded in the key suffix (`_mm`, `_w`, `_gb`,
  `_mts`, `_mhz`, `_mbps`).
- **SpecFact<T>**: a known value plus its evidence: `confidence` (`high` / `medium` / `low`),
  `verification` (`verified` / `unverified` / `disputed`) and `sourceKind`
  (`manufacturer`, `retailer`, `review`, `community`, `import`, `curated_seed`, `estimate`).
- **SpecSheet**: the map of attribute key → `SpecFact`. A missing key means **unknown**. There
  is no "default" value.
- **ComponentSnapshot**: `{ id, category, name, manufacturer, specs }`. It is the immutable input the
  engines consume.

Invariants:

- A spec value must parse with its attribute's schema. Invalid values are rejected at the
  boundary (import, admin edit), never coerced.
- A component's attributes must belong to its category (or to the `common.*` namespace).

## Build

- **BuildItem**: `{ id, category, productId, quantity }`.
- **BuildDraft**: an ordered list of items. Slot rules are enforced by `validateBuildItems`: max items
  per category, quantity bounds, and quantities only where the category allows them.
- **Completion**: required categories satisfied ÷ required categories. Required-ness can be
  conditional. A CPU cooler is not required if the CPU ships with one. A discrete GPU is not
  required if the CPU has integrated graphics, though the engine still raises a finding if the
  motherboard has no display outputs.

## Compatibility

- **Rule**: `{ id, version, title, description, references[], severity, appliesTo, evaluate }`. See
  [COMPATIBILITY_ENGINE.md](./COMPATIBILITY_ENGINE.md).
- **Finding**: `{ ruleId, ruleVersion, status, severity, title, explanation, affected[], evidence[],
missing[], resolution?, confidence }`.
- **Status**: `compatible` < `limited` < `attention` < `unknown`* < `incompatible` (*ordering for the
  overall verdict: see engine doc).
- **Verdict**: `incompatible` › `unknown` (on critical/major rules) › `attention` › `limited` ›
  `compatible`. A build is "compatible" only if every applicable rule produced `compatible` from
  known data.

## Power

- **PowerEstimate**: per-component draw with its _basis_ (`spec`: from a specification such as GPU
  board power or CPU max power; `derived`: computed from a related spec using a documented formula;
  `modeled`: a category typical value from the versioned power model), sustained total, transient
  peak, and recommended PSU wattage. The estimate's confidence is the weakest basis used.

## Pricing

- **Money**: `{ amountMinor: bigint-safe integer, currency: ISO-4217 }`. Arithmetic only within the
  same currency. Formatting is locale-aware.
- **PriceObservation**: amount, kind (`live`, `feed`, `manual`, `msrp`, `estimated`), availability,
  observed time, retailer (optional), region.
- **Freshness**: `fresh` / `aging` / `stale`, from the kind-specific age thresholds.
- **BuildPricing**: total of the selected prices, _priced item count_ and _unpriced items_. A missing
  price is never counted as zero.
