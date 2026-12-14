import { submitContribution } from "@/server/catalog/contribution-service";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { RateLimitError, ValidationError } from "@/server/errors/app-error";
import { apiHandler, json, readJson } from "@/server/http/api";
import { FixedWindowRateLimiter } from "@/server/http/rate-limit";

let daily: FixedWindowRateLimiter | null = null;

/**
 * Suggests a correction for a product (D-024). No account: the suggestion waits for a person to
 * check its source; nothing on the site changes until then.
 */
export const POST = apiHandler(
  "contributions.create",
  async (request, context, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    if (!/^[a-z0-9-]{1,128}$/.test(slug)) throw new ValidationError("Invalid product slug");
    daily ??= new FixedWindowRateLimiter(env().RATE_LIMIT_CONTRIBUTE_PER_DAY, 24 * 60 * 60 * 1000);
    const verdict = daily.consume(context.clientKey);
    if (!verdict.allowed) throw new RateLimitError(verdict.retryAfterSeconds);
    const result = await submitContribution(await getDb(), slug, await readJson(request), {
      maxPending: env().CONTRIBUTIONS_MAX_PENDING,
    });
    return json({ ...result, status: "pending" }, { status: result.duplicate ? 200 : 201 });
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_CONTRIBUTE_PER_MINUTE },
);
