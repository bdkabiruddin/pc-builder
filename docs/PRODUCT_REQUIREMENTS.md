# Product Requirements

## 1. Problem

Choosing PC parts means reconciling dozens of interacting constraints: sockets, memory generations,
physical clearances, power connectors, lane sharing and BIOS versions. Existing part pickers check a
handful of these, often from incomplete data. They present "compatible" when they simply lack the
information, and they mix stale prices with live ones without saying so. Beginners can't judge the
output, and experts don't trust it.

## 2. Goals

1. **Correct, explainable compatibility.** Every check states the evidence it used, the components
   involved, how confident it is, and what to do about a problem.
2. **Honest data.** Specifications, prices and benchmarks always show provenance and freshness.
   Unknown values stay visibly unknown.
3. **Fast, pleasant building.** Picking a part, seeing the impact, swapping and comparing should feel
   instant, on desktop and on mobile.
4. **Shareable and durable builds.** Builds can be saved, revised, duplicated, compared, shared and
   exported.
5. **Regional pricing.** Bangladesh (BDT) is a first-class market from the start, with more regions
   added through configuration, not code.

### Non-goals (for now)

- Selling hardware or processing payments.
- Scraping retailer websites without permission.
- Generating benchmark numbers without measured data behind them.

## 3. Personas

| Persona                | Needs                                        | Implications                                         |
| ---------------------- | -------------------------------------------- | ---------------------------------------------------- |
| First-time builder     | Guidance, plain language, "is this OK?"      | Clear verdict, guided slots, explanations, profiles  |
| Gamer / enthusiast     | Performance per price, upgrades, dense specs | Filters, comparisons, power and upgrade analysis     |
| Workstation buyer      | Memory capacity, ECC, lanes, multi-GPU       | Deep motherboard and lane modeling, exportable specs |
| System integrator      | Repeatable validation, many builds           | Revisions, duplication, bulk export, an API          |
| Catalog editor / admin | Efficient, safe data maintenance             | Import, verification workflow, audit trail           |

## 4. Feature inventory

Priority: **P0** critical correctness/integrity · **P1** essential · **P2** significant
usability/operations · **P3** advanced. Status: ✅ implemented & tested · 🟡 partial · ⬜ not started.
The roadmap holds the authoritative status. This table is updated at each milestone.

### A. Build configuration

| Feature                                                                                                                     | Priority | Status                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------- |
| Slots for CPU, cooler, motherboard, memory, GPU, storage, case, PSU, fans, OS, monitor, keyboard, mouse, audio, accessories | P1       | ✅                                                                                          |
| Multiple instances (memory kits, storage, GPUs, fans, monitors) with quantities                                             | P1       | ✅                                                                                          |
| Add / remove / replace components                                                                                           | P1       | ✅                                                                                          |
| Category-specific picker with search and filters                                                                            | P1       | ✅ (same spec filters as the catalog, per-part compatibility, hide-incompatible, spec sort) |
| Live total price with "N of M items priced" honesty                                                                         | P0       | ✅                                                                                          |
| Completion percentage and missing required components                                                                       | P1       | ✅                                                                                          |
| Anonymous draft persisted locally                                                                                           | P1       | ✅                                                                                          |
| Share draft through URL (no account)                                                                                        | P1       | ✅                                                                                          |
| Save builds without an account (share link + private edit key), revisions, save as new                                      | P1       | ✅                                                                                          |
| Unlisted share pages `/b/<slug>`: re-checked on view, revision history, copy, native share, open a copy                     | P1       | ✅                                                                                          |
| Export (JSON, CSV, Markdown) and print-friendly summary                                                                     | P2       | 🟡 (print view done; exports planned)                                                       |
| Compare 2–4 components side by side (differences, objective "best", provenance)                                             | P1       | ✅                                                                                          |
| Compare multiple builds                                                                                                     | P2       | ⬜                                                                                          |

### B. Compatibility engine

| Feature                                                                                                                | Priority | Status                                                                          |
| ---------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------- |
| Five statuses incl. Unknown; verdict never "compatible" on missing data                                                | P0       | ✅                                                                              |
| Findings with severity, explanation, affected components, evidence, resolution, confidence                             | P0       | ✅                                                                              |
| Rule metadata: id, version, references; engine version stamped on evaluations                                          | P0       | ✅                                                                              |
| CPU ↔ motherboard: socket, CPU family support, BIOS minimum and flashback                                              | P0       | ✅                                                                              |
| Memory: DDR generation, form factor, slots, capacity (board and CPU), speed, ECC/RDIMM, mixed kits                     | P0       | ✅                                                                              |
| GPU: length clearance, slot availability, PCIe generation/lanes, display output without a GPU                          | P0       | ✅                                                                              |
| Cooler: socket support, height clearance, radiator placement, RAM clearance, thermal headroom                          | P0       | ✅                                                                              |
| PSU: capacity vs. estimated load, GPU vendor minimum, connectors (EPS, PCIe 8-pin, 12V-2x6, SATA), form factor, length | P0       | ✅                                                                              |
| Storage: M.2/SATA allocation solver with form factor, interface and lane sharing; drive bays                           | P0       | ✅                                                                              |
| Motherboard ↔ case: form factor, front USB-C/USB 3 headers                                                             | P1       | ✅                                                                              |
| Fans: case mounting positions, header availability                                                                     | P2       | ✅                                                                              |
| OS minimum requirements                                                                                                | P2       | ✅                                                                              |
| Monitor connectivity (GPU outputs ↔ monitor inputs)                                                                    | P2       | ✅                                                                              |
| Admin-tunable rule settings (enable, thresholds) with history                                                          | P1       | 🟡 (engine + `compatibility_rule_settings` table; admin UI and history planned) |
| Standoff layouts, VRM clearance, vertical GPU mounting, RGB ecosystem compatibility                                    | P3       | ⬜                                                                              |

