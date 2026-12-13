import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { CurrencyCode } from "@/domain/pricing/money";
import type { PriceObservation } from "@/domain/pricing/prices";
import type { Executor } from "../db/client";
import { priceObservations, retailerListings, retailers } from "../db/schema";

/** How many observations per product/currency/retailer are considered "current" candidates. */
const LATEST_PER_RETAILER = 1;

/**
 * Loads the latest observation per (product, retailer, kind) for the given products and currency.
 * Older observations remain in the table as price history.
 */
export async function loadCurrentPrices(
  db: Executor,
  productIds: readonly string[],
  currency: CurrencyCode,
): Promise<Map<string, PriceObservation[]>> {
  const unique = [...new Set(productIds)];
  const result = new Map<string, PriceObservation[]>();
  if (unique.length === 0) return result;

  const ranked = db
    .select({
      productId: priceObservations.productId,
      kind: priceObservations.kind,
      amountMinor: priceObservations.amountMinor,
      currencyCode: priceObservations.currencyCode,
      regionCode: priceObservations.regionCode,
      retailerName: retailers.name,
      availability: priceObservations.availability,
      // Collected prices are as fresh as their last sighting (D-022).
      observedAt:
        sql<Date>`coalesce(${priceObservations.lastSeenAt}, ${priceObservations.observedAt})`
          .mapWith(priceObservations.observedAt)
          .as("observed_at"),
      url: priceObservations.url,
      rank: sql<number>`row_number() over (partition by ${priceObservations.productId}, ${priceObservations.retailerId}, ${priceObservations.kind}, ${priceObservations.regionCode} order by ${priceObservations.observedAt} desc)`.as(
        "rank",
      ),
    })
    .from(priceObservations)
    .leftJoin(retailers, eq(retailers.id, priceObservations.retailerId))
    .where(
      and(
        inArray(priceObservations.productId, unique),
        eq(priceObservations.currencyCode, currency),
        // A collected price counts only while it is its shop page's current value.
        sql`(${priceObservations.kind} <> 'scraped' or ${priceObservations.id} in (
          select ${retailerListings.currentObservationId} from ${retailerListings}
          where ${retailerListings.status} = 'confirmed'
            and ${retailerListings.currentObservationId} is not null))`,
      ),
    )
    .as("ranked");

  const rows = await db
    .select()
    .from(ranked)
    .where(sql`${ranked.rank} <= ${LATEST_PER_RETAILER}`);
  for (const row of rows) {
    const list = result.get(row.productId) ?? [];
    list.push({
      productId: row.productId,
      kind: row.kind,
      price: { amountMinor: Number(row.amountMinor), currency: row.currencyCode as CurrencyCode },
      regionCode: row.regionCode,
      retailerName: row.retailerName,
      availability: row.availability,
      observedAt: row.observedAt,
      url: row.url,
    });
    result.set(row.productId, list);
  }
  return result;
}

/** Currencies in which any of the given products has at least one price observation. */
export async function availablePriceCurrencies(
  db: Executor,
  productIds: readonly string[],
): Promise<{ currency: string; products: number }[]> {
  const unique = [...new Set(productIds)];
  if (unique.length === 0) return [];
  return db
    .select({
      currency: priceObservations.currencyCode,
      products: sql<number>`count(distinct ${priceObservations.productId})::int`,
    })
    .from(priceObservations)
    .where(inArray(priceObservations.productId, unique))
    .groupBy(priceObservations.currencyCode)
    .orderBy(desc(sql`count(distinct ${priceObservations.productId})`));
}
