import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { importCatalog } from "@/server/catalog/seed-import";
import { BOT_PRODUCT_TOKEN, runCollection } from "@/server/collector/job";
import { PoliteFetcher } from "@/server/collector/fetcher";
import { acquireLease, releaseLease } from "@/server/collector/lease";
import type { DatabaseHandle } from "@/server/db/client";
import { priceObservations, products, retailerListings, retailers } from "@/server/db/schema";
import { loadStoreOffers } from "@/server/pricing/store-offers";
import { createTestDatabase } from "@tests/support/db";

/** A fake shop: robots.txt, a sitemap index, product pages whose content tests can change. */
const pages = new Map<string, { status: number; body: string }>();
const requests: { path: string; userAgent: string | undefined }[] = [];
let server: Server;
let origin: string;
let handle: DatabaseHandle;

function productPage(
  title: string,
  price: number | null,
  availability: string,
  extra = "",
): string {
  const offer =
    price === null
      ? ""
      : `,"offers":{"@type":"Offer","price":"${price}.00","priceCurrency":"BDT","availability":"https://schema.org/${availability}"}`;
  return `<!doctype html><html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"${title}"${offer}}</script></head><body><h1>${title}</h1>${extra}</body></html>`;
}

function setPage(path: string, body: string, status = 200) {
  pages.set(path, { status, body });
}

