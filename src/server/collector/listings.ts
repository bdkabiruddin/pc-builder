import "server-only";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import { scoreListing, type MatchSubject } from "@/domain/pricing/matching";
import { type CurrencyCode, CURRENCY_CODES, fromMajor } from "@/domain/pricing/money";
import type { Availability } from "@/domain/pricing/prices";
import type { Executor } from "../db/client";
import { priceObservations, retailerListings, retailers } from "../db/schema";
import type { ExtractedOffer } from "./extract";

export type ListingRow = typeof retailerListings.$inferSelect;

export interface ShopContext {
  readonly retailerId: string;
  readonly regionCode: string;
  readonly currency: CurrencyCode;
  readonly refreshHours: number;
  readonly sourceId: string;
}

export type ApplyOutcome = "changed" | "unchanged" | "no_price" | "suspect" | "mismatch" | "error";

const HOUR = 3_600_000;
/** A jump larger than this (fraction) must be seen twice before it is published. */
const MAX_UNCONFIRMED_CHANGE = 0.5;
/** A first price outside this band around other shops' median must be seen twice. */
const MEDIAN_BAND: readonly [number, number] = [0.4, 2.5];
const MAX_FAILURES_BEFORE_BROKEN = 8;

function successFields(context: ShopContext, now: Date) {
  return {
    lastCheckedAt: now,
    lastSuccessAt: now,
    lastHttpStatus: 200,
    consecutiveFailures: 0,
    lastError: null,
    nextCheckAt: new Date(now.getTime() + context.refreshHours * HOUR),
    updatedAt: now,
  };
}

