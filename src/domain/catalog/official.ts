import { z } from "zod";
import { CATEGORY_CODES } from "../hardware/categories";

/**
 * Official manufacturer pages (D-023): where a product's official name, part number, image and
 * link come from, and how new components are found. Configured per manufacturer in the catalog
 * data; read politely like shop pages (D-022 rules).
 */
export const ManufacturerSyncConfig = z.object({
  /** Sitemaps (or indexes) of the manufacturer's product pages. */
  sitemaps: z.array(z.url()).min(1).max(20),
  /**
   * In a sitemap index, follow only children whose URL matches this regular expression (e.g. one
   * region of ASUS's 13,000 regional sitemaps, or Shopify's product sitemaps without a locale).
   */
  sitemapChildPattern: z.string().min(1).max(200).optional(),
  /**
   * Which product pages belong to which category: a regular expression tested against the URL
   * path. Pages matching none are ignored (laptops, phones, other product lines).
   */
  categories: z
    .array(
      z.object({
        category: z.enum(CATEGORY_CODES),
        pathPattern: z.string().min(1).max(200),
        /** Create new products from these pages (false: only link existing products). */
        discover: z.boolean().default(true),
        /**
         * One page per product family (every capacity or wattage on one page, as memory, SSD and
         * some PSU makers do): matched without capacity, wattage or speed, and never used to
         * create products.
         */
        family: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(30),
  /** Path fragments never used (support pages, regional duplicates, discontinued archives…). */
  excludeUrlPatterns: z.array(z.string().min(1).max(100)).max(50).default([]),
  /** Brand spellings removed from the start of official titles ("AMD", "CORSAIR"). */
  nameAliases: z.array(z.string().min(1).max(60)).max(10).default([]),
  /** Regular expressions removed from official titles (marketing suffixes like " Desktop Processor"). */
  stripTitlePatterns: z.array(z.string().min(1).max(200)).max(30).default([]),
  minIntervalSeconds: z.number().int().min(2).max(600).default(6),
  /** Sitemap files read per run (ASUS Bangladesh has over 100). */
  maxSitemapFiles: z.number().int().min(1).max(200).default(60),
  /** New product pages read per run (discovery); linking existing products is budgeted separately. */
  discoveryPagesPerRun: z.number().int().min(0).max(500).default(30),
  /**
   * When an automatically added product goes live: once a shop in the default country is confirmed
   * to sell it, or never (a person publishes it).
   */
  autoPublish: z.enum(["when_sold_in_region", "never"]).default("when_sold_in_region"),
});
export type ManufacturerSyncConfig = z.infer<typeof ManufacturerSyncConfig>;

/** Trademark signs and their text forms. */
const MARKS = /[™®©℠]|\((?:tm|r|c)\)/gi;

/** A "| …" segment that names a site, store or category rather than a variant. */
const SITE_WORDS =
  /\b(global|official|store|shop|home|products?|motherboards?|graphics|cards?|cases?|coolers?|cooling|power|supplies|memory|storage|fans?|peripherals|keyboards?|mice|headsets?|airflow|tower|chamber)\b/i;

/** Generic tails that describe the category, not the product. */
const DEFAULT_STRIP = [
  /\s+(?:desktop\s+)?processors?$/i,
  /\s+(?:gaming\s+)?graphics\s+cards?$/i,
  /\s+(?:gaming\s+)?motherboards?$/i,
  /\s+power\s+supply(?:\s+unit)?$/i,
  /\s+(?:desktop\s+)?memory(?:\s+kit)?$/i,
  /\s+(?:internal\s+)?(?:solid\s+state\s+drive|ssd)$/i,
  /\s+cpu\s+cooler$/i,
];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Turns an official page title into our product name (D-019): the manufacturer's own name for the
 * product, without trademark signs, the brand, site names or generic category words.
 * "AMD Ryzen™ 5 5600G Desktop Processor | AMD" → "Ryzen 5 5600G".
 */
export function cleanOfficialName(
  title: string,
  manufacturer: string,
  config: Pick<ManufacturerSyncConfig, "nameAliases" | "stripTitlePatterns">,
): string {
  const brands = [manufacturer, ...config.nameAliases].map(escapeRegExp);
  let name = title
    .replace(MARKS, "")
    .replace(/\s*｜\s*/g, " | ")
    .replace(/\s+/g, " ")
    .trim();
  // Brand before a separator: "NZXT | H9 Flow | Large Dual-Chamber ATX Airflow Case".
  name = name.replace(new RegExp(`^(?:${brands.join("|")})\\s*[|–—:]\\s*`, "i"), "");
  // Site name after a separator: "RM850x … | Corsair", "NV2 – Kingston Technology".
  name = name.replace(new RegExp(`\\s+[|–—-]\\s+(?:${brands.join("|")})\\b.*$`, "i"), "");
  // "|" separates the model from a site or category name ("… | Motherboards"), or from a variant
  // ("PURE POWER 12 | 1000W"): drop the former, keep the latter.
  const segments = name.split(/\s+\|\s+/);
  name = [
    segments[0] ?? "",
    ...segments
      .slice(1)
      .filter((segment) => !SITE_WORDS.test(segment) && segment.split(/\s+/).length <= 3),
  ].join(" ");
  name = name.replace(new RegExp(`^(?:${brands.join("|")})\\s+`, "i"), "");
  for (const pattern of [
    ...config.stripTitlePatterns.map((source) => new RegExp(source, "i")),
    ...DEFAULT_STRIP,
  ]) {
    name = name.replace(pattern, "");
  }
  return name
    .replace(/\s+/g, " ")
    .replace(/[\s,;:–—-]+$/, "")
    .trim();
}

/** The category a page belongs to, from the configured path patterns; null when none matches. */
/** Every category whose pattern matches (a site without categories in its paths may list several). */
export function categoriesForPath(
  path: string,
  config: {
    readonly categories: readonly {
      category: (typeof CATEGORY_CODES)[number];
      pathPattern: string;
      discover?: boolean;
      family?: boolean;
    }[];
  },
): { category: (typeof CATEGORY_CODES)[number]; discover: boolean; family: boolean }[] {
  return config.categories
    .filter(({ pathPattern }) => new RegExp(pathPattern, "i").test(path))
    .map(({ category, discover, family }) => ({
      category,
      discover: (discover ?? true) && !(family ?? false),
      family: family ?? false,
    }));
}

export function categoryForPath(
  path: string,
  config: {
    readonly categories: readonly {
      category: (typeof CATEGORY_CODES)[number];
      pathPattern: string;
      discover?: boolean;
    }[];
  },
): { category: (typeof CATEGORY_CODES)[number]; discover: boolean } | null {
  for (const { category, pathPattern, discover } of config.categories) {
    if (new RegExp(pathPattern, "i").test(path)) return { category, discover: discover ?? true };
  }
  return null;
}

/**
 * The family name a product appears under on a family page: without capacity, wattage, memory
 * speed or CAS latency ("FOCUS GX-750" → "FOCUS GX", "FURY Beast DDR4-3200 16GB (2x8GB) CL16" →
 * "FURY Beast DDR4", "NV2 1TB" → "NV2").
 */
export function familyName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(DDR\d)-\d{4}\b/gi, "$1")
    .replace(/\b\d+(?:\.\d+)?\s*(?:gb|tb)\b/gi, " ")
    .replace(/-\d{3,4}w?\b/gi, " ")
    .replace(/\b\d{3,4}\s?w\b/gi, " ")
    .replace(/\bcl\d+\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