### C. Catalog & data governance

| Feature                                                                                                          | Priority | Status                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| Category and attribute registry (code-defined, mirrored to DB)                                                   | P0       | ✅                                                                                                     |
| Per-attribute provenance, confidence, verification, history                                                      | P0       | ✅ (schema + service)                                                                                  |
| Products with manufacturer, model, line, generation, release date, lifecycle                                     | P1       | ✅                                                                                                     |
| Full-text search, category and manufacturer filters, spec facets, sort                                           | P1       | ✅ (facets with counts and unknown counts, spec sort, data-quality filter; price-range filter planned) |
| Product detail with specification provenance badges                                                              | P1       | ✅                                                                                                     |
| Data completeness score per product                                                                              | P1       | ✅                                                                                                     |
| Admin CRUD, verification workflow, conflict resolution                                                           | P1       | ⬜                                                                                                     |
| CSV/JSON bulk import with validation and duplicate detection                                                     | P1       | 🟡 (JSON seed importer; admin upload planned)                                                          |
| Community-submitted corrections with a source, reviewed before they change anything (never overwrite unreviewed) | P2       | ✅ D-024 (review by CLI; admin screen B-24)                                                            |

### D. Pricing

| Feature                                                            | Priority | Status      |
| ------------------------------------------------------------------ | -------- | ----------- |
| Integer-money model, currencies, regions (BD/BDT first)            | P0       | ✅          |
| Price kinds (live/feed/manual/msrp/estimated) and freshness labels | P0       | ✅          |
| Price observation history (append-only)                            | P1       | ✅ (schema) |
| Visitor chooses a country; shops and currency follow it (D-020)    | P0       | ✅          |
| Shop directory per country with confirmation source and date       | P1       | ✅ (21 BD)  |
| Manual shop prices (import file), per-shop prices on product pages | P1       | ✅          |
| Price entry screen, shop-provided feeds                            | P1       | ⬜          |
| Exchange-rate conversion shown as estimate                         | P2       | ⬜          |
| Price alerts, price-history charts                                 | P2       | ⬜          |

### E. Intelligence

| Feature                                                                          | Priority | Status |
| -------------------------------------------------------------------------------- | -------- | ------ |
| Power estimation with per-component breakdown and basis                          | P0       | ✅     |
| PSU recommendation                                                               | P1       | ✅     |
| Build profiles (budget/1080p/1440p/4K/workstation/…) and recommendation engine   | P1       | ⬜     |
| Benchmark dataset storage with provenance; measured vs modeled                   | P1       | ⬜     |
| Workload-specific limiting-resource analysis                                     | P2       | ⬜     |
| Alternative configurations (best value, quietest, …) and replacement suggestions | P2       | ⬜     |
| AI assistant (pluggable, optional, proposals validated by the engine)            | P3       | ⬜     |

### F. Accounts, community, admin

| Feature                                                                       | Priority                | Status |
| ----------------------------------------------------------------------------- | ----------------------- | ------ |
| ~~Registration, login, sessions~~: not planned, no accounts by design (D-018) | P1                      | —      |
| RBAC for admin/editor tools (scope to be decided without user accounts)       | P0 (when accounts ship) | ⬜     |
| Profiles, preferences, favorites, recently viewed                             | P2                      | ⬜     |
| Account deletion and data export                                              | P1                      | ⬜     |
| Public gallery, ratings, comments, moderation, abuse prevention               | P2                      | ⬜     |
| Admin dashboard: users, catalog, rules, retailers, benchmarks, audit log      | P1                      | ⬜     |

### G. Platform quality

| Feature                                                        | Priority | Status                                                        |
| -------------------------------------------------------------- | -------- | ------------------------------------------------------------- |
| Strict TypeScript, lint boundaries, formatting                 | P0       | ✅                                                            |
| Env validation, structured logging, problem+json errors        | P0       | ✅                                                            |
| Security headers, input validation                             | P0       | ✅                                                            |
| Rate limiting on write and evaluation endpoints                | P1       | ✅ (in-process)                                               |
| Unit and integration tests in CI                               | P0       | 🟡 (suites exist; CI workflow written, not yet run on GitHub) |
| Playwright E2E, accessibility checks                           | P1       | ✅ (22 tests passing locally; CI run pending)                 |
| Dark and light themes, responsive layouts, keyboard navigation | P1       | ✅                                                            |

## 5. Key acceptance criteria (from the brief, refined)

- A user can assemble a complete build, see a verdict, and understand every non-green finding
  without leaving the page.
- If a specification a rule needs is missing, the verdict cannot be "Compatible". The UI states
  which data is missing.
- Totals never silently omit unpriced items, and each price shows its kind and age.
- Any value shown can be traced to a source and a verification state.
- All major workflows are covered by automated tests that run in CI.
