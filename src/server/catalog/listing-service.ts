import "server-only";
import type { CurrencyCode } from "@/domain/pricing/money";
import { selectPrice } from "@/domain/pricing/prices";
import type { PriceTag, ProductListResponse } from "@/lib/contracts";
import type { Executor } from "../db/client";
import { loadCurrentPrices } from "../pricing/queries";
import { listProducts, type ProductListQuery } from "./queries";

/** Catalog listing with the best current price per product in the requested currency/region. */
export async function listProductsWithPrices(
  db: Executor,
  query: ProductListQuery,
  pricing: { currency: CurrencyCode; region: string; now?: Date },
): Promise<ProductListResponse> {
  const page = await listProducts(db, query);
  const prices = await loadCurrentPrices(
    db,
    page.items.map((item) => item.id),
    pricing.currency,
  );
  const now = pricing.now ?? new Date();
  return {
    ...page,
    currency: pricing.currency,
    items: page.items.map((item) => {
      const selected = selectPrice(prices.get(item.id) ?? [], {
        currency: pricing.currency,
        regionCode: pricing.region,
        now,
      });
      const price: PriceTag | null = selected
        ? {
            price: selected.observation.price,
            kind: selected.observation.kind,
            freshness: selected.freshness,
            availability: selected.observation.availability,
            retailerName: selected.observation.retailerName,
            observedAt: selected.observation.observedAt.toISOString(),
            url: selected.observation.url,
          }
        : null;
      return { ...item, price };
    }),
  };
}
