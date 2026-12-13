import { compareProductsBySlug } from "@/server/catalog/compare-service";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { apiHandler, json } from "@/server/http/api";

/** Side-by-side comparison of 2–4 products of one category: GET /api/v1/compare?p=<slug>&p=<slug> */
export const GET = apiHandler(
  "products.compare",
  async (request) => {
    const slugs = new URL(request.url).searchParams.getAll("p");
    const config = env();
    return json(
      await compareProductsBySlug(await getDb(), slugs, {
        currency: config.DEFAULT_CURRENCY,
        region: config.DEFAULT_REGION,
      }),
    );
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_SEARCH_PER_MINUTE },
);
