import { evaluateDraft } from "@/server/builds/evaluation-service";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { apiHandler, json, readJson } from "@/server/http/api";

/**
 * Evaluates a draft build: compatibility (with findings and evidence), power, completion and
 * pricing. Stateless; nothing is persisted.
 */
export const POST = apiHandler(
  "builds.evaluate",
  async (request) => {
    const body = await readJson(request);
    const config = env();
    const evaluation = await evaluateDraft(await getDb(), body, {
      currency: config.DEFAULT_CURRENCY,
      region: config.DEFAULT_REGION,
    });
    return json(evaluation);
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_EVALUATE_PER_MINUTE },
);
