import { z } from "zod";
import { CurrencyCodeSchema } from "@/domain/pricing/money";
import { listProductsWithPrices } from "@/server/catalog/listing-service";
import { ProductListQuery } from "@/server/catalog/queries";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { apiHandler, json, parseQuery } from "@/server/http/api";

const Query = ProductListQuery.extend({
  currency: CurrencyCodeSchema.optional(),
  region: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
});

export const GET = apiHandler(
  "products.list",
  async (request) => {
    const { currency, region, ...query } = parseQuery(request, Query);
    const config = env();
    const result = await listProductsWithPrices(await getDb(), query, {
      currency: currency ?? config.DEFAULT_CURRENCY,
      region: region ?? config.DEFAULT_REGION,
    });
    return json(result);
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_SEARCH_PER_MINUTE },
);
