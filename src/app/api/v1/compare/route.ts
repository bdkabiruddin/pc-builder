import { CurrencyCodeSchema } from "@/domain/pricing/money";
import { isRegionCode, regionByCode } from "@/domain/pricing/regions";
import { compareProductsBySlug } from "@/server/catalog/compare-service";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { ValidationError } from "@/server/errors/app-error";
import { apiHandler, json } from "@/server/http/api";

/**
 * Side-by-side comparison of 2–4 products of one category:
 * GET /api/v1/compare?p=<slug>&p=<slug>[&region=BD][&currency=BDT]
 */
export const GET = apiHandler(
  "products.compare",
  async (request) => {
    const params = new URL(request.url).searchParams;
    const slugs = params.getAll("p");
    const config = env();
    const regionParam = params.get("region");
    if (regionParam !== null && !isRegionCode(regionParam)) {
      throw new ValidationError("Unsupported region", [{ path: "region", message: regionParam }]);
    }
    const currencyParam = params.get("currency");
    const currency = currencyParam === null ? null : CurrencyCodeSchema.safeParse(currencyParam);
    if (currency && !currency.success) {
      throw new ValidationError("Unsupported currency", [
        { path: "currency", message: currencyParam ?? "" },
      ]);
    }
    const region = regionByCode(regionParam) ?? regionByCode(config.DEFAULT_REGION);
    return json(
      await compareProductsBySlug(await getDb(), slugs, {
        currency:
          currency?.data ?? (regionParam ? region?.currency : undefined) ?? config.DEFAULT_CURRENCY,
        region: region?.code ?? config.DEFAULT_REGION,
      }),
    );
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_SEARCH_PER_MINUTE },
);
