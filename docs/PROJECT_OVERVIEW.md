# Project Overview

**Working name:** PC Builder (repository `pc-builder`)
**License:** MIT
**Status:** Phase 1 (discovery & architecture) complete; Phase 2–4 foundations in progress. See
[DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) for the live status of every module.

## 1. Vision

A PC configuration platform that a hardware enthusiast would trust. It is more than a parts list
with a price total:

- Every compatibility verdict can be **explained**. It names the components and specifications
  involved, the rule (and rule version) that produced it, the evidence it rests on, and how
  confident the platform is.
- **Unknown stays unknown.** A build is never shown as compatible because a specification was missing.
- **Nothing is invented.** Specifications, prices and benchmarks carry provenance. Measured, manual,
  estimated and modeled values are labeled differently everywhere they appear.
- Deterministic engineering logic (the compatibility engine, power model and pricing) is the source
  of truth. AI features are optional helpers that propose builds, and those proposals must pass the
  same validation as everything else.

Target users range from first-time builders (who need guidance and plain-language explanations) to
system integrators and workstation buyers (who need dense specifications, exportable build sheets
and repeatable validation).

## 2. Initial repository assessment (2026-12-13)

| Item                         | Finding                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| Existing code                | None. The repository held only `LICENSE` (MIT).                                     |
| Existing database/migrations | None                                                                                |
| Conventions / standards      | None. Established from scratch (see [CONTRIBUTING.md](../CONTRIBUTING.md))          |
| Documentation                | None. This documentation set is new.                                                |
| Local tooling available      | Node.js 22, npm 10, git. **No Docker, no PostgreSQL, no Redis** on the dev machine. |

Consequences:

- There is no technical debt to manage and no existing functionality to preserve.
- Because neither Docker nor a local PostgreSQL server exists, the persistence layer must run
  against **embedded PostgreSQL (PGlite)** for development and tests, and against a real
  PostgreSQL server in staging/production. This is a first-class design constraint, not a hack.
  Both run the same SQL migrations (see [DECISION_LOG.md](./DECISION_LOG.md) D-004).

## 3. Where we challenge the brief

The brief explicitly asks for pushback. These are the points where following it literally would
hurt the product:

1. **"Do not build an MVP" vs. sequencing.** We agree a throwaway demo is not useful. Building all
   27 pages before the engines work would be worse, though. Work proceeds as **vertical slices
   on production-grade foundations**. The compatibility engine, data model and catalog come first
   because every other feature depends on their correctness. A page ships only when its business
   logic, validation and tests are real.

2. **Hardware data is the real bottleneck, not code.** Checks such as BIOS minimum versions, M.2
   lane sharing, standoff layouts or radiator clearance per mounting position are only as good as
   the data behind them. That data comes from manufacturer manuals, often only as PDFs. The engine
   supports all of these checks, but we invest just as much in **data governance**: provenance,
   verification workflow, conflict handling and completeness metrics. Until a product's data is
   verified, the UI says so.

3. **FPS estimates without licensed benchmark data would be fabricated.** We will not ship a
   "modeled FPS" number derived from guesswork. The performance module stores **measured benchmark
   results with full provenance** (source, configuration, date). Estimates appear only where a
   documented, reproducible model and enough measured data exist, and they are labeled as modeled.
   Until benchmark datasets are imported, the UI shows "no benchmark data" instead of a number.

4. **Bangladesh pricing has no public retailer APIs.** Large BD retailers do not publish open
   pricing APIs. By the product owner's decision (D-022), prices and stock are collected from
   shops' public product pages on a schedule, under strict rules (robots.txt, sitemaps only,
   slow and identified, never around blocks), alongside manual entry and shop feeds. Each price
   shows its kind (live / feed / from shop page / manual / MSRP / estimated) and its age. See
   [PRICE_COLLECTION.md](./PRICE_COLLECTION.md).

