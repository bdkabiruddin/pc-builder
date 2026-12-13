import { z } from "zod";
import type { Availability } from "./prices";

/**
 * Configuration for collecting prices from one shop's product pages (D-022). Lives in the catalog
 * data (retailers.json), reviewed like any other data change. Selectors are simple CSS selectors
 * (tag, #id, .class, [attr] or [attr=value], joined by spaces for descendants).
 */
export const ExtractionConfig = z.object({
  /** Element with the price a shopper sees. Used to detect "to be announced" (no price). */
  visiblePriceSelector: z.string().min(1).max(200).optional(),
  /** Fallbacks for pages without structured product data. */
  priceSelector: z.string().min(1).max(200).optional(),
  availabilitySelector: z.string().min(1).max(200).optional(),
  titleSelector: z.string().min(1).max(200).optional(),
});
export type ExtractionConfig = z.infer<typeof ExtractionConfig>;

export const RetailerCollectionConfig = z.object({
  /** Sitemaps (or sitemap indexes) listing the shop's product pages. Search pages are never used. */
  sitemaps: z.array(z.url()).min(1).max(20),
  /** URL path fragments that are never a single component (bundles, ready-made PCs, laptops). */
  excludeUrlPatterns: z.array(z.string().min(1).max(100)).max(50).default([]),
  /** Minimum seconds between two requests to this shop (raised by a robots.txt crawl-delay). */
  minIntervalSeconds: z.number().int().min(2).max(600).default(6),
  /** How often each product page is checked. */
  refreshHours: z.number().int().min(1).max(168).default(6),
  extraction: ExtractionConfig.default({}),
});
export type RetailerCollectionConfig = z.infer<typeof RetailerCollectionConfig>;

const SCHEMA_AVAILABILITY: Readonly<Record<string, Availability>> = {
  instock: "in_stock",
  instoreonly: "in_stock",
  onlineonly: "in_stock",
  limitedavailability: "limited",
  preorder: "preorder",
  presale: "preorder",
  backorder: "preorder",
  outofstock: "out_of_stock",
  soldout: "out_of_stock",
  discontinued: "out_of_stock",
};

const TEXT_AVAILABILITY: readonly (readonly [RegExp, Availability])[] = [
  [
    /\b(out of stock|stock ?out|sold ?out|not available|unavailable|discontinued)\b/i,
    "out_of_stock",
  ],
  [/\b(up ?coming|coming soon|to be announced)\b/i, "out_of_stock"],
  [/\b(pre-?order|pre ?book(ing)?)\b/i, "preorder"],
  [/\b(limited stock|few left|only \d+ left|low stock)\b/i, "limited"],
  [/\b(in stock|stock available|available)\b/i, "in_stock"],
];

/** Maps schema.org availability URLs and shop wording ("Stock Out", "Upcoming") to our states. */
export function normalizeAvailability(value: string | null | undefined): Availability | null {
  if (!value) return null;
  const trimmed = value.trim();
  const schema =
    /schema\.org\\?\/([A-Za-z]+)/.exec(trimmed)?.[1] ??
    (/^[A-Za-z]+$/.test(trimmed) ? trimmed : null);
  if (schema) {
    const mapped = SCHEMA_AVAILABILITY[schema.toLowerCase()];
    if (mapped) return mapped;
  }
  for (const [pattern, availability] of TEXT_AVAILABILITY) {
    if (pattern.test(trimmed)) return availability;
  }
  return null;
}
