import { describe, expect, it } from "vitest";
import { extractOffer } from "./extract";
import { parseHtml, selectAll, SelectorError } from "./html";

// Markup modelled on the patterns seen on Bangladeshi shop pages (2026-12-13), not copies of them.
const MICRODATA_IN_STOCK = `<html><head><meta property="product:price:amount" content="14500.0000"></head><body>
<h1 itemprop="name" class="product-name">AMD Ryzen 5 7500F Processor</h1>
<link itemprop="availability" href="http://schema.org/InStock"/><meta itemprop="priceCurrency" content="BDT" /><meta itemprop="price" content="13999.0000" />
<table><tr><td class="product-info-data product-price"><ins>13,999৳</ins><del>14,500৳</del></td></tr></table></body></html>`;

const MICRODATA_TBA = MICRODATA_IN_STOCK.replace("InStock", "OutOfStock").replace(
  "<ins>13,999৳</ins><del>14,500৳</del>",
  "To be announced",
);

const JSON_LD_ESCAPED = `<script type="application/ld+json">{"@context":"https:\\/\\/schema.org","@graph":[{"@type":"BreadcrumbList"},{"@type":["Product"],"name":"AMD Ryzen 5 7500F 3.7GHz-5.0GHz AM5 Socket Processor","sku":"AMD-7500F","mpn":"100-100000597MPK","offers":[{"@type":"Offer","price":"14500","priceCurrency":"BDT","availability":"https:\\/\\/schema.org\\/InStock"}]}]}</script><h1>AMD Ryzen 5 7500F</h1>`;

const ZERO_PRICE = `<script type="application/ld+json">{"@type":"Product","name":"AMD Ryzen 5 7500F Processor","offers":{"@type":"Offer","price":"0.00","priceCurrency":"BDT","availability":"http:\\/\\/schema.org\\/OutOfStock"}}</script>`;

describe("extractOffer", () => {
  const config = { visiblePriceSelector: "td.product-price" };

  it("reads microdata and keeps the price the shopper sees", () => {
    expect(extractOffer(MICRODATA_IN_STOCK, config)).toMatchObject({
      amount: 13999,
      currency: "BDT",
      availability: "in_stock",
      title: "AMD Ryzen 5 7500F Processor",
    });
  });

  it("records no price when the visible price is 'To be announced'", () => {
    const offer = extractOffer(MICRODATA_TBA, config);
    expect(offer.amount).toBeNull();
    expect(offer.availability).toBe("out_of_stock");
    expect(offer.sources).toContain("visible price shows none");
  });

  it("reads JSON-LD inside @graph with escaped URLs, SKU and part number", () => {
    expect(extractOffer(JSON_LD_ESCAPED)).toMatchObject({
      amount: 14500,
      currency: "BDT",
      availability: "in_stock",
      sku: "AMD-7500F",
      mpn: "100-100000597MPK",
    });
  });

  it("treats a zero price as no price and falls back to selectors", () => {
    expect(extractOffer(ZERO_PRICE)).toMatchObject({ amount: null, availability: "out_of_stock" });
    const plain = `<h1>Kit</h1><span class="price">৳ 1,23,400</span><span class="stock">Stock Out</span>`;
    expect(
      extractOffer(plain, { priceSelector: "span.price", availabilitySelector: ".stock" }),
    ).toMatchObject({ amount: 123400, availability: "out_of_stock", title: "Kit" });
  });

  it("survives malformed JSON-LD", () => {
    expect(
      extractOffer(`<script type="application/ld+json">{oops</script><h1>X</h1>`),
    ).toMatchObject({
      amount: null,
      title: "X",
    });
  });
});

describe("simple selectors", () => {
  const document = parseHtml(
    `<div id="a" class="box main"><p class="x">1</p><section><p class="x y" data-k="v">2</p></section></div><p class="x">3</p>`,
  );

  it("supports tag, id, class, attribute and descendant selectors", () => {
    expect(selectAll(document, "p.x")).toHaveLength(3);
    expect(selectAll(document, "#a p.x")).toHaveLength(2);
    expect(selectAll(document, "div.box.main section p")).toHaveLength(1);
    expect(selectAll(document, "[data-k=v]")).toHaveLength(1);
    expect(selectAll(document, "p[data-k]")).toHaveLength(1);
  });

  it("rejects selector syntax it does not support", () => {
    expect(() => selectAll(document, "div > p")).toThrow(SelectorError);
    expect(() => selectAll(document, "p:first-child")).toThrow(SelectorError);
  });
});

describe("extractOfficialPage", () => {
  it("prefers JSON-LD name and image, resolving relative image paths", async () => {
    const { extractOfficialPage } = await import("./extract");
    const html = `<head><meta property="og:title" content="Marketing title"><meta property="og:image" content="/img/og.png"></head>
      <script type="application/ld+json">{"@type":"Product","name":"AMD Ryzen™ 5 5600G","image":["/img/5600g.png"],"mpn":"100-100000252BOX"}</script>`;
    expect(extractOfficialPage(html, "https://www.amd.example/en/p/5600g")).toMatchObject({
      title: "AMD Ryzen™ 5 5600G",
      imageUrl: "https://www.amd.example/img/5600g.png",
      mpn: "100-100000252BOX",
    });
  });

  it("never uses a site logo as the product image", async () => {
    const { extractOfficialPage } = await import("./extract");
    const html = `<meta property="og:title" content="LANCOOL 216"><meta property="og:image" content="https://cdn.example/uploads/cropped-logo_w-4.png">`;
    expect(
      extractOfficialPage(html, "https://lian-li.example/product/lancool-216/").imageUrl,
    ).toBeNull();
  });

  it("falls back to Open Graph and refuses non-https images", async () => {
    const { extractOfficialPage } = await import("./extract");
    const html = `<head><meta property="og:title" content="TUF GAMING B650-PLUS WIFI | ASUS"><meta property="og:image" content="http://cdn.example/x.png"></head><h1>Ignored</h1>`;
    expect(extractOfficialPage(html, "https://www.asus.example/p")).toMatchObject({
      title: "TUF GAMING B650-PLUS WIFI | ASUS",
      imageUrl: null,
    });
  });
});
