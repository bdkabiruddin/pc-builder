import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { importCatalog } from "@/server/catalog/seed-import";
import { PoliteFetcher } from "@/server/collector/fetcher";
import { CATALOG_BOT_TOKEN, runCatalogSync } from "@/server/collector/official-sync";
import type { DatabaseHandle } from "@/server/db/client";
import { manufacturerPages, products, retailerListings, retailers } from "@/server/db/schema";
import { createTestDatabase } from "@tests/support/db";

/** A fake manufacturer site with a sitemap and official product pages. */
const pages = new Map<string, string>();
const requested: string[] = [];
let server: Server;
let origin: string;
let handle: DatabaseHandle;

function officialPage(name: string, image: string, mpn?: string): string {
  return `<html><head><meta property="og:image" content="/img/logo.png"><script type="application/ld+json">{"@type":"Product","name":"${name}","image":"${image}"${mpn ? `,"mpn":"${mpn}"` : ""}}</script></head><body><h1>${name}</h1></body></html>`;
}

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? "/";
    requested.push(path);
    const body = pages.get(path);
    response.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    response.end(body ?? "not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const paths = [
    "/products/motherboards/tuf-gaming-b650-plus/",
    "/products/motherboards/rog-strix-b850-f-gaming-wifi/",
    "/products/motherboards/prime-b650m-a-best-price/",
    "/products/memory/fury-beast-ddr4/",
    "/support/faq/",
    "/products/motherboards/rog-strix-b850-e-gaming-wifi/",
  ];
  pages.set("/robots.txt", "User-agent: *\nAllow: /\n");
  pages.set(
    "/sitemap.xml",
    `<urlset>${paths.map((path) => `<url><loc>${origin}${path}</loc></url>`).join("")}</urlset>`,
  );
  pages.set(
    paths[0]!,
    officialPage("ACME TUF GAMING B650-PLUS™", "https://cdn.acme.example/tuf.png", "90MB1BY0"),
  );
  pages.set(
    paths[1]!,
    officialPage(
      "ACME ROG STRIX B850-F GAMING WIFI",
      "https://cdn.acme.example/b850f.png",
      "90MB1IV0",
    ),
  );
  pages.set(
    paths[2]!,
    officialPage("PRIME B650M-A Best Price in BD", "https://cdn.acme.example/prime.png"),
  );
  pages.set(
    paths[3]!,
    officialPage("ACME FURY Beast DDR4 Memory", "https://cdn.acme.example/fury.png"),
  );
  // Lists another product's part number in its body ("related products"): must not count.
  pages.set(
    "/products/motherboards/rog-strix-b850-e-gaming-wifi/",
    officialPage("ACME ROG STRIX B850-E GAMING WIFI", "https://cdn.acme.example/b850e.png").replace(
      "</body>",
      "<aside>Related: TUF GAMING B650-PLUS (90MB1BY0)</aside></body>",
    ),
  );
  pages.set("/support/faq/", "<h1>FAQ</h1>");

  handle = await createTestDatabase();
  await importCatalog(
    handle.db,
    {
      source: {
        kind: "manufacturer",
        name: "Sync test",
        verification: "unverified",
        confidence: "medium",
      },
      manufacturers: [
        {
          slug: "acme",
          name: "ACME",
          catalogSync: {
            enabled: true,
            note: "test",
            config: {
              sitemaps: [`${origin}/sitemap.xml`],
              categories: [
                { category: "motherboard", pathPattern: "^/products/motherboards/" },
                { category: "memory", pathPattern: "^/products/memory/", family: true },
              ],
              minIntervalSeconds: 2,
            },
          },
        },
      ],
      retailers: [{ slug: "dhaka-shop", name: "Dhaka Shop", region: "BD" }],
      products: [
        {
          category: "motherboard",
          manufacturer: "acme",
          name: "TUF GAMING B650-PLUS",
          modelNumber: "90MB1BY0",
          specs: {},
        },
        {
          category: "memory",
          manufacturer: "acme",
          name: "FURY Beast DDR4-3200 16GB (2x8GB) CL16",
          productLine: "FURY Beast",
          specs: { "memory.type": "DDR4" },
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

const run = (at: Date) =>
  runCatalogSync(handle.db, {
    trigger: "test",
    now: () => at,
    fetcher: new PoliteFetcher({
      userAgent: `${CATALOG_BOT_TOKEN}/1.0 (test)`,
      productToken: CATALOG_BOT_TOKEN,
      sleep: async () => undefined,
    }),
  });

async function product(slug: string) {
  const [row] = await handle.db.select().from(products).where(eq(products.slug, slug));
  return row;
}

describe("catalog sync from official pages", () => {
  it("links existing products, adds new models as drafts, and holds unclear names", async () => {
    const summary = await run(new Date("2026-12-13T00:00:00Z"));
    expect(summary.status).toBe("succeeded");
    expect(summary.manufacturers[0]).toMatchObject({ linked: 2, created: 2, createdCandidates: 1 });
    // A part number in the page body (related products) is not this page's product.
    expect((await product("acme-rog-strix-b850-e-gaming-wifi"))?.recordStatus).toBe("draft");

    const tuf = await product("acme-tuf-gaming-b650-plus");
    expect(tuf).toMatchObject({
      manufacturerUrl: `${origin}/products/motherboards/tuf-gaming-b650-plus/`,
      imageUrl: "https://cdn.acme.example/tuf.png",
      officialTitle: "ACME TUF GAMING B650-PLUS™",
    });
    // A family page gives memory its official link and image, but never creates products.
    const fury = await product("acme-fury-beast-ddr4-3200-16gb-2x8gb-cl16");
    expect(fury?.manufacturerUrl).toBe(`${origin}/products/memory/fury-beast-ddr4/`);

    const draft = await product("acme-rog-strix-b850-f-gaming-wifi");
    expect(draft).toMatchObject({
      name: "ROG STRIX B850-F GAMING WIFI",
      modelNumber: "90MB1IV0",
      recordStatus: "draft",
      origin: "official",
      imageUrl: "https://cdn.acme.example/b850f.png",
    });
    const held = await handle.db
      .select()
      .from(manufacturerPages)
      .where(eq(manufacturerPages.status, "candidate"));
    expect(held.map((page) => page.name)).toEqual(["PRIME B650M-A Best Price in BD"]);
    expect(requested).not.toContain("/support/faq/");
  });

  it("publishes a draft once a shop in the default country sells it", async () => {
    const draft = await product("acme-rog-strix-b850-f-gaming-wifi");
    const [shop] = await handle.db.select().from(retailers).where(eq(retailers.slug, "dhaka-shop"));
    await handle.db.insert(retailerListings).values({
      productId: draft!.id,
      retailerId: shop!.id,
      url: "https://dhaka-shop.example/rog-strix-b850-f",
      status: "confirmed",
      matchMethod: "auto",
    });
    const before = requested.length;
    const summary = await run(new Date("2026-12-14T00:00:00Z"));
    expect(summary.manufacturers[0]).toMatchObject({ published: 1, created: 0 });
    expect((await product("acme-rog-strix-b850-f-gaming-wifi"))?.recordStatus).toBe("published");
    // Pages already read are not read again: only robots.txt and the sitemap.
    expect(requested.slice(before)).toEqual(["/robots.txt", "/sitemap.xml"]);
  });
});

describe("re-checking part-number links", () => {
  it("unlinks a page whose part number only starts with ours", async () => {
    const [tuf] = await handle.db
      .select()
      .from(products)
      .where(eq(products.slug, "acme-tuf-gaming-b650-plus"));
    const wrongUrl = `${origin}/products/motherboards/tuf-gaming-b650-plus-90mb1by0c/`;
    await handle.db
      .update(products)
      .set({ manufacturerUrl: wrongUrl, imageUrl: "https://cdn.acme.example/wrong.png" })
      .where(eq(products.id, tuf!.id));
    await handle.db.insert(manufacturerPages).values({
      manufacturerId: tuf!.manufacturerId,
      url: wrongUrl,
      status: "linked",
      productId: tuf!.id,
      title: "TUF GAMING B650-PLUS (90MB1BY0C)",
      modelNumber: "90MB1BY0C",
      reasons: ["box part number found on the official page"],
      checkedAt: new Date("2026-12-14T00:00:00Z"),
    });
    const summary = await run(new Date("2026-12-15T00:00:00Z"));
    expect(summary.manufacturers[0]?.rechecked).toBe(1);
    // Unlinked, then linked again to the exact page in the same run.
    expect((await product("acme-tuf-gaming-b650-plus"))?.manufacturerUrl).toBe(
      `${origin}/products/motherboards/tuf-gaming-b650-plus/`,
    );
    const [page] = await handle.db
      .select()
      .from(manufacturerPages)
      .where(eq(manufacturerPages.url, wrongUrl));
    expect(page?.status).toBe("candidate");
  });
});

describe("catalog data re-imports and dead runs", () => {
  it("keeps an official link found by the job when the data has none", async () => {
    const before = await product("acme-tuf-gaming-b650-plus");
    expect(before?.manufacturerUrl).toBeTruthy();
    await importCatalog(
      handle.db,
      {
        source: {
          kind: "manufacturer",
          name: "Sync test",
          verification: "unverified",
          confidence: "medium",
        },
        products: [
          {
            category: "motherboard",
            manufacturer: "acme",
            name: "TUF GAMING B650-PLUS",
            modelNumber: "90MB1BY0",
            specs: {},
          },
        ],
      },
      "test",
    );
    expect((await product("acme-tuf-gaming-b650-plus"))?.manufacturerUrl).toBe(
      before?.manufacturerUrl,
    );
  });

  it("closes runs left 'running' by a process that stopped, and frees leases quickly", async () => {
    const { collectionRuns, jobLeases } = await import("@/server/db/schema");
    const { renewLease } = await import("@/server/collector/lease");
    await handle.db
      .insert(collectionRuns)
      .values({ job: "catalog-sync", trigger: "test", status: "running" });
    await run(new Date("2026-12-16T00:00:00Z"));
    const runs = await handle.db
      .select()
      .from(collectionRuns)
      .where(eq(collectionRuns.job, "catalog-sync"));
    expect(runs.filter((row) => row.status === "running")).toEqual([]);
    expect(runs.some((row) => row.error === "the process stopped before the run finished")).toBe(
      true,
    );
    expect(await handle.db.select().from(jobLeases)).toEqual([]); // released after the run
    expect(await renewLease(handle.db, "catalog-sync", "nobody", 60_000, new Date())).toBe(false);
  });
});
