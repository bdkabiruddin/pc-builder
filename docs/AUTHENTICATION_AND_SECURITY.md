# Authentication & Security

## Current state (honest summary)

| Area                     | Status                                                                                                                                                                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts, sessions, RBAC | **Not implemented yet** (Phase 2b, D-012). There are no user accounts, so no personal data is stored.                                                                                                                                                                       |
| Anonymous drafts         | Stored only in the browser (`localStorage`) or encoded in share links. Nothing is stored server-side.                                                                                                                                                                       |
| Correction suggestions   | Anonymous, no personal data stored (no name, email or IP). Reviewed before anything changes (D-024). Plain text only; links limited to http(s); hidden-field bot trap; duplicate detection; per-client limits per minute and per day; pending queue capped (503 when full). |
| Input validation         | ✅ Zod at every boundary (HTTP bodies and queries, env, imports, spec values, share links)                                                                                                                                                                                  |
| Output encoding / XSS    | ✅ React escapes all output. The only `dangerouslySetInnerHTML` is the static theme script. No user HTML is ever rendered.                                                                                                                                                  |
| SQL injection            | ✅ All queries are parameterized through Drizzle. Full-text input is reduced to letters/digits before `to_tsquery`.                                                                                                                                                         |
| Security headers         | ✅ CSP, X-Content-Type-Options, Referrer-Policy, X-Frame-Options DENY, Permissions-Policy; COOP and HSTS on HTTPS production builds (not on `HTTPS_ONLY=false` previews or in development) (`next.config.ts`)                                                               |
| Rate limiting            | ✅ Per-client fixed window on search, evaluation, saving, open data downloads and suggestions (suggestions also per day) (in-process; Redis-backed version needed for multi-instance, D-006)                                                                                |
| Error handling           | ✅ Internal errors are logged with a request id and returned as generic 500s. No stack traces or SQL in responses.                                                                                                                                                          |
| Logging                  | ✅ Structured JSON (pino) with redaction of password/token/cookie/authorization fields                                                                                                                                                                                      |
| Secrets                  | ✅ Only via environment variables. `.env*` is git-ignored except `.env.example`. Config is validated at startup.                                                                                                                                                            |
| Request size limits      | ✅ JSON bodies ≤ 64 KiB; build ≤ 64 items; share links ≤ 8 KiB                                                                                                                                                                                                              |
| Dependency audit         | `npm audit`: 4 moderate advisories, all in dev-only `drizzle-kit` → `@esbuild-kit` (esbuild dev-server issue). Not shipped to production. Re-check when drizzle-kit updates.                                                                                                |

## Content Security Policy

`default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' blob: data: https:; font-src 'self'; connect-src 'self'; object-src 'none';
base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`

`img-src https:` lets product photos load from manufacturers' sites (D-023). Images cannot run
code, and they are requested without a referrer.

`'unsafe-inline'` for scripts is needed by Next.js' inline bootstrap and the no-flash theme script
while pages stay statically prerendered. **Phase 8:** move to nonce- or hash-based CSP (Next.js
supports nonces via `proxy.ts` at the cost of dynamic rendering, or experimental SRI). Development
adds `'unsafe-eval'` for React's debugging tools.

## Rate limiting and client identity

`clientKey()` uses `X-Forwarded-For` / `X-Real-IP` **only when `TRUST_PROXY=true`**. Otherwise all
requests share one bucket per route (safe default: headers can't be spoofed to bypass limits).
Deploy behind a reverse proxy that overwrites these headers and set `TRUST_PROXY=true`.

## Former plan: authentication (superseded by D-018)

- **Better Auth** with the Drizzle adapter: email + password (Argon2/scrypt hashing via the
  library), email verification, password reset, database sessions with secure, HttpOnly,
  SameSite=Lax cookies, session listing and revocation, and account deletion with data export.
- **Roles:** `user`, `editor` (catalog data), `moderator` (community), `admin`. Permissions are
  checked in application services, not only in the UI. `proxy.ts` is used only for optimistic
  redirects, never as the authorization boundary (per Next.js guidance).
- **Abuse prevention:** per-account and per-IP rate limits on auth endpoints, generic error
  messages (no account enumeration), audit-log entries for security-relevant events.
- **CSRF:** server actions and same-origin JSON endpoints, plus Better Auth's origin checks.
- **Email delivery:** provider interface; console transport in development, SMTP in production.
  No paid service is required.

## Data integrity safeguards

- Spec values are append-only with full history, and every change writes an audit-log entry.
- Community suggestions are kept apart in `contributions` and never touch catalog data until a
  reviewer accepts them. Accepted values are recorded with the community source and the
  contributor's link; they count as verified only when the link is on the manufacturer's site.
- Re-imports cannot undo a reviewed correction by repeating an old value (D-024).
- One selected value per attribute is enforced by a partial unique index.
- Price amounts are positive integers in minor units (CHECK constraint). Offers must reference a
  retailer.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository rather than a public issue.