async function otherShopsMedian(
  db: Executor,
  productId: string,
  listingId: string,
  currency: CurrencyCode,
): Promise<number | null> {
  const rows = await db
    .select({ amount: priceObservations.amountMinor })
    .from(retailerListings)
    .innerJoin(priceObservations, eq(priceObservations.id, retailerListings.currentObservationId))
    .where(
      and(
        eq(retailerListings.productId, productId),
        ne(retailerListings.id, listingId),
        eq(retailerListings.status, "confirmed"),
        eq(priceObservations.currencyCode, currency),
      ),
    );
  if (rows.length < 2) return null;
  const sorted = rows.map((row) => Number(row.amount)).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Records what a shop page shows for a confirmed listing. Values are append-only; an unchanged
 * value only moves `last_seen_at`. Implausible values wait for a second sighting.
 */
export async function applyExtraction(
  db: Executor,
  context: ShopContext,
  listing: ListingRow,
  subject: MatchSubject,
  extracted: ExtractedOffer,
  now: Date,
): Promise<ApplyOutcome> {
  // A page that now shows another product (URL reused) must not keep feeding prices.
  if (extracted.title && scoreListing(subject, extracted.title).verdict === "none") {
    await db
      .update(retailerListings)
      .set({
        status: "broken",
        currentObservationId: null,
        lastCheckedAt: now,
        lastError: `page now shows a different product: ${extracted.title.slice(0, 160)}`,
        externalTitle: extracted.title,
        updatedAt: now,
      })
      .where(eq(retailerListings.id, listing.id));
    return "mismatch";
  }

  const pageCurrency = extracted.currency;
  if (
    pageCurrency &&
    pageCurrency !== context.currency &&
    (CURRENCY_CODES as readonly string[]).includes(pageCurrency)
  ) {
    return recordFailure(
      db,
      listing,
      `page currency ${pageCurrency} is not ${context.currency}`,
      null,
      now,
    );
  }

  const availability: Availability = extracted.availability ?? "unknown";
  const amountMinor =
    extracted.amount === null ? null : fromMajor(extracted.amount, context.currency).amountMinor;
  const meta = {
    externalTitle: extracted.title ?? listing.externalTitle,
    externalSku: extracted.sku ?? listing.externalSku,
  };

  if (amountMinor === null) {
    await db
      .update(retailerListings)
      .set({
        ...successFields(context, now),
        ...meta,
        currentObservationId: null,
        lastAvailability: availability,
        pendingAmountMinor: null,
      })
      .where(eq(retailerListings.id, listing.id));
    return "no_price";
  }

  const [current] = listing.currentObservationId
    ? await db
        .select()
        .from(priceObservations)
        .where(eq(priceObservations.id, listing.currentObservationId))
        .limit(1)
    : [];

  // Plausibility: large jumps, or a first price far from other shops, need a second sighting.
  let implausible: string | null = null;
  if (current && Number(current.amountMinor) > 0) {
    const change =
      Math.abs(amountMinor - Number(current.amountMinor)) / Number(current.amountMinor);
    if (change > MAX_UNCONFIRMED_CHANGE)
      implausible = `price changed by ${Math.round(change * 100)}%`;
  } else {
    const median = await otherShopsMedian(db, listing.productId, listing.id, context.currency);
    if (
      median &&
      (amountMinor < median * MEDIAN_BAND[0] || amountMinor > median * MEDIAN_BAND[1])
    ) {
      implausible = "price far from other shops";
    }
  }
  if (implausible && listing.pendingAmountMinor !== amountMinor) {
    await db
      .update(retailerListings)
      .set({
        ...meta,
        pendingAmountMinor: amountMinor,
        lastAvailability: availability,
        lastCheckedAt: now,
        lastHttpStatus: 200,
        lastError: `${implausible}: waiting for the next check to confirm`,
        nextCheckAt: new Date(now.getTime() + HOUR),
        updatedAt: now,
      })
      .where(eq(retailerListings.id, listing.id));
    return "suspect";
  }

  if (
    current &&
    Number(current.amountMinor) === amountMinor &&
    current.availability === availability
  ) {
    await db
      .update(priceObservations)
      .set({ lastSeenAt: now })
      .where(eq(priceObservations.id, current.id));
    await db
      .update(retailerListings)
      .set({
        ...successFields(context, now),
        ...meta,
        lastAvailability: availability,
        pendingAmountMinor: null,
      })
      .where(eq(retailerListings.id, listing.id));
    return "unchanged";
  }

  const [observation] = await db
    .insert(priceObservations)
    .values({
      productId: listing.productId,
      retailerId: context.retailerId,
      regionCode: context.regionCode,
      currencyCode: context.currency,
      amountMinor,
      kind: "scraped",
      availability,
      url: listing.url,
      observedAt: now,
      lastSeenAt: now,
      listingId: listing.id,
      sourceId: context.sourceId,
    })
    .returning({ id: priceObservations.id });
  await db
    .update(retailerListings)
    .set({
      ...successFields(context, now),
      ...meta,
      currentObservationId: observation!.id,
      lastAvailability: availability,
      pendingAmountMinor: null,
    })
    .where(eq(retailerListings.id, listing.id));
  return "changed";
}

/** Exponential backoff (1 h, 2 h, 4 h … 48 h); after repeated failures the listing needs a look. */
export async function recordFailure(
  db: Executor,
  listing: ListingRow,
  reason: string,
  httpStatus: number | null,
  now: Date,
): Promise<"error"> {
  const failures = listing.consecutiveFailures + 1;
  const delayHours = Math.min(48, 2 ** (failures - 1));
  await db
    .update(retailerListings)
    .set({
      consecutiveFailures: failures,
      lastError: reason.slice(0, 300),
      lastHttpStatus: httpStatus,
      lastCheckedAt: now,
      nextCheckAt: new Date(now.getTime() + delayHours * HOUR),
      status: failures >= MAX_FAILURES_BEFORE_BROKEN ? "broken" : listing.status,
      updatedAt: now,
    })
    .where(eq(retailerListings.id, listing.id));
  return "error";
}

export async function markGone(db: Executor, listing: ListingRow, status: number, now: Date) {
  await db
    .update(retailerListings)
    .set({
      status: "gone",
      currentObservationId: null,
      lastAvailability: null,
      lastHttpStatus: status,
      lastCheckedAt: now,
      lastError: `page not found (${status})`,
      updatedAt: now,
    })
    .where(eq(retailerListings.id, listing.id));
}

/** Review actions for candidates (CLI or future admin screen). */
export async function setListingStatus(
  db: Executor,
  listingId: string,
  status: "confirmed" | "rejected",
  reviewer: string,
  now = new Date(),
): Promise<ListingRow | null> {
  return db.transaction(async (tx) => {
    const [listing] = await tx
      .select()
      .from(retailerListings)
      .where(eq(retailerListings.id, listingId))
      .limit(1);
    if (!listing) return null;
    if (status === "confirmed") {
      // One confirmed page per product and shop: the previous one is retired.
      await tx
        .update(retailerListings)
        .set({
          status: "rejected",
          currentObservationId: null,
          reviewedAt: now,
          reviewedBy: reviewer,
          updatedAt: now,
        })
        .where(
          and(
            eq(retailerListings.productId, listing.productId),
            eq(retailerListings.retailerId, listing.retailerId),
            eq(retailerListings.status, "confirmed"),
            ne(retailerListings.id, listingId),
          ),
        );
    }
    const [updated] = await tx
      .update(retailerListings)
      .set({
        status,
        matchMethod: status === "confirmed" ? "manual" : listing.matchMethod,
        reviewedAt: now,
        reviewedBy: reviewer,
        nextCheckAt: now,
        ...(status === "rejected" ? { currentObservationId: null } : {}),
        updatedAt: now,
      })
      .where(eq(retailerListings.id, listingId))
      .returning();
    return updated ?? null;
  });
}

/** Confirmed listings of enabled shops for the given products, with shop names. */
export async function confirmedListingCounts(db: Executor): Promise<Map<string, number>> {
  const rows = await db
    .select({ retailerId: retailerListings.retailerId, count: sql<number>`count(*)::int` })
    .from(retailerListings)
    .innerJoin(retailers, eq(retailers.id, retailerListings.retailerId))
    .where(and(eq(retailerListings.status, "confirmed"), isNotNull(retailerListings.lastSuccessAt)))
    .groupBy(retailerListings.retailerId);
  return new Map(rows.map((row) => [row.retailerId, Number(row.count)]));
}
