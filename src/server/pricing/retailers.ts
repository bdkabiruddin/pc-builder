import "server-only";
import { asc, count, eq, sql } from "drizzle-orm";
import type { RegionCode } from "@/domain/pricing/regions";
import type { Executor } from "../db/client";
import { priceObservations, retailers } from "../db/schema";

export type RetailerKind = "retailer" | "distributor" | "marketplace";

export interface RetailerSummary {
  readonly slug: string;
  readonly name: string;
  readonly region: string;
  readonly kind: RetailerKind;
  readonly websiteUrl: string | null;
  readonly description: string | null;
  readonly locations: string | null;
  readonly sourceUrl: string | null;
  /** ISO date the shop and its website were last confirmed; null when not yet reviewed. */
  readonly verifiedOn: string | null;
  /** Products with at least one recorded price from this shop. */
  readonly pricedProducts: number;
}

/** Active shops in one country, alphabetically. */
export async function listRetailers(db: Executor, region: RegionCode): Promise<RetailerSummary[]> {
  const priced = db
    .select({
      retailerId: priceObservations.retailerId,
      products: sql<number>`count(distinct ${priceObservations.productId})::int`.as("products"),
    })
    .from(priceObservations)
    .groupBy(priceObservations.retailerId)
    .as("priced");
  const rows = await db
    .select({
      slug: retailers.slug,
      name: retailers.name,
      region: retailers.regionCode,
      kind: retailers.kind,
      websiteUrl: retailers.websiteUrl,
      description: retailers.description,
      locations: retailers.locations,
      sourceUrl: retailers.sourceUrl,
      verifiedAt: retailers.verifiedAt,
      pricedProducts: priced.products,
    })
    .from(retailers)
    .leftJoin(priced, eq(priced.retailerId, retailers.id))
    .where(sql`${retailers.regionCode} = ${region} and ${retailers.isActive}`)
    .orderBy(asc(sql`lower(${retailers.name})`));
  return rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    region: row.region,
    kind: row.kind as RetailerKind,
    websiteUrl: row.websiteUrl,
    description: row.description,
    locations: row.locations,
    sourceUrl: row.sourceUrl,
    verifiedOn: row.verifiedAt ? row.verifiedAt.toISOString().slice(0, 10) : null,
    pricedProducts: Number(row.pricedProducts ?? 0),
  }));
}

/** Number of active shops per country. */
export async function retailerCountsByRegion(db: Executor): Promise<Map<string, number>> {
  const rows = await db
    .select({ region: retailers.regionCode, shops: count() })
    .from(retailers)
    .where(eq(retailers.isActive, true))
    .groupBy(retailers.regionCode);
  return new Map(rows.map((row) => [row.region, Number(row.shops)]));
}
