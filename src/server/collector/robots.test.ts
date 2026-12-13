import { describe, expect, it } from "vitest";
import { parseRobots } from "./robots";

const STARTECH_LIKE = `User-agent: *
Allow: /
Disallow: /*?product_id=
Disallow: /product/search?*
sitemap:https://shop.example/sitemap.xml`;

describe("parseRobots", () => {
  it("allows product pages and blocks site search", () => {
    const robots = parseRobots(STARTECH_LIKE, "PCBuilderPriceBot");
    expect(robots.isAllowed("/amd-ryzen-5-5600g-processor")).toBe(true);
    expect(robots.isAllowed("/product/search?search=5600g")).toBe(false);
    expect(robots.isAllowed("/index.php?product_id=1")).toBe(false);
    expect(robots.isAllowed("/robots.txt")).toBe(true);
  });

  it("uses the group for our bot when there is one, with its crawl-delay", () => {
    const robots = parseRobots(
      `User-agent: *\nDisallow: /\n\nUser-agent: PCBuilderPriceBot\nAllow: /products/\nDisallow: /\nCrawl-delay: 10`,
      "PCBuilderPriceBot/1.0",
    );
    expect(robots.isAllowed("/products/a")).toBe(true);
    expect(robots.isAllowed("/cart")).toBe(false);
    expect(robots.crawlDelaySeconds).toBe(10);
  });

  it("applies longest match, Allow on ties, and $ anchors", () => {
    const robots = parseRobots(
      `User-agent: *\nDisallow: /search\nAllow: /search-tips\nDisallow: /*.pdf$\nAllow: /a\nDisallow: /a`,
      "bot",
    );
    expect(robots.isAllowed("/search?q=x")).toBe(false);
    expect(robots.isAllowed("/search-tips")).toBe(true);
    expect(robots.isAllowed("/file.pdf")).toBe(false);
    expect(robots.isAllowed("/file.pdf?x=1")).toBe(true);
    expect(robots.isAllowed("/a")).toBe(true);
  });

  it("blocks everything for Disallow: / and groups several agents", () => {
    const robots = parseRobots(
      `User-agent: Googlebot\nUser-agent: *\nDisallow: /`,
      "PCBuilderPriceBot",
    );
    expect(robots.isAllowed("/anything")).toBe(false);
    expect(parseRobots("", "bot").isAllowed("/x")).toBe(true);
  });
});
