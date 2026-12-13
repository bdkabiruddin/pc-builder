# Compatibility Engine

Source: `src/domain/compatibility/`. The engine is pure TypeScript with no I/O, so the same code
validates user builds, imports and, later, AI proposals. Engine version: `ENGINE_VERSION` in
`engine.ts` (currently **1.1.0**).

## 1. Contract

```ts
evaluateCompatibility(build: BuildSnapshot, options?: { rules?, settings?, powerModel? })
  → { report: CompatibilityReport, power: PowerEstimate }
```

- **Input:** a `BuildSnapshot`, i.e. a list of `BuildComponent` (`itemId`, `quantity`, `product`).
  Each `product` is a `ComponentSnapshot` with a `SpecSheet` (see
  [HARDWARE_DATA_MODEL.md](./HARDWARE_DATA_MODEL.md)).
- **Output:** a `CompatibilityReport` containing:
  - `verdict`: `empty | compatible | limited | attention | unverified | incompatible`
  - `findings[]`, sorted worst first (status, then severity, then rule id)
  - `counts` per status, and `minorUnknowns` (unknown results on minor/info checks)
  - `rulesEvaluated` (id + version), `rulesNotApplicable`, `rulesDisabled`
  - `errors[]`: rules that threw. Each also produces an `unknown` finding, so a bug never yields a
    silent "compatible".
  - `engineVersion`, `powerModelVersion`, `confidence`

### Finding

| Field                                 | Meaning                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `ruleId`, `ruleVersion`, `group`      | Which rule produced it                                                                    |
| `status`                              | `compatible`, `limited`, `attention`, `unknown`, `incompatible`                           |
| `severity`                            | `critical`, `major`, `minor`, `info`: the rule default, or the admin override             |
| `title`, `explanation`, `resolution?` | Human-readable outcome and what to do                                                     |
| `affected[]`                          | Component references (`itemId`, `productId`, `category`, `name`)                          |
| `evidence[]`                          | Every specification used: value, formatted display, confidence, verification, source kind |
| `missing[]`                           | Specifications that were required but unknown                                             |
| `confidence`                          | Weakest effective confidence among the evidence. Always `low` for unknown results.        |
| `references[]`                        | Normative documents (ATX, PCIe CEM, JEDEC, M.2, vendor docs)                              |

## 2. Verdict derivation (`deriveVerdict`)

1. No components → `empty`
2. Any `incompatible` → `incompatible`
3. Any `unknown` on a **critical or major** rule → `unverified` ("Not fully verified")
4. Any `attention` → `attention`
5. Any `limited` → `limited`
6. Otherwise → `compatible`

So a build can be "Compatible" only if every applicable critical/major rule ran on known data.
Unknown minor checks are disclosed through `minorUnknowns` and do not block the verdict.

## 3. Unknown handling (D-008)

Rules read specifications with `ctx.read({...})`. If any requested attribute is missing, the
result is `known: false` with the full `missing` list, and the rule returns `ctx.unknown(...)`.
A rule may still report a _known_ violation even when another value is missing. For example,
`memory.capacity` reports `incompatible` if the board limit is exceeded, even when the CPU limit is
unknown.

**Optional-constraint attributes** (such as `motherboard.max_cpu_tdp_w`, `case.gpu_max_height_mm`
and `motherboard.memory_max_speed_mts`) only exist when a manufacturer publishes such a limit.
Their absence means "no published constraint", and the check is skipped (listed in
`rulesNotApplicable`).

Confidence capping (`effectiveConfidence`): unverified data is capped at **medium**; disputed,
community and estimated data at **low**.

## 4. Rule anatomy

```ts
export const cpuSocketRule = defineRule({
  id: "cpu.socket",            // stable, never reused
  version: 1,                  // bump when logic or wording changes meaningfully
  group: "cpu-motherboard",
  title: "...", description: "...",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},                // tunable numeric params, e.g. { tightMarginMm: 10 }
  evaluate(ctx) {
    const cpu = ctx.one("cpu"); const board = ctx.one("motherboard");
    if (!cpu || !board) return null;                       // not applicable
    const r = ctx.read({ a: [cpu, "cpu.socket"], b: [board, "motherboard.socket"] });
    if (!r.known) return ctx.unknown("CPU socket compatibility unverified", [cpu, board], r);
    return ctx.outcome({ status: r.values.a === r.values.b ? "compatible" : "incompatible", ... });
  },
});
```

