import { listCandidates } from "@/server/builds/candidates-service";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { apiHandler, json, readJson } from "@/server/http/api";

/**
 * Candidates for one build slot, filtered like the catalog and checked against the rest of the
 * build by the compatibility engine. Stateless.
 */
export const POST = apiHandler(
  "builds.candidates",
  async (request) => {
    const config = env();
    return json(
      await listCandidates(await getDb(), await readJson(request), {
        currency: config.DEFAULT_CURRENCY,
        region: config.DEFAULT_REGION,
      }),
    );
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_SEARCH_PER_MINUTE },
);
