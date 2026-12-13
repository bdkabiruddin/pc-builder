import { z } from "zod";
import { REGION_CODES, regionByCode } from "@/domain/pricing/regions";
import { parseFilterParams } from "@/domain/hardware/filters";
import { CurrencyCodeSchema } from "@/domain/pricing/money";
import { listProductsWithPrices } from "@/server/catalog/listing-service";
import { ProductListQuery } from "@/server/catalog/queries";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { apiHandler, json, parseQuery } from "@/server/http/api";

const Query = ProductListQuery.extend({
  currency: CurrencyCodeSchema.optional(),
  region: z.enum(REGION_CODES).optional(),
  facets: z.enum(["0", "1"]).default("0"),
});

/**
 * Catalog listing. With a `category`, attribute filters use the shared `f.<facet>` parameters
 * (see docs/API_DOCUMENTATION.md) and `facets=1` returns facet counts.
 */
export const GET = apiHandler(
  "products.list",
  async (request) => {
    const { currency, region, facets, ...query } = parseQuery(request, Query);
    const config = env();
    const filters = query.category
      ? parseFilterParams(query.category, new URL(request.url).searchParams.entries())
      : {};
    const result = await listProductsWithPrices(
      await getDb(),
      query,
      {
        currency:
          currency ??
          (region ? regionByCode(region)?.currency : undefined) ??
          config.DEFAULT_CURRENCY,
        region: region ?? config.DEFAULT_REGION,
      },
      { filters, facets: facets === "1" && query.category !== undefined },
    );
    return json(result);
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_SEARCH_PER_MINUTE },
);
