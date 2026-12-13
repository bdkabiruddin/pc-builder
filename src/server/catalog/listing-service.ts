import "server-only";
import type { FilterSelection } from "@/domain/hardware/filters";
import type { CurrencyCode } from "@/domain/pricing/money";
import { selectPrice } from "@/domain/pricing/prices";
import { regionByCode } from "@/domain/pricing/regions";
import { rankOffer, type StoreOffer, summarizeOffers } from "@/domain/pricing/store-pricing";
import type {
  PriceTag,
  ProductListItem,
  ProductListResponse,
  ProductSummary,
} from "@/lib/contracts";
import type { Executor } from "../db/client";
import { loadCurrentPrices } from "../pricing/queries";
import { loadStoreOffers } from "../pricing/store-offers";
import { listFacets, listProducts, type ProductListQuery } from "./queries";

export interface PricingContext {
  readonly currency: CurrencyCode;
  readonly region: string;
  readonly now?: Date;
}

/** Attaches the best current price in the requested currency/region to each product. */
export async function withPrices(
  db: Executor,
  items: readonly ProductSummary[],
  pricing: PricingContext,
): Promise<ProductListItem[]> {
  const ids = items.map((item) => item.id);
  const region = regionByCode(pricing.region);
  const [prices, storeOffers] = await Promise.all([
    loadCurrentPrices(db, ids, pricing.currency),
    region && region.currency === pricing.currency
      ? loadStoreOffers(db, ids, region)
      : Promise.resolve(new Map<string, StoreOffer[]>()),
  ]);
  const now = pricing.now ?? new Date();
  return items.map((item) => {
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
    const offers = (storeOffers.get(item.id) ?? []).map((offer) => rankOffer(offer, now));
    return { ...item, price, offers: offers.length > 0 ? summarizeOffers(offers) : null };
  });
}

/** Catalog listing with prices and, optionally, facets for the category. */
export async function listProductsWithPrices(
  db: Executor,
  query: ProductListQuery,
  pricing: PricingContext,
  options: { filters?: FilterSelection; facets?: boolean } = {},
): Promise<ProductListResponse> {
  const filters = options.filters ?? {};
  const [page, facets] = await Promise.all([
    listProducts(db, query, filters),
    options.facets ? listFacets(db, query, filters) : Promise.resolve(undefined),
  ]);
  return {
    ...page,
    currency: pricing.currency,
    items: await withPrices(db, page.items, pricing),
    ...(facets ? { facets } : {}),
  };
}
