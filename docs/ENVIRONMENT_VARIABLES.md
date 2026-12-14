# Environment Variables

Validated at startup by `src/server/config/env.ts`. Invalid configuration aborts with a message that
lists every problem. Next.js loads `.env.local` automatically. The `db:*` scripts load it through
`--env-file-if-exists`. A template is in `.env.example`.

| Variable                           | Default                    | Description                                                                                                                                                                                                                   |
| ---------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                         | `development`              | Set by Next.js (`production` for `next build` / `next start`)                                                                                                                                                                 |
| `DATABASE_URL`                     | `pglite://./.data/pglite`  | `postgres://…` / `postgresql://…` for PostgreSQL; `pglite://<dir>` for embedded PostgreSQL persisted to `<dir>`; `pglite://memory` for in-memory. **PGlite is rejected in production** unless `ALLOW_EMBEDDED_DATABASE=true`. |
| `DATABASE_POOL_MAX`                | `10`                       | node-postgres pool size (1–100)                                                                                                                                                                                               |
| `LOG_LEVEL`                        | `info` (`silent` in tests) | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`                                                                                                                                                                  |
| `DEFAULT_REGION`                   | `BD`                       | Country shown until a visitor picks one (cookie `pcb_region`, D-020). One of `BD`, `US`, `IN`, `GB`, `DE`; anything else fails startup. Also read at build time for the header and builder defaults.                          |
| `DEFAULT_CURRENCY`                 | `BDT`                      | `USD`, `BDT`, `EUR`, `GBP`, `INR`. Fallback currency for API calls without `region` or `currency`; pages use the chosen country's currency.                                                                                   |
| `TRUST_PROXY`                      | `false`                    | `true` only behind a reverse proxy that sets `X-Forwarded-For`. Enables per-client rate limits.                                                                                                                               |
| `RATE_LIMIT_EVALUATE_PER_MINUTE`   | `120`                      | Build evaluations per client per minute                                                                                                                                                                                       |
| `RATE_LIMIT_SEARCH_PER_MINUTE`     | `240`                      | Product searches per client per minute                                                                                                                                                                                        |
| `RATE_LIMIT_SAVE_PER_MINUTE`       | `30`                       | Build saves (create + update) per client per minute                                                                                                                                                                           |
| `RATE_LIMIT_CONTRIBUTE_PER_MINUTE` | `5`                        | Correction suggestions per client per minute (D-024)                                                                                                                                                                          |
| `RATE_LIMIT_CONTRIBUTE_PER_DAY`    | `50`                       | Correction suggestions per client per day                                                                                                                                                                                     |
| `CONTRIBUTIONS_MAX_PENDING`        | `2000`                     | Above this many suggestions waiting for review, new ones are refused (503) until the queue shrinks                                                                                                                            |
| `ALLOW_EMBEDDED_DATABASE`          | `false`                    | Allows PGlite under `NODE_ENV=production`. **Only** for local production builds and E2E tests.                                                                                                                                |
| `JOBS_TOKEN`                       | —                          | Bearer token (≥ 32 characters) for `POST/GET /api/internal/jobs/collect-prices`. While unset the endpoint answers 404. Generate with `openssl rand -hex 32`; keep it in the server environment, never in the repository.      |
| `PRICE_COLLECTION_ENABLED`         | `true`                     | Global switch for collecting prices from shop pages (D-022).                                                                                                                                                                  |
| `PUBLIC_BASE_URL`                  | —                          | Public address of the site, e.g. `https://pc.example.com`. The price bot's User-Agent links to `<PUBLIC_BASE_URL>/methodology#price-collection`.                                                                              |

Build-time variable (read by `next.config.ts` during `next build`):

| Variable     | Default | Description                                                                                                                                                                                      |
| ------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `HTTPS_ONLY` | `true`  | Production security headers assume HTTPS (HSTS and the CSP `upgrade-insecure-requests`). Build with `HTTPS_ONLY=false` only for plain-HTTP previews such as testing from other devices on a LAN. |

Development-only variable:

| Variable              | Default | Description                                                                                                                                                                                                                     |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEV_ALLOWED_ORIGINS` | –       | Extra hostnames allowed to use `next dev` resources (comma-separated, wildcards per Next.js `allowedDevOrigins`). This machine's own LAN IPv4 addresses are always allowed, so `http://<LAN IP>:3000` works from other devices. |

There is no authentication configuration: the product has no user accounts (D-018).
