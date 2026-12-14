/**
 * Test-only shop prices for end-to-end tests (never part of the catalog data): two fake shops
 * with collected prices for a few products. Run after db:setup against the E2E database only.
 */
import { eq } from "drizzle-orm";
import { env } from "@/server/config/env";
import { openDatabase } from "@/server/db/client";
import {
  contributions,
  priceObservations,
  products,
  retailerListings,
  retailers,
} from "@/server/db/schema";

const SHOPS = [
  { slug: "test-shop-alpha", name: "Test Shop Alpha", websiteUrl: "https://alpha.example" },
  { slug: "test-shop-beta", name: "Test Shop Beta", websiteUrl: "https://beta.example" },
] as const;

/** [product slug, shop slug, price in BDT or null for "to be announced", availability] */
const OFFERS = [
  ["amd-ryzen-5-5600g", "test-shop-alpha", 18900, "in_stock"],
  ["amd-ryzen-5-5600g", "test-shop-beta", 18500, "out_of_stock"],
  ["gigabyte-b550m-ds3h", "test-shop-alpha", 10500, "in_stock"],
  ["gigabyte-b550m-ds3h", "test-shop-beta", 10200, "in_stock"],
  ["kingston-nv2-1tb", "test-shop-alpha", null, "out_of_stock"],
] as const;

async function main(): Promise<void> {
  const config = env();
  if (!config.DATABASE_URL.includes(".data/e2e")) {
    throw new Error("e2e-fixtures only runs against the E2E database (.data/e2e)");
  }
  const handle = await openDatabase(config.DATABASE_URL, { poolMax: 1 });
  try {
    const now = new Date();
    // Each run starts with an empty review queue (the suggestion tests count what they send).
    await handle.db.delete(contributions);
    const shopIds = new Map<string, string>();
    for (const shop of SHOPS) {
      const [row] = await handle.db
        .insert(retailers)
        .values({
          ...shop,
          regionCode: "BD",
          kind: "retailer",
          description: "Fixture shop for end-to-end tests.",
        })
        .onConflictDoUpdate({ target: retailers.slug, set: { name: shop.name } })
        .returning({ id: retailers.id });
      shopIds.set(shop.slug, row!.id);
    }
    for (const [productSlug, shopSlug, amount, availability] of OFFERS) {
      const [product] = await handle.db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.slug, productSlug));
      if (!product) throw new Error(`Unknown product ${productSlug}`);
      const retailerId = shopIds.get(shopSlug)!;
      const url = `https://${shopSlug.replace("test-shop-", "")}.example/${productSlug}`;
      const [listing] = await handle.db
        .insert(retailerListings)
        .values({
          productId: product.id,
          retailerId,
          url,
          status: "confirmed",
          matchMethod: "manual",
          lastAvailability: availability,
          lastCheckedAt: now,
          lastSuccessAt: now,
          nextCheckAt: new Date(now.getTime() + 6 * 3_600_000),
        })
        .onConflictDoNothing()
        .returning({ id: retailerListings.id });
      if (!listing || amount === null) continue;
      const [observation] = await handle.db
        .insert(priceObservations)
        .values({
          productId: product.id,
          retailerId,
          regionCode: "BD",
          currencyCode: "BDT",
          amountMinor: amount * 100,
          kind: "scraped",
          availability,
          url,
          observedAt: now,
          lastSeenAt: now,
          listingId: listing.id,
        })
        .returning({ id: priceObservations.id });
      await handle.db
        .update(retailerListings)
        .set({ currentObservationId: observation!.id })
        .where(eq(retailerListings.id, listing.id));
    }
    // An official page and photo (an inline image, so tests need no network).
    await handle.db
      .update(products)
      .set({
        manufacturerUrl: "https://www.amd.example/en/products/ryzen-5-5600g",
        imageUrl:
          "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Crect width='10' height='10' fill='%23888'/%3E%3C/svg%3E",
        officialTitle: "AMD Ryzen 5 5600G",
        officialCheckedAt: now,
      })
      .where(eq(products.slug, "amd-ryzen-5-5600g"));
    console.log(`E2E fixtures: ${SHOPS.length} shops, ${OFFERS.length} offers, 1 official page`);
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