beforeAll(async () => {
  server = createServer((request: IncomingMessage, response) => {
    const path = request.url ?? "/";
    requests.push({ path, userAgent: request.headers["user-agent"] });
    const page = pages.get(path);
    response.writeHead(page?.status ?? 404, { "content-type": "text/html; charset=utf-8" });
    response.end(page?.body ?? "not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  setPage("/robots.txt", "User-agent: *\nAllow: /\nDisallow: /private/\nDisallow: /search\n");
  setPage(
    "/sitemap.xml",
    `<?xml version="1.0"?><sitemapindex><sitemap><loc>${origin}/sitemap-products.xml</loc></sitemap></sitemapindex>`,
  );
  setPage(
    "/sitemap-products.xml",
    `<?xml version="1.0"?><urlset>${[
      "/amd-ryzen-5-5600g-processor",
      "/amd-ryzen-5-5600g-gaming-pc",
      "/amd-ryzen-5-5600gt-processor",
      "/kingston-nv2-1tb-nvme-ssd",
      "/private/amd-ryzen-7-5700g-processor",
    ]
      .map((path) => `<url><loc>${origin}${path}</loc></url>`)
      .join("")}</urlset>`,
  );
  setPage(
    "/amd-ryzen-5-5600g-processor",
    productPage("AMD Ryzen 5 5600G Processor", 18900, "InStock"),
  );
  setPage(
    "/amd-ryzen-5-5600g-gaming-pc",
    productPage("AMD Ryzen 5 5600G Gaming PC", 60000, "InStock"),
  );
  setPage(
    "/amd-ryzen-5-5600gt-processor",
    productPage("AMD Ryzen 5 5600GT Processor", 17000, "InStock"),
  );
  setPage(
    "/kingston-nv2-1tb-nvme-ssd",
    `<html><body><h1>Kingston NV2 1TB M.2 PCIe Gen 4.0 NVMe SSD</h1><meta itemprop="price" content="7500.0000"><link itemprop="availability" href="http://schema.org/OutOfStock"/><table><tr><td class="product-price">To be announced</td></tr></table></body></html>`,
  );
  setPage(
    "/private/amd-ryzen-7-5700g-processor",
    productPage("AMD Ryzen 7 5700G Processor", 25000, "InStock"),
  );

  handle = await createTestDatabase();
  await importCatalog(
    handle.db,
    {
      source: {
        kind: "manufacturer",
        name: "Collection test",
        verification: "unverified",
        confidence: "medium",
      },
      manufacturers: [
        { slug: "amd", name: "AMD" },
        { slug: "kingston", name: "Kingston" },
      ],
      retailers: [
        {
          slug: "fixture-shop",
          name: "Fixture Shop",
          region: "BD",
          collection: {
            enabled: true,
            note: "test",
            config: {
              sitemaps: [`${origin}/sitemap.xml`],
              excludeUrlPatterns: ["gaming-pc"],
              minIntervalSeconds: 2,
              extraction: { visiblePriceSelector: "td.product-price" },
            },
          },
        },
      ],
      products: [
        {
          category: "cpu",
          manufacturer: "amd",
          name: "Ryzen 5 5600G",
          modelNumber: "100-100000252BOX",
          specs: {},
        },
        { category: "cpu", manufacturer: "amd", name: "Ryzen 7 5700G", specs: {} },
        {
          category: "storage",
          manufacturer: "kingston",
          name: "NV2 1TB",
          modelNumber: "SNV2S/1000G",
          specs: {},
        },
      ],
    },
    "test",
  );
});

afterAll(async () => {
  await handle?.close();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

const start = new Date("2026-12-13T00:00:00Z");
const hours = (count: number) => new Date(start.getTime() + count * 3_600_000);

function fetcher() {
  return new PoliteFetcher({
    userAgent: `${BOT_PRODUCT_TOKEN}/1.0 (test)`,
    productToken: BOT_PRODUCT_TOKEN,
    sleep: async () => undefined,
  });
}

async function run(at: Date, options: { discover?: boolean } = {}) {
  return runCollection(handle.db, {
    trigger: "test",
    fetcher: fetcher(),
    now: () => at,
    ...options,
  });
}

async function productId(name: string) {
  const [row] = await handle.db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.name, name));
  return row!.id;
}

async function offers(name: string) {
  const id = await productId(name);
  return (await loadStoreOffers(handle.db, [id], { code: "BD", currency: "BDT" })).get(id) ?? [];
}

describe("price collection from shop pages", () => {
  it("links the right pages from the sitemap and records what they show", async () => {
    const summary = await run(start);
    expect(summary.status).toBe("succeeded");
    expect(summary.shops[0]).toMatchObject({ slug: "fixture-shop", confirmed: 2 });

    const listings = await handle.db.select().from(retailerListings);
    const byUrl = new Map(listings.map((listing) => [new URL(listing.url).pathname, listing]));
    expect(byUrl.get("/amd-ryzen-5-5600g-processor")?.status).toBe("confirmed");
    expect(byUrl.get("/kingston-nv2-1tb-nvme-ssd")?.status).toBe("confirmed");
    // Bundles, other models and robots-disallowed pages are never linked or even read.
    expect(byUrl.has("/amd-ryzen-5-5600g-gaming-pc")).toBe(false);
    expect(byUrl.has("/amd-ryzen-5-5600gt-processor")).toBe(false);
    expect(requests.some((request) => request.path.startsWith("/private/"))).toBe(false);
    expect(requests.some((request) => request.path.includes("gaming-pc"))).toBe(false);
    expect(requests.every((request) => request.userAgent?.startsWith(BOT_PRODUCT_TOKEN))).toBe(
      true,
    );

    expect(await offers("Ryzen 5 5600G")).toMatchObject([
      {
        retailerSlug: "fixture-shop",
        price: { amountMinor: 1890000, currency: "BDT" },
        availability: "in_stock",
        kind: "scraped",
      },
    ]);
    // "To be announced" on the page means no price, whatever the page's hidden data says.
    expect(await offers("NV2 1TB")).toMatchObject([{ price: null, availability: "out_of_stock" }]);
  });

  it("records changes as history and moves only last-seen for unchanged values", async () => {
    setPage(
      "/amd-ryzen-5-5600g-processor",
      productPage("AMD Ryzen 5 5600G Processor", 18500, "InStock"),
    );
    expect((await run(hours(7), { discover: false })).shops[0]).toMatchObject({
      changed: 1,
      noPrice: 1,
    });
    expect((await run(hours(14), { discover: false })).shops[0]).toMatchObject({ unchanged: 1 });

    const history = await handle.db
      .select()
      .from(priceObservations)
      .where(eq(priceObservations.productId, await productId("Ryzen 5 5600G")));
    expect(history.map((row) => Number(row.amountMinor)).sort()).toEqual([1850000, 1890000]);
    const latest = history.find((row) => Number(row.amountMinor) === 1850000)!;
    expect(latest.lastSeenAt?.toISOString()).toBe(hours(14).toISOString());
    expect((await offers("Ryzen 5 5600G"))[0]?.price?.amountMinor).toBe(1850000);
  });

  it("holds an implausible jump until the next check shows it again", async () => {
    setPage(
      "/amd-ryzen-5-5600g-processor",
      productPage("AMD Ryzen 5 5600G Processor", 1850, "InStock"),
    );
    expect((await run(hours(21), { discover: false })).shops[0]).toMatchObject({ suspect: 1 });
    expect((await offers("Ryzen 5 5600G"))[0]?.price?.amountMinor).toBe(1850000);
    // Re-checked after an hour; the same value twice is accepted.
    expect((await run(hours(22), { discover: false })).shops[0]).toMatchObject({ changed: 1 });
    expect((await offers("Ryzen 5 5600G"))[0]?.price?.amountMinor).toBe(185000);
  });

  it("stops using a page that now shows another product, or disappeared", async () => {
    setPage(
      "/amd-ryzen-5-5600g-processor",
      productPage("AMD Ryzen 5 5600GT Processor", 17000, "InStock"),
    );
    pages.delete("/kingston-nv2-1tb-nvme-ssd");
    const summary = await run(hours(40), { discover: false });
    expect(summary.shops[0]).toMatchObject({ failed: 1, gone: 1 });
    const statuses = (await handle.db.select().from(retailerListings)).map(
      (listing) => listing.status,
    );
    expect(statuses.sort()).toEqual(["broken", "gone"]);
    expect(await offers("Ryzen 5 5600G")).toEqual([]);
  });

  it("leaves a shop alone for the run when it rate-limits us", async () => {
    await handle.db.update(retailerListings).set({ status: "confirmed", nextCheckAt: hours(0) });
    setPage("/amd-ryzen-5-5600g-processor", "slow down", 429);
    const before = requests.length;
    const summary = await run(hours(50), { discover: false });
    expect(summary.shops[0]).toMatchObject({ status: "blocked" });
    expect(requests.length - before).toBeLessThanOrEqual(3); // robots.txt + one page (+ none after the block)
    const [shop] = await handle.db
      .select()
      .from(retailers)
      .where(eq(retailers.slug, "fixture-shop"));
    expect(shop?.collectionBlockedUntil?.getTime()).toBeGreaterThan(hours(50).getTime());
  });

  it("never runs twice at the same time", async () => {
    expect(
      await acquireLease(handle.db, "price-collection", "someone-else", 60_000, hours(80)),
    ).toBe(true);
    expect(await run(hours(80))).toMatchObject({ status: "skipped" });
    await releaseLease(handle.db, "price-collection", "someone-else");
  });
});

describe("re-checking part-number links", () => {
  it("sends a link confirmed by page text back to review", async () => {
    const id = await productId("NV2 1TB");
    const [shop] = await handle.db
      .select()
      .from(retailers)
      .where(eq(retailers.slug, "fixture-shop"));
    await handle.db.insert(retailerListings).values({
      productId: id,
      retailerId: shop!.id,
      url: `${origin}/kingston-nv1-500gb`,
      status: "confirmed",
      matchMethod: "auto",
      matchReasons: ["box part number found on the page"],
      externalTitle: "Kingston NV1 500GB",
    });
    await handle.db
      .update(retailers)
      .set({ collectionBlockedUntil: null })
      .where(eq(retailers.id, shop!.id));
    pages.set("/robots.txt", { status: 200, body: "User-agent: *\nAllow: /\n" });
    const summary = await run(hours(200), { discover: false });
    expect(summary.shops[0]?.rechecked).toBe(1);
    const [listing] = await handle.db
      .select()
      .from(retailerListings)
      .where(eq(retailerListings.url, `${origin}/kingston-nv1-500gb`));
    expect(listing?.status).toBe("candidate");
  });
});
