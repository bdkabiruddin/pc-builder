<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->


## Project guide for agents

Read `docs/PROJECT_OVERVIEW.md` first, then `docs/ARCHITECTURE.md` and `docs/DEVELOPMENT_ROADMAP.md`
(authoritative status and backlog). The original brief is `docs/ORIGINAL_SPECIFICATION.md`.

Non-negotiable rules:

- `src/domain` is pure TypeScript (no I/O, no framework imports). `src/server/**` starts with
  `import "server-only"`. Components never import `src/server`. ESLint enforces this.
- Never fabricate hardware specifications, prices or benchmarks. A missing value stays unknown,
  and rules must return `unknown` (never `compatible`) when required data is missing.
- Hardware facts live in data with provenance (`spec_values`), never hardcoded in rules.
- Money is integer minor units plus an ISO currency.
- Done means tested: run `npm run check` (typecheck, lint, format, unit/integration, build) and
  `npm run test:e2e` for UI work. Report real results.
- Record architectural decisions in `docs/DECISION_LOG.md`, and keep docs describing the actual
  implementation.
- Commit or push only when the user asks.

Local setup: `npm install && npm run db:setup && npm run dev` (embedded PGlite, no services needed).
