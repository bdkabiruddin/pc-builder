import "server-only";
import { z } from "zod";
import { CurrencyCodeSchema } from "@/domain/pricing/money";
import { REGION_CODES } from "@/domain/pricing/regions";

/**
 * Centralized, validated configuration. Read once; invalid configuration fails fast at startup
 * with a message naming every problem. See docs/ENVIRONMENT_VARIABLES.md.
 */
const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z
      .string()
      .min(1)
      .default("pglite://./.data/pglite")
      .refine((value) => /^(postgres(ql)?:\/\/|pglite:\/\/)/.test(value), {
        error: "DATABASE_URL must start with postgres://, postgresql:// or pglite://",
      }),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    /** Country used until the visitor picks one (one of REGIONS in src/domain/pricing/regions.ts). */
    DEFAULT_REGION: z.enum(REGION_CODES).default("BD"),
    DEFAULT_CURRENCY: CurrencyCodeSchema.default("BDT"),
    /** Trust X-Forwarded-For for client IPs (only behind a trusted reverse proxy). */
    TRUST_PROXY: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    RATE_LIMIT_EVALUATE_PER_MINUTE: z.coerce.number().int().positive().default(120),
    RATE_LIMIT_SEARCH_PER_MINUTE: z.coerce.number().int().positive().default(240),
    /** Saving builds (create and update) per client per minute. */
    RATE_LIMIT_SAVE_PER_MINUTE: z.coerce.number().int().positive().default(30),
    /** Correction suggestions per client: per minute, and per day (D-024). */
    RATE_LIMIT_CONTRIBUTE_PER_MINUTE: z.coerce.number().int().positive().default(5),
    RATE_LIMIT_CONTRIBUTE_PER_DAY: z.coerce.number().int().positive().default(50),
    /** Above this many suggestions waiting for review, new ones are refused for a while. */
    CONTRIBUTIONS_MAX_PENDING: z.coerce.number().int().positive().default(2000),
    /**
     * Allows the embedded PGlite database under NODE_ENV=production. Only for running a local
     * production build (e.g. end-to-end tests); never set it in a real deployment.
     */
    ALLOW_EMBEDDED_DATABASE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    /**
     * Bearer token for scheduled jobs (POST /api/internal/jobs/collect-prices). The endpoint
     * answers 404 while unset. Generate with `openssl rand -hex 32`.
     */
    JOBS_TOKEN: z.string().min(32, "JOBS_TOKEN must be at least 32 characters").optional(),
    /** Global switch for collecting prices from shop pages (D-022). */
    PRICE_COLLECTION_ENABLED: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
    /**
     * Public address of this site. The price bot's User-Agent links to its info page here
     * (/methodology#price-collection) so shops can see who is visiting and how to opt out.
     */
    PUBLIC_BASE_URL: z.url().optional(),
  })
  .superRefine((env, ctx) => {
    if (
      env.NODE_ENV === "production" &&
      env.DATABASE_URL.startsWith("pglite://") &&
      !env.ALLOW_EMBEDDED_DATABASE
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "PGlite is for development and tests only; use a PostgreSQL server in production.",
      });
    }
  });

export type Env = z.output<typeof EnvSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${problems.join("\n")}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