Rules contain **no product-specific knowledge**. Facts such as "this board supports Ryzen 9000 from
BIOS 1.2.0.0" live in the data (`motherboard.cpu_support`), never in code.

### Adding a rule

1. Add attributes to the registry if needed (see HARDWARE_DATA_MODEL.md §3).
2. Create the rule in `rules/<group>.ts` and register it in `rules/index.ts`.
3. Write tests for **every** status the rule can return, including `unknown` for each missing
   attribute (`rules/<group>.test.ts`).
4. Bump `ENGINE_VERSION` (minor), update this document and CHANGELOG.md.

## 5. Settings (administrator overrides)

`RuleSettings` (`Record<ruleId, { enabled?, severity?, params? }>`) is loaded from the
`compatibility_rule_settings` table by `loadRuleSettings()` on every evaluation. An empty table
means engine defaults. Overrides can disable a rule (kill switch), change its severity, or tune
parameters (e.g. `gpu.case-length.tightMarginMm`). The admin UI for editing them is planned (B-06).

## 6. Shared computations

- **Power estimate** (`src/domain/power/power.ts`) is computed once per evaluation and exposed as
  `ctx.power`. See [§8](#8-power-model).
- **Expansion plan** (`expansion-planner.ts`) is computed once and exposed as `ctx.expansion`. It
  places GPUs in x16-length slots (board order, first slot is primary) and searches drive-to-M.2-slot
  assignments. The search space is all injective assignments, with a 200 000-node budget. Plans are
  ranked lexicographically by:
  1. conflicts (a used resource disabled by another used slot)
  2. unplaced M.2 drives
  3. SATA port shortfall (ports disabled by lane sharing)
  4. GPU lane loss (`reduces` entries)
  5. drive link performance (gen × lanes)
  6. undocumented sharing

  Lane-sharing data comes from `M2Slot.disables` / `reduces` / `disablesInSataMode`. A missing
  `disables` means the sharing is _undocumented_, and the storage rule reports it as unknown
  rather than assuming no sharing.

## 7. Rule catalogue (generated from `DEFAULT_RULES`)

| Rule id                        | Ver | Group           | Severity | Check                                                                                                                                                                                                                                                     |
| ------------------------------ | --- | --------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cpu.socket`                   | 1   | cpu-motherboard | critical | CPU socket matches motherboard. The CPU package must physically match the motherboard socket.                                                                                                                                                             |
| `cpu.board-support`            | 1   | cpu-motherboard | critical | Motherboard supports this CPU family and BIOS. A matching socket is not enough: the CPU family must be on the board's support list, and some families need a minimum BIOS version.                                                                        |
| `cpu.board-power-limit`        | 1   | cpu-motherboard | major    | CPU within the board's published power limit. Some boards (often compact or entry-level) publish a maximum supported CPU TDP. Only evaluated when the manufacturer publishes such a limit.                                                                |
| `memory.type`                  | 1   | memory          | critical | Memory generation supported by motherboard and CPU. DDR generations are keyed differently and electrically incompatible; the CPU's memory controller must also support the generation.                                                                    |
| `memory.form-factor`           | 1   | memory          | critical | Memory module form factor matches the board. Desktop DIMM, laptop SO-DIMM and CAMM2 modules are not interchangeable.                                                                                                                                      |
| `memory.slots`                 | 1   | memory          | critical | Enough memory slots. The total number of modules across all kits must not exceed the board's memory slots.                                                                                                                                                |
| `memory.capacity`              | 1   | memory          | major    | Total memory within board and CPU limits. Total installed memory must not exceed the maximum supported by the motherboard or the CPU memory controller.                                                                                                   |
| `memory.speed`                 | 1   | memory          | minor    | Memory speed vs. platform support. Kits rated above the CPU's official memory speed rely on XMP/EXPO overclocking profiles; above the board's listed maximum they will likely run slower than rated.                                                      |
| `memory.ecc-registered`        | 1   | memory          | major    | ECC and registered memory support. Registered (RDIMM) modules need a board that supports them; ECC only functions when both board and CPU support it.                                                                                                     |
| `memory.population`            | 1   | memory          | minor    | Memory channel population and kit mixing. Fewer modules than memory channels halves bandwidth; mixing separately purchased kits is not validated by memory vendors.                                                                                       |
| `memory.profile`               | 1   | memory          | info     | Overclocking profile matches platform. EXPO-only kits generally cannot load their profile on Intel platforms; timings must then be set manually.                                                                                                          |
| `cooler.socket`                | 2   | cooling         | critical | Cooler supports the CPU socket. The cooler must list the socket. If it lists a socket with the same cooler mounting (AM4/AM5, LGA1700/LGA1851, LGA1151/LGA1200, per the platform vendors), the result is _requires attention_ rather than _incompatible_. |
| `cooler.case-height`           | 1   | cooling         | critical | Air cooler fits the case (height). An air cooler's height must not exceed the case's CPU cooler clearance. Params: `tightMarginMm`=3.                                                                                                                     |
| `cooler.radiator-fit`          | 1   | cooling         | critical | Liquid cooler radiator has a mounting position. The case must support the radiator size in at least one mounting position.                                                                                                                                |
| `cooler.ram-clearance`         | 1   | cooling         | minor    | Air cooler clears memory modules. Tall memory heat spreaders can collide with an air cooler's heatsink or fan overhang.                                                                                                                                   |
| `cooler.thermal-capacity`      | 1   | cooling         | minor    | Cooler thermal rating vs. CPU power. Compares the vendor's thermal rating with the CPU's maximum package power. Vendor ratings are not standardized, so this is advisory.                                                                                 |
| `gpu.case-length`              | 1   | gpu             | critical | Graphics card fits the case (length). Card length must not exceed the case's maximum GPU length. Very small margins are flagged because cables and front fans/radiators reduce usable space. Params: `tightMarginMm`=10.                                  |
| `gpu.case-slots`               | 1   | gpu             | major    | Graphics card thickness vs. case expansion slots. A card occupying N slots needs at least N expansion slot openings; height is checked when the case publishes a limit.                                                                                   |
| `gpu.board-slot`               | 1   | gpu             | major    | PCIe slot available for each graphics card. Each card needs a x16-length slot. The effective link (generation × lanes) is the minimum of card, slot and CPU, after lane sharing with M.2 drives.                                                          |
| `display.output`               | 1   | display         | critical | System has a display output. Without a graphics card, the CPU must have integrated graphics and the motherboard must have video outputs.                                                                                                                  |
| `psu.capacity`                 | 1   | power           | critical | Power supply capacity vs. estimated load. The PSU must cover the estimated sustained load; below the recommended capacity (load × headroom) there is little margin for transients, ageing and upgrades.                                                   |
| `psu.gpu-recommendation`       | 1   | power           | major    | PSU meets the graphics card vendor's recommendation. GPU vendors publish a minimum PSU size for a typical system with that card.                                                                                                                          |
| `psu.gpu-connectors`           | 1   | power           | critical | PSU has the graphics card power connectors. Counts PCIe 8-pin (6+2) and 12V-2x6 connectors required by all cards against the PSU's inventory. A 12V-2x6 input can be fed by the card's included 8-pin adapter. Params: `wattsPerEightPin`=150.            |
| `psu.cpu-connectors`           | 1   | power           | critical | PSU has the CPU (EPS) power connectors. Boards need at least one EPS 8-pin connection; additional EPS inputs add headroom for high-power CPUs and overclocking.                                                                                           |
| `psu.sata-connectors`          | 1   | power           | minor    | Enough SATA power connectors. Each 2.5"/3.5" drive needs a SATA power connector.                                                                                                                                                                          |
| `psu.case-fit`                 | 1   | power           | critical | Power supply fits the case. The PSU form factor must be supported by the case, and its length must fit the PSU bay.                                                                                                                                       |
| `storage.m2-allocation`        | 1   | storage         | critical | M.2 drives have compatible slots. Finds a slot for every M.2 drive that matches its length and interface (NVMe/SATA), taking lane sharing (disabled ports and slots) into account.                                                                        |
| `storage.sata-ports`           | 1   | storage         | major    | Enough SATA ports for SATA drives. Counts SATA ports left after lane sharing with populated M.2 slots.                                                                                                                                                    |
| `storage.drive-bays`           | 1   | storage         | major    | Case has mounting positions for 2.5"/3.5" drives. 3.5" drives need 3.5" bays; 2.5" drives can use 2.5" mounts or spare 3.5" bays.                                                                                                                         |
| `case.motherboard-form-factor` | 1   | case            | critical | Case supports the motherboard. The case must accept the board's form factor; rear-connector (BTF) boards need a case with matching cut-outs.                                                                                                              |
| `case.front-io-headers`        | 1   | case            | minor    | Front-panel USB ports have motherboard headers. A front USB-C port needs a USB-C (key-A) header; front USB 3 Type-A ports need a 19-pin USB 3 header.                                                                                                     |
| `fans.mounts`                  | 1   | case            | minor    | Case has room for all fans. Included and additional case fans must not exceed the case's fan mounting positions.                                                                                                                                          |
| `fans.headers`                 | 1   | case            | minor    | Enough fan headers. Added case fans, cooler fans and a liquid-cooler pump each need a motherboard fan header, unless a hub or splitter is used.                                                                                                           |
| `os.requirements`              | 1   | software        | major    | Hardware meets the operating system's minimum requirements. Checks CPU architecture, total memory and total storage against the OS minimums.                                                                                                              |
| `monitor.connectivity`         | 1   | display         | major    | Monitors can be connected. Each monitor needs an input type that matches an available graphics output, and there must be enough outputs for all monitors.                                                                                                 |

### Platform reference data used by rules

`COOLER_MOUNT_FAMILIES` (`src/domain/hardware/values.ts`) records sockets that share cooler mounting
according to AMD and Intel. It is platform-level reference data, not product data. It can only soften
a mismatch to "requires attention" ("confirm with the manufacturer"); it never makes a pair
compatible on its own.

### Per-part status (`item-status.ts`)

`statusForItem(findings, itemId)` gives the worst blocking status involving a line item. It drives
the per-part badges in the builder and the candidate status in the picker. In the picker, the
`interactionsOnly` option ignores findings about the candidate alone, such as a CPU without
graphics when no GPU is chosen yet.

## 8. Power model

`POWER_MODEL` (version `2026.12-1`, in `src/domain/power/power.ts`):

| Component                             | Basis                                      | Value                        |
| ------------------------------------- | ------------------------------------------ | ---------------------------- |
| CPU                                   | spec: `cpu.max_power_w` (PPT / PL2)        | per product                  |
| CPU (AMD AM4/AM5, no max power)       | derived: TDP × 1.35 (AMD's PPT definition) | per product                  |
| CPU (other, no max power)             | **unknown**: never guessed                 | –                            |
| GPU                                   | spec: `gpu.board_power_w` × quantity       | per product                  |
| Motherboard                           | modeled                                    | 40 W                         |
| Memory module                         | modeled                                    | DDR3 3 W, DDR4 4 W, DDR5 6 W |
| NVMe / PCIe 5.0 NVMe / SATA SSD / HDD | modeled                                    | 7 / 11 / 4 / 9 W             |
| Fan / pump                            | modeled                                    | 3 W / 5 W                    |
| USB peripherals allowance             | modeled                                    | 10 W                         |

`recommendedPsuW = ceil(sustained × 1.25 / 50) × 50`. If any line is unknown, `sustainedW` and
`recommendedPsuW` are `null` and `psu.capacity` reports unknown. The estimate's confidence is the
weakest line's confidence; modeled lines are `medium`.

## 9. Not yet checked (backlog)

- Radiator thickness vs. fan/RAM/VRM clearance; top-mount radiator vs. tall memory
- Motherboard standoff layouts, VRM heatsink clearance, vertical GPU mounting
- Display link bandwidth (resolution × refresh × bit depth vs. DP/HDMI version, DSC) (B-12)
- RGB ecosystem and fan-controller compatibility
- OS supported-CPU lists (e.g. Windows 11), TPM presence
