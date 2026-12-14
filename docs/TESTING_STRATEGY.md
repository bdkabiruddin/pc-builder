# Testing Strategy

> "Done" means the business logic, validation and error handling exist and are covered by automated
> tests that were actually run. A page that renders is not done.

## Layers

| Layer         | Tool                                                                                                     | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Location                         | Runs in                                                     |
| ------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------- |
| Unit          | Vitest                                                                                                   | Pure domain: every compatibility rule (pass, fail, limitation, unknown paths), power model, slot/completion logic, money math, price freshness, attribute validation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `src/**/*.test.ts`               | `npm test`                                                  |
| Integration   | Vitest + PGlite (in-memory PostgreSQL)                                                                   | Migrations apply cleanly, repositories, spec projection maintenance, seed import, catalog search, build evaluation service, HTTP route handlers invoked as functions, price collection end to end against a local fake shop (robots.txt, sitemaps, discovery, history, held prices, broken and gone pages, rate-limit block, lease), catalog sync against a local fake manufacturer site (linking, family pages, drafts with official names, held names, auto-publish), community corrections (`tests/integration/contributions.test.ts`: queue, refusals, accept/reject, verification from the source host, history, re-imports keeping corrections, part-number corrections, open dataset and CSV) | `tests/integration/**/*.test.ts` | `npm test`                                                  |
| End-to-end    | Playwright (Chromium)                                                                                    | Full build via picker, incompatibility + recovery by replacing, quantities + persistence, share links (valid and malformed), catalog search → builder, product provenance, not-found, saved builds, countries and shops, prices by store (`e2e/store-prices.spec.ts`, with test-only shops from `scripts/e2e-fixtures.ts`), phone layout (`e2e/mobile.spec.ts`: overflow, 16 px fields, tab bar, filter sheet, builder status bar, picker, compare, axe), suggesting a correction and the open data page and downloads (`e2e/open-data.spec.ts`). Planned: admin import.                                                                                                                             | `e2e/`                           | `npm run test:e2e`                                          |
| Static        | TypeScript strict, ESLint (with layer boundaries), Prettier                                              | Whole repo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | –                                | `npm run typecheck`, `npm run lint`, `npm run format:check` |
| Accessibility | axe-core via Playwright (Chromium)                                                                       | 11 key pages (including open data and the suggestion form) × light/dark, WCAG 2.1 A/AA, fails on serious/critical violations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `e2e/accessibility.spec.ts`      | CI                                                          |
| Migration     | Integration suite runs all migrations from zero on every run. CI also runs them against real PostgreSQL. | –                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | –                                | CI                                                          |

## Principles

1. **Test the rule, not the plumbing.** Each compatibility rule has table-driven tests covering every
   status it can return, including `UNKNOWN` when each required specification is missing.
2. **Builders, not fixtures.** Tests build components with small factory helpers
   (`tests/factories`) that make every specification explicit. Hidden fixture state is avoided.
3. **No mocks for the database.** Integration tests use a fresh in-memory PGlite per test file with
   migrations applied. That is fast (milliseconds per test) and runs real SQL.
4. **Deterministic.** No network, no clock dependence (time is injected), no random ids in
   assertions.
5. **Failing tests block merges.** CI runs typecheck, lint, format check, unit, integration and build.

## Commands

```bash
npm test              # unit + integration (Vitest)
npm run test:watch    # watch mode
npm run test:coverage # coverage report (v8)
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
npm run check         # everything CI runs, in order
```

## Coverage targets

- `src/domain/**`: ≥ 90% lines and branches (the engine is the product).
- `src/server/**`: ≥ 75% lines, with every repository method exercised.
- UI components: covered by E2E flows rather than snapshot tests.

The current measured numbers are recorded in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) at
each milestone. They are never estimated.

## Running against real PostgreSQL

`npm run test:postgres` starts a throwaway PostgreSQL 17 server (`embedded-postgres`), checks
migrations and seed idempotency, then runs `tests/integration` with `TEST_DATABASE_URL` set. In
that mode `createTestDatabase()` gives every test file its own database on that server and drops
it afterwards. The same suite therefore runs on PGlite (`npm test`) and on PostgreSQL. First run on
2026-12-13: 50/50 passed on PostgreSQL 17.12, and the seed was idempotent.

## Running end-to-end tests

`npm run test:e2e` builds nothing by itself: run `npm run build` first. Playwright then migrates and
seeds `.data/e2e` and serves the production build on port 3210 (`playwright.config.ts`). Chromium
needs system libraries: `npx playwright install --with-deps chromium`. On machines without sudo,
the missing `.deb` libraries can be unpacked locally and exposed via `LD_LIBRARY_PATH`, which is
how the first local run was done.

## Measured results

See the latest milestone entry in [../CHANGELOG.md](../CHANGELOG.md).