5. **Redis on day one adds operations without benefit.** At this scale PostgreSQL covers caching
   (Next.js cache plus materialized projections), job queues (pg-boss when needed) and rate limiting.
   Redis is deferred until horizontal scaling or measured load justifies it. The cache and
   rate-limit ports are abstracted so we can swap in Redis without touching callers (D-006).

6. **Peripherals are low-value for compatibility.** Keyboards, mice and audio barely interact with
   other components. They are supported as optional build slots with light specifications. Monitors
   get real checks (display connectivity and bandwidth).

7. **"Bottleneck percentage" calculators are misleading.** Bottleneck analysis is per workload and
   per resolution, rests on benchmark data, and explains _which_ resource limits _which_ workload.
   There is no single universal "CPU bottleneck: 23%" number.

8. **Community data must never overwrite official specifications.** Community submissions become
   _candidate_ specification values with their own provenance. A reviewer must promote them, and
   they never silently replace a selected value (see [HARDWARE_DATA_MODEL.md](./HARDWARE_DATA_MODEL.md)).

## 4. Additions beyond the brief

- **Specification provenance per attribute**, not just per product. Every value has a source,
  confidence, verification state and history.
- **Data completeness score** per product, computed from the attributes the compatibility engine
  needs for that category. Admins can see which products block "fully verified" verdicts.
- **Engine versioning on every evaluation**, so a saved or shared build can show which rule versions
  produced its verdict, and so verdict changes can be audited.
- **Shareable draft links without an account.** The build is encoded in the URL, so anonymous users
  can share a draft before deciding to register.
- **M.2 / SATA allocation solver.** Instead of a flat "number of M.2 slots ≥ number of NVMe drives"
  check, the engine searches for a drive-to-slot assignment that respects form factor, interface
  and lane-sharing (disabled ports), and explains the assignment it found.
- **Problem+JSON API errors** (RFC 9457) and a versioned public API (`/api/v1`) from the start.

## 5. Documentation map

| Document                                                           | Purpose                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------- |
| [ORIGINAL_SPECIFICATION.md](./ORIGINAL_SPECIFICATION.md)           | The verbatim brief                                            |
| [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md)               | PRD and complete feature inventory with priorities and status |
| [ARCHITECTURE.md](./ARCHITECTURE.md)                               | Technical architecture, layers, module boundaries             |
| [DOMAIN_MODEL.md](./DOMAIN_MODEL.md)                               | Domain concepts and invariants                                |
| [HARDWARE_DATA_MODEL.md](./HARDWARE_DATA_MODEL.md)                 | Categories, attribute registry, provenance                    |
| [COMPATIBILITY_ENGINE.md](./COMPATIBILITY_ENGINE.md)               | Rule engine design and rule catalogue                         |
| [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)                         | Tables, constraints, indexes, migrations                      |
| [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)                     | HTTP API reference                                            |
| [AUTHENTICATION_AND_SECURITY.md](./AUTHENTICATION_AND_SECURITY.md) | Auth, RBAC, security controls                                 |
| [UI_UX_GUIDELINES.md](./UI_UX_GUIDELINES.md)                       | Design system and interaction rules                           |
| [TESTING_STRATEGY.md](./TESTING_STRATEGY.md)                       | Test pyramid and what is covered                              |
| [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)                       | How to deploy                                                 |
| [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md)             | Configuration reference                                       |
| [ADMIN_GUIDE.md](./ADMIN_GUIDE.md)                                 | Operating the catalog and data workflows                      |
| [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)                 | Phases, status and the prioritized backlog                    |
| [RISK_ASSESSMENT.md](./RISK_ASSESSMENT.md)                         | Risks and mitigations                                         |
| [DECISION_LOG.md](./DECISION_LOG.md)                               | Architecture decision records                                 |
| [../CONTRIBUTING.md](../CONTRIBUTING.md)                           | Workflow, conventions, quality gates                          |
| [../CHANGELOG.md](../CHANGELOG.md)                                 | Notable changes                                               |
