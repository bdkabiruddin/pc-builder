# Contributing

## Workflow

1. Branch from `main` (`feat/…`, `fix/…`, `docs/…`).
2. Make small, independently testable changes.
3. Run `npm run check` (and `npm run test:e2e` for UI changes) before opening a PR.
4. Update the docs that describe what you changed, plus `CHANGELOG.md`. Add a
   `docs/DECISION_LOG.md` entry for any architectural decision.

## Definition of done

A change is done when its business logic, validation and error handling exist, automated tests
cover them, the tests were **run** and passed, and the documentation describes the actual behavior.
A rendering page is not done by itself.

## Conventions

- **Layers:** `src/domain` is pure (no I/O, no framework). `src/server` modules start with
  `import "server-only"`. Components never import `src/server`. ESLint enforces these rules.
- **No business logic in React components.** Components render data and call services/APIs.
- **No hardcoded hardware facts in code.** Product knowledge belongs in data with provenance. Rules
  express generic logic over specifications.
- **Unknown stays unknown.** Never default a missing specification to a value.
- **Money** is integer minor units plus currency. Never use floats for amounts.
- **Validation:** Zod at every trust boundary. Parse, don't coerce.
- **Errors:** throw `AppError` subclasses for expected failures. Let unexpected errors propagate to
  the API wrapper or error boundary (they are logged with a request id).
- **Styling:** semantic tokens only (`bg-surface`, `text-fg-muted`, `text-ok`…). Never build Tailwind
  class names dynamically (use the maps in `components/ui/badge.tsx`).
- **Next.js 16:** read the relevant guide in `node_modules/next/dist/docs/` before using an API
  (see `AGENTS.md`). Under Cache Components, components reading the DB, the time or URL data go
  inside `<Suspense>` and call `await connection()` when they depend on the current time.
- Formatting: Prettier (100 columns). TypeScript strict with `noUncheckedIndexedAccess`. No `any`,
  no `@ts-ignore`.

## Tests

- Domain rules: table-driven tests covering every status, including `unknown` for missing data
  (`tests/factories/components.ts` builds explicit components).
- Server: integration tests on in-memory PGlite with real migrations (`tests/support/db.ts`).
- UI: Playwright flows in `e2e/`. Accessibility checks run on key pages in both themes.

If Playwright's Chromium fails with missing shared libraries, run
`npx playwright install --with-deps chromium` (requires sudo).

## Database changes

Edit `src/server/db/schema.ts`, run `npm run db:generate`, review the generated SQL in `drizzle/`,
and commit both. Never edit applied migrations.

## Commit messages

Imperative mood, with a short summary line (e.g. "Add M.2 lane-sharing planner"). Reference backlog
ids (B-xx) where relevant.
