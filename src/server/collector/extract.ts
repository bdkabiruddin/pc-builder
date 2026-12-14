import "server-only";
import type { Document } from "domhandler";
import { DomUtils } from "htmlparser2";
import { type ExtractionConfig, normalizeAvailability } from "@/domain/pricing/collection";
import { parsePriceText, parseStructuredPrice } from "@/domain/pricing/price-text";
import type { Availability } from "@/domain/pricing/prices";
import { attrOf, parseHtml, selectAll, selectFirst, textOf } from "./html";

export interface ExtractedOffer {
  /** Major units; null when the page shows no price. */
  readonly amount: number | null;
  readonly currency: string | null;
  readonly availability: Availability | null;
  /** The shop's own title and identifiers: for matching and review only. */
  readonly title: string | null;
  readonly sku: string | null;
  readonly mpn: string | null;
  /** Where each value came from, for diagnostics. */
  readonly sources: readonly string[];
  /** Visible page text (capped), used to look for the box part number when matching. */
  readonly pageText: string;
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function typeIs(node: Record<string, Json>, wanted: string): boolean {
  return asArray(node["@type"] as Json).some(
    (type) => typeof type === "string" && type.toLowerCase() === wanted,
  );
}

/** Every JSON-LD node of type Product, including inside @graph and arrays. */
function jsonLdProducts(document: Document): Record<string, Json>[] {
  const products: Record<string, Json>[] = [];
  const visit = (value: Json, depth: number) => {
    if (depth > 6 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, depth + 1);
      return;
    }
    if (typeIs(value, "product")) products.push(value);
    for (const key of ["@graph", "mainEntity", "itemListElement"]) {
      if (key in value) visit(value[key] as Json, depth + 1);
    }
  };
  for (const script of selectAll(document, "script[type=application/ld+json]")) {
    const raw = DomUtils.textContent(script).trim();
    if (!raw || raw.length > 500_000) continue;
    try {
      visit(JSON.parse(raw) as Json, 0);
    } catch {
      // Malformed JSON-LD is common; other sources are tried next.
    }
  }
  return products;
}

function stringValue(value: Json | undefined): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number") return String(value);
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.name === "string"
  ) {
    return value.name;
  }
  return null;
}

