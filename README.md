# PC Builder

A PC configuration platform built around an **explainable hardware compatibility engine**,
**provenance-tracked specifications** and **honest pricing**.

- 35 versioned compatibility rules: sockets and BIOS support, memory generation/slots/capacity/speed/ECC,
  GPU and cooler clearances, radiator placement, PSU capacity and connectors, an M.2/SATA
  lane-sharing planner, front-panel headers, fans, OS requirements and monitor connectivity.
- Five outcomes (_compatible_, _compatible with limitations_, _requires attention_, _unknown_,
  _incompatible_). **Missing data is never treated as compatible.**
- Every finding shows the specification values it used, where they came from, whether they are
  verified, and what to do.
- Power estimates label each number as spec, vendor-formula derived, or modeled.
- Save and share builds by link, with no account needed. A private edit key lets only you change them, and every save
  is kept as a revision.
- Pick your country (Bangladesh first) to see its shops, each shop's price and stock, and what
  your build costs at each shop (plus the cheapest mix). Prices are collected from shops' public
  pages every few hours, politely and transparently ([how](docs/PRICE_COLLECTION.md)), carry their
  kind and age, and totals never count a missing price as zero.
- Product names are the manufacturers' official names, never shop listing titles. Products link
  to their official page and show the official photo. New models are found on manufacturers'
  sites and added automatically ([how](docs/OFFICIAL_PAGES.md)).
- **Open data:** the catalog is downloadable as JSON (with a source for every value) or CSV under
  CC BY-SA 4.0. Anyone can suggest a correction from a product page with a source link, no account
  needed; a person checks the source before anything changes ([how](docs/OPEN_DATA.md)).

> **Data status:** the bundled catalog is a curated seed of real products whose specifications are
> **unverified** and deliberately incomplete. See [docs/DECISION_LOG.md](docs/DECISION_LOG.md) D-010.

## Quick start

Requires Node.js ≥ 22.12. No database server is needed: development uses embedded PostgreSQL
(PGlite).

```bash
npm install
npm run db:setup      # migrate + seed .data/pglite
npm run dev           # http://localhost:3000
```

| Command                                          | What it does                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `npm run dev` / `build` / `start`                | Next.js dev server / production build / production server                      |
| `npm test`                                       | Unit + integration tests (Vitest, in-memory PostgreSQL)                        |
| `npm run test:postgres`                          | Integration suite + seed idempotency on a throwaway real PostgreSQL 17 server  |
| `npm run test:e2e`                               | Playwright end-to-end + axe accessibility tests (run `npm run build` first)    |
| `npm run typecheck` / `lint` / `format`          | Static checks                                                                  |
| `npm run check`                                  | Everything CI's quality job runs                                               |
| `npm run db:migrate` / `db:seed` / `db:generate` | Apply migrations / import seed data / generate a migration from schema changes |

## Tech stack

Next.js 16 (App Router, Cache Components, React 19) · TypeScript (strict) · Tailwind CSS 4 ·
Zod 4 · Drizzle ORM · PostgreSQL / PGlite · pino · Vitest · Playwright + axe.

## Project layout

```
src/domain/      pure TypeScript: hardware registry, compatibility engine, power, build, pricing
src/server/      config, logging, errors, DB schema/client, catalog/pricing/build services, HTTP helpers
src/app/         pages and /api/v1 route handlers
src/components/  UI primitives and feature components
src/lib/         client-safe shared code (API contracts, share-link codec)
data/            open data (CC BY-SA 4.0, see data/README.md); data/seed/ is the curated dataset
drizzle/         SQL migrations
tests/, e2e/     integration and end-to-end tests
docs/            documentation (start with PROJECT_OVERVIEW.md)
```

## Documentation

Start with [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md). Then read
[ARCHITECTURE](docs/ARCHITECTURE.md), [COMPATIBILITY_ENGINE](docs/COMPATIBILITY_ENGINE.md),
[HARDWARE_DATA_MODEL](docs/HARDWARE_DATA_MODEL.md),
[DEVELOPMENT_ROADMAP](docs/DEVELOPMENT_ROADMAP.md) and [CONTRIBUTING](CONTRIBUTING.md).

## License

- Code: [MIT](LICENSE).
- Data in `data/` and the site's open data downloads: [CC BY-SA 4.0](data/LICENSE). Credit
  "PC Builder contributors". Manufacturer photos and shop prices are not included.

## Contributing data

Suggest a correction on any product page, open a "Data correction" issue, or send a pull request
that edits `data/` (see [data/README.md](data/README.md)). Contributions are published under
CC BY-SA 4.0.
