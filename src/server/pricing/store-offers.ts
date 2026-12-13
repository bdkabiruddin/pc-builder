import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { CurrencyCode } from "@/domain/pricing/money";
import type { Availability, PriceKind } from "@/domain/pricing/prices";
import type { StoreOffer } from "@/domain/pricing/store-pricing";
import type { Executor } from "../db/client";
import { priceObservations, retailerListings, retailers } from "../db/schema";

/**
 * Each shop's current offer for the given products in one country (D-022): the shop page's
 * collected value (also "no price" and stock-only states), plus manual or feed prices for shops
 * without a collected page. One offer per product and shop.
 */
export async function loadStoreOffers(
  db: Executor,
  productIds: readonly string[],
  region: { code: string; currency: CurrencyCode },
): Promise<Map<string, StoreOffer[]>> {
  const ids = [...new Set(productIds)];
  const result = new Map<string, StoreOffer[]>();
  if (ids.length === 0) return result;
  const push = (productId: string, offer: StoreOffer) => {
    const list = result.get(productId) ?? [];
    list.push(offer);
    result.set(productId, list);
  };

  const collected = await db
    .select({
      productId: retailerListings.productId,
      retailerSlug: retailers.slug,
      retailerName: retailers.name,
      url: retailerListings.url,
      lastAvailability: retailerListings.lastAvailability,
      lastSuccessAt: retailerListings.lastSuccessAt,
      amountMinor: priceObservations.amountMinor,
      currencyCode: priceObservations.currencyCode,
      availability: priceObservations.availability,
    })
    .from(retailerListings)
    .innerJoin(retailers, eq(retailers.id, retailerListings.retailerId))
    .leftJoin(priceObservations, eq(priceObservations.id, retailerListings.currentObservationId))
    .where(
      and(
        inArray(retailerListings.productId, ids),
        eq(retailerListings.status, "confirmed"),
        isNotNull(retailerListings.lastSuccessAt),
        eq(retailers.regionCode, region.code),
        eq(retailers.isActive, true),
      ),
    );
  const collectedKeys = new Set<string>();
  for (const row of collected) {
    collectedKeys.add(`${row.productId}:${row.retailerSlug}`);
    const priced = row.amountMinor !== null && row.currencyCode === region.currency;
    push(row.productId, {
      retailerSlug: row.retailerSlug,
      retailerName: row.retailerName,
      price: priced ? { amountMinor: Number(row.amountMinor), currency: region.currency } : null,
      availability: (row.availability ?? row.lastAvailability ?? "unknown") as Availability,
      kind: "scraped",
      url: row.url,
      checkedAt: row.lastSuccessAt!,
    });
  }

  // Manual and feed prices: the latest per product and shop.
  const ranked = db
    .select({
      productId: priceObservations.productId,
      retailerSlug: retailers.slug,
      retailerName: retailers.name,
      kind: priceObservations.kind,
      amountMinor: priceObservations.amountMinor,
      availability: priceObservations.availability,
      url: priceObservations.url,
      observedAt: priceObservations.observedAt,
      rank: sql<number>`row_number() over (partition by ${priceObservations.productId}, ${priceObservations.retailerId} order by ${priceObservations.observedAt} desc)`.as(
        "rank",
      ),
    })
    .from(priceObservations)
    .innerJoin(retailers, eq(retailers.id, priceObservations.retailerId))
    .where(
      and(
        inArray(priceObservations.productId, ids),
        inArray(priceObservations.kind, ["manual", "feed", "live"]),
        eq(priceObservations.currencyCode, region.currency),
        eq(retailers.regionCode, region.code),
        eq(retailers.isActive, true),
      ),
    )
    .as("ranked_offers");
  const recorded = await db
    .select()
    .from(ranked)
    .where(sql`${ranked.rank} = 1`);
  for (const row of recorded) {
    if (collectedKeys.has(`${row.productId}:${row.retailerSlug}`)) continue;
    push(row.productId, {
      retailerSlug: row.retailerSlug,
      retailerName: row.retailerName,
      price: { amountMinor: Number(row.amountMinor), currency: region.currency },
      availability: row.availability as Availability,
      kind: row.kind as PriceKind,
      url: row.url,
      checkedAt: row.observedAt,
    });
  }
  return result;
}
