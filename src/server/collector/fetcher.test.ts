import { describe, expect, it } from "vitest";
import { PoliteFetcher } from "./fetcher";

type Route = { status: number; body?: string; headers?: Record<string, string> };

function fakeShop(routes: Record<string, Route>) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let clock = 0;
  const fetcher = new PoliteFetcher({
    userAgent: "TestBot/1.0",
    productToken: "TestBot",
    defaultIntervalMs: 1000,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    fetchImpl: (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(new URL(url).pathname + new URL(url).search);
      const route = routes[new URL(url).pathname] ?? { status: 404, body: "nf" };
      return new Response(route.body ?? "", { status: route.status, headers: route.headers });
    }) as typeof fetch,
  });
  return { fetcher, calls, sleeps };
}

describe("PoliteFetcher", () => {
  it("waits between requests to a host, honouring a longer crawl-delay", async () => {
    const shop = fakeShop({
      "/robots.txt": { status: 200, body: "User-agent: *\nCrawl-delay: 5\nDisallow: /cart" },
      "/a": { status: 200, body: "A" },
      "/b": { status: 200, body: "B" },
    });
    shop.fetcher.setMinInterval("https://shop.example", 2000);
    expect(await shop.fetcher.get("https://shop.example/a")).toMatchObject({
      kind: "ok",
      body: "A",
    });
    await shop.fetcher.get("https://shop.example/b");
    expect(shop.sleeps.every((ms) => ms >= 5000)).toBe(true);
    expect(shop.sleeps.length).toBeGreaterThanOrEqual(2);
  });

  it("never requests what robots.txt disallows", async () => {
    const shop = fakeShop({
      "/robots.txt": { status: 200, body: "User-agent: *\nDisallow: /search" },
    });
    expect(await shop.fetcher.get("https://shop.example/search?q=x")).toEqual({
      kind: "robots_disallowed",
    });
    expect(shop.calls).toEqual(["/robots.txt"]);
  });

  it("treats a blocked robots.txt or a challenge page as a block, and stops", async () => {
    const blocked = fakeShop({
      "/robots.txt": { status: 403, body: "<title>Attention Required! | Cloudflare</title>" },
    });
    expect(await blocked.fetcher.get("https://shop.example/a")).toMatchObject({ kind: "blocked" });
    expect(blocked.calls).toEqual(["/robots.txt"]);

    const limited = fakeShop({
      "/robots.txt": { status: 404 },
      "/a": { status: 429 },
      "/b": { status: 200 },
    });
    expect(await limited.fetcher.get("https://shop.example/a")).toMatchObject({ kind: "blocked" });
    expect(await limited.fetcher.get("https://shop.example/b")).toMatchObject({ kind: "blocked" });
    expect(limited.calls).toEqual(["/robots.txt", "/a"]);
  });

  it("follows same-site redirects only", async () => {
    const shop = fakeShop({
      "/robots.txt": { status: 404 },
      "/old": { status: 301, headers: { location: "/new" } },
      "/new": { status: 200, body: "N" },
      "/away": { status: 302, headers: { location: "https://elsewhere.example/x" } },
    });
    expect(await shop.fetcher.get("https://shop.example/old")).toMatchObject({
      kind: "ok",
      body: "N",
    });
    expect(await shop.fetcher.get("https://shop.example/away")).toMatchObject({ kind: "error" });
  });

  it("reports missing pages and retries a server error once", async () => {
    const shop = fakeShop({ "/robots.txt": { status: 404 }, "/err": { status: 500 } });
    expect(await shop.fetcher.get("https://shop.example/gone")).toMatchObject({
      kind: "not_found",
      status: 404,
    });
    expect(await shop.fetcher.get("https://shop.example/err")).toMatchObject({
      kind: "error",
      status: 500,
    });
    expect(shop.calls.filter((path) => path === "/err")).toHaveLength(2);
  });
});

describe("toShopOrigin", () => {
  it("maps http and bare-domain URLs of the same shop to its configured origin", async () => {
    const { toShopOrigin } = await import("./sitemaps");
    expect(toShopOrigin("https://ryans.com/product-sitemap.xml", "https://www.ryans.com")).toBe(
      "https://www.ryans.com/product-sitemap.xml",
    );
    expect(toShopOrigin("http://www.shop.example/a?b=1", "https://www.shop.example")).toBe(
      "https://www.shop.example/a?b=1",
    );
    expect(toShopOrigin("https://other.example/a", "https://www.shop.example")).toBeNull();
  });
});