export function extractOffer(html: string, config: ExtractionConfig = {}): ExtractedOffer {
  const document = parseHtml(html);
  const sources: string[] = [];
  let amount: number | null = null;
  let currency: string | null = null;
  let availability: Availability | null = null;
  let title: string | null = null;
  let sku: string | null = null;
  let mpn: string | null = null;

  // 1. JSON-LD Product → offers (Offer or AggregateOffer).
  const product = jsonLdProducts(document)[0];
  if (product) {
    title = stringValue(product.name);
    sku = stringValue(product.sku);
    mpn = stringValue(product.mpn);
    for (const offer of asArray(product.offers as Json).filter(
      (entry): entry is Record<string, Json> =>
        !!entry && typeof entry === "object" && !Array.isArray(entry),
    )) {
      const price = parseStructuredPrice(offer.price ?? offer.lowPrice);
      if (amount === null && price !== null) {
        amount = price;
        currency = stringValue(offer.priceCurrency);
        sources.push("json-ld price");
      }
      if (availability === null) {
        availability = normalizeAvailability(stringValue(offer.availability));
        if (availability) sources.push("json-ld availability");
      }
    }
  }

  // 2. Microdata.
  if (amount === null) {
    const priceElement = selectFirst(document, "[itemprop=price]");
    const price = parseStructuredPrice(attrOf(priceElement, "content") ?? textOf(priceElement));
    if (price !== null) {
      amount = price;
      currency = attrOf(selectFirst(document, "[itemprop=priceCurrency]"), "content");
      sources.push("microdata price");
    }
  }
  if (availability === null) {
    const element = selectFirst(document, "[itemprop=availability]");
    availability = normalizeAvailability(
      attrOf(element, "href") ?? attrOf(element, "content") ?? textOf(element),
    );
    if (availability) sources.push("microdata availability");
  }
  sku ??= attrOf(selectFirst(document, "[itemprop=sku]"), "content") ?? null;
  mpn ??= attrOf(selectFirst(document, "[itemprop=mpn]"), "content") ?? null;

  // 3. Product meta tags.
  if (amount === null) {
    const price = parseStructuredPrice(
      attrOf(selectFirst(document, "meta[property=product:price:amount]"), "content"),
    );
    if (price !== null) {
      amount = price;
      currency = attrOf(selectFirst(document, "meta[property=product:price:currency]"), "content");
      sources.push("meta price");
    }
  }
  if (availability === null) {
    availability = normalizeAvailability(
      attrOf(selectFirst(document, "meta[property=product:availability]"), "content"),
    );
    if (availability) sources.push("meta availability");
  }

  // 4. Shop-specific selectors.
  if (amount === null && config.priceSelector) {
    amount = parsePriceText(textOf(selectFirst(document, config.priceSelector)));
    if (amount !== null) sources.push("selector price");
  }
  if (availability === null && config.availabilitySelector) {
    availability = normalizeAvailability(
      textOf(selectFirst(document, config.availabilitySelector)),
    );
    if (availability) sources.push("selector availability");
  }
  title ??= config.titleSelector
    ? textOf(selectFirst(document, config.titleSelector)) || null
    : null;
  title ??= textOf(selectFirst(document, "h1")) || null;

  // What a shopper sees wins: "To be announced" means there is no price, whatever the page data says.
  if (config.visiblePriceSelector) {
    const visible = selectFirst(document, config.visiblePriceSelector);
    if (visible && parsePriceText(textOf(visible)) === null) {
      if (amount !== null) sources.push("visible price shows none");
      amount = null;
    }
  }

  const body = selectFirst(document, "body");
  return {
    amount,
    currency: currency?.toUpperCase() ?? null,
    availability,
    title,
    sku,
    mpn,
    sources,
    pageText: textOf(body ?? document).slice(0, 100_000),
  };
}

export interface OfficialPageInfo {
  /** The product name as the page states it (JSON-LD name, else og:title, else h1, else <title>). */
  readonly title: string | null;
  /** Absolute https URL of the main product image, or null. */
  readonly imageUrl: string | null;
  readonly mpn: string | null;
  readonly sku: string | null;
  readonly pageText: string;
}

/** Site logos and icons are often the page's share image: never use them as a product photo. */
const NOT_A_PRODUCT_IMAGE =
  /logo|favicon|icon|placeholder|default[-_]?(?:image|og)|share[-_]?image/i;

function absoluteHttps(value: string | null | undefined, pageUrl: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim(), pageUrl);
    if (url.protocol !== "https:" || url.href.length > 1000) return null;
    if (NOT_A_PRODUCT_IMAGE.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

function imageValue(value: Json | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return imageValue(value[0]);
  if (value && typeof value === "object" && typeof value.url === "string") return value.url;
  return null;
}

/** Official name, image and identifiers from a manufacturer's product page (D-023). */
export function extractOfficialPage(html: string, pageUrl: string): OfficialPageInfo {
  const document = parseHtml(html);
  const product = jsonLdProducts(document)[0];
  const meta = (property: string) =>
    attrOf(selectFirst(document, `meta[property=${property}]`), "content") ??
    attrOf(selectFirst(document, `meta[name=${property}]`), "content");
  const title =
    stringValue(product?.name) ??
    meta("og:title") ??
    (textOf(selectFirst(document, "h1")) || null) ??
    (textOf(selectFirst(document, "title")) || null);
  const image =
    absoluteHttps(imageValue(product?.image as Json | undefined), pageUrl) ??
    absoluteHttps(meta("og:image"), pageUrl) ??
    absoluteHttps(meta("twitter:image"), pageUrl);
  const body = selectFirst(document, "body");
  return {
    title: title?.replace(/\s+/g, " ").trim() || null,
    imageUrl: image,
    mpn: stringValue(product?.mpn) ?? null,
    sku: stringValue(product?.sku) ?? null,
    pageText: textOf(body ?? document).slice(0, 100_000),
  };
}
