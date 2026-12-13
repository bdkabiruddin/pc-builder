import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { DatabaseHandle } from "@/server/db/client";
import { priceObservations, products } from "@/server/db/schema";
import { upsertProduct } from "@/server/catalog/product-service";
import { importCatalog } from "@/server/catalog/seed-import";
import { evaluateDraft } from "@/server/builds/evaluation-service";
import { ValidationError } from "@/server/errors/app-error";
import { listRetailers, retailerCountsByRegion } from "@/server/pricing/retailers";
import { createTestDatabase } from "@tests/support/db";

let handle: DatabaseHandle;

const source = {
  kind: "manufacturer",
  name: "Shops test source",
  verification: "unverified",
  confidence: "medium",
} as const;

const shopFile = {
  source,
  manufacturers: [{ slug: "acme", name: "Acme" }],
  retailers: [
    {
      slug: "dhaka-parts",
      name: "Dhaka Parts",
      region: "BD",
      kind: "retailer",
      websiteUrl: "https://dhaka-parts.example",
      locations: "Dhaka",
      sourceUrl: "https://dhaka-parts.example/about",
      verifiedOn: "2026-12-13",
    },
    { slug: "ctg-distribution", name: "CTG Distribution", region: "BD", kind: "distributor" },
    { slug: "us-parts", name: "US Parts", region: "US" },
  ],
  products: [
    {
      category: "storage",
      manufacturer: "acme",
      name: "Speedy 1TB",
      modelNumber: "AC-SP1T",
      specs: { "storage.capacity_gb": 1000 },
    },
  ],
  prices: [
    {
      product: "acme-speedy-1tb",
      retailer: "dhaka-parts",
      amount: 9500,
      currency: "BDT",
      availability: "in_stock",
      url: "https://dhaka-parts.example/speedy-1tb",
      observedAt: "2026-12-10",
    },
  ],
};

beforeAll(async () => {
  handle = await createTestDatabase();
});

afterAll(async () => {
  await handle?.close();
});

describe("shops and shop prices", () => {
  it("imports shops per country and a manual shop price, idempotently", async () => {
    const first = await importCatalog(handle.db, shopFile, "test");
    expect(first.retailersUpserted).toBe(3);
    expect(first.offersInserted).toBe(1);
    const second = await importCatalog(handle.db, shopFile, "test");
    expect(second.offersInserted).toBe(0);

    const [offer] = await handle.db.select().from(priceObservations);
    // The offer's country comes from the shop, never from the file.
    expect(offer).toMatchObject({ regionCode: "BD", currencyCode: "BDT", amountMinor: 950000 });
    expect(offer?.kind).toBe("manual");
  });

  it("lists shops of one country with their recorded prices", async () => {
    const bd = await listRetailers(handle.db, "BD");
    expect(bd.map((shop) => shop.slug)).toEqual(["ctg-distribution", "dhaka-parts"]);
    expect(bd.find((shop) => shop.slug === "dhaka-parts")).toMatchObject({
      kind: "retailer",
      verifiedOn: "2026-12-13",
      pricedProducts: 1,
      websiteUrl: "https://dhaka-parts.example",
    });
    expect(bd.find((shop) => shop.slug === "ctg-distribution")).toMatchObject({
      kind: "distributor",
      verifiedOn: null,
      pricedProducts: 0,
    });
    expect((await listRetailers(handle.db, "US")).map((shop) => shop.slug)).toEqual(["us-parts"]);
    expect(await listRetailers(handle.db, "DE")).toEqual([]);
    const counts = await retailerCountsByRegion(handle.db);
    expect(counts.get("BD")).toBe(2);
    expect(counts.get("US")).toBe(1);
  });

  it("rejects a price for an unknown product or shop and imports nothing", async () => {
    const unknownProduct = {
      ...shopFile,
      prices: [{ ...shopFile.prices[0]!, product: "acme-nope" }],
    };
    await expect(importCatalog(handle.db, unknownProduct, "test")).rejects.toBeInstanceOf(
      ValidationError,
    );
    const unknownShop = {
      ...shopFile,
      prices: [{ ...shopFile.prices[0]!, retailer: "nope", amount: 1 }],
    };
    await expect(importCatalog(handle.db, unknownShop, "test")).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(await handle.db.select().from(priceObservations)).toHaveLength(1);
  });

  it("prices a build in the chosen country's currency and uses that country's shops", async () => {
    const [product] = await handle.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, "acme-speedy-1tb"));
    const items = [{ category: "storage" as const, productId: product!.id, quantity: 1 }];
    const defaults = { currency: "BDT" as const, region: "BD" };
    const bangladesh = await evaluateDraft(handle.db, { items, region: "BD" }, defaults);
    expect(bangladesh.pricing.currency).toBe("BDT");
    expect(bangladesh.pricing.subtotal).toEqual({ amountMinor: 950000, currency: "BDT" });
    expect(bangladesh.pricing.regionCode).toBe("BD");
    const us = await evaluateDraft(handle.db, { items, region: "US" }, defaults);
    expect(us.pricing.currency).toBe("USD");
    expect(us.pricing.pricedCount).toBe(0);
    await expect(
      evaluateDraft(handle.db, { items, region: "ZZ" }, defaults),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects shops in countries we do not support", async () => {
    const file = { ...shopFile, retailers: [{ slug: "x", name: "X", region: "ZZ" }], prices: [] };
    await expect(importCatalog(handle.db, file, "test")).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("official product names", () => {
  it("rejects shop listing titles and a repeated manufacturer", async () => {
    for (const name of ["Speedy 2TB Best Price in BD", "Speedy 2TB ৳ 12,000", "Acme Speedy 2TB"]) {
      await expect(
        upsertProduct(handle.db, { category: "storage", manufacturerSlug: "acme", name }, "test"),
      ).rejects.toBeInstanceOf(ValidationError);
    }
  });

  it("corrects a name through formerNames, keeping the product and giving it the new slug", async () => {
    const created = await upsertProduct(
      handle.db,
      { category: "gpu", manufacturerSlug: "acme", name: "Rocket 7800 (reference)" },
      "test",
    );
    expect(created.slug).toBe("acme-rocket-7800-reference");
    const renamed = await upsertProduct(
      handle.db,
      {
        category: "gpu",
        manufacturerSlug: "acme",
        name: "Rocket 7800",
        formerNames: ["Rocket 7800 (reference)"],
      },
      "test",
    );
    expect(renamed).toMatchObject({ id: created.id, created: false, slug: "acme-rocket-7800" });
    const [row] = await handle.db.select().from(products).where(eq(products.id, created.id));
    expect(row).toMatchObject({ name: "Rocket 7800", slug: "acme-rocket-7800" });
  });

  it("matches by box part number when the name is corrected", async () => {
    const renamed = await upsertProduct(
      handle.db,
      {
        category: "storage",
        manufacturerSlug: "acme",
        name: "Speedy NVMe 1TB",
        modelNumber: "AC-SP1T",
      },
      "test",
    );
    const [row] = await handle.db
      .select({ name: products.name, slug: products.slug })
      .from(products)
      .where(eq(products.modelNumber, "AC-SP1T"));
    expect(renamed.created).toBe(false);
    expect(row).toEqual({ name: "Speedy NVMe 1TB", slug: "acme-speedy-nvme-1tb" });
  });
});
