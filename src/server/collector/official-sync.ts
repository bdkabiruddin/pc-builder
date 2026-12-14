import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  categoriesForPath,
  cleanOfficialName,
  familyName,
  ManufacturerSyncConfig,
} from "@/domain/catalog/official";
import type { CategoryCode } from "@/domain/hardware/categories";
import { validateProductName } from "@/domain/hardware/naming";
import {
  containsModelNumber,
  type MatchResult,
  type MatchSubject,
  scoreListing,
} from "@/domain/pricing/matching";
import { env } from "../config/env";
import type { Executor } from "../db/client";
import {
  collectionRuns,
  manufacturerPages,
  manufacturers,
  products,
  retailerListings,
  retailers,
} from "../db/schema";
import { AppError } from "../errors/app-error";
import { upsertProduct } from "../catalog/product-service";
import { logger } from "../logging/logger";
import { buildUrlIndex, candidateUrls, type UrlIndex } from "./discovery";
import { pickBest } from "./pick-best";
import { extractOfficialPage, type OfficialPageInfo } from "./extract";
import { PoliteFetcher } from "./fetcher";
import { closeAbandonedRuns } from "./job";
import { acquireLease, keepLeaseAlive, releaseLease } from "./lease";
import { collectSitemapUrls } from "./sitemaps";

/**
 * Catalog sync from official manufacturer pages (D-023), for cron: official links and images for
 * existing products, and new components found on the manufacturers' own sites (created as drafts,
 * published once a shop in the default country is confirmed to sell them). Same conduct as the
 * price bot (D-022).
 */
export const CATALOG_BOT_TOKEN = "PCBuilderCatalogBot";
const LEASE_NAME = "catalog-sync";
/** Short, renewed while running: a dead run frees the job within this time. */
const LEASE_TTL_MS = 20 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface CatalogSyncOptions {
  readonly trigger: "cron" | "cli" | "api" | "test";
  readonly manufacturers?: readonly string[];
  /** Find new components (default true). */
  readonly discover?: boolean;
  /** Official pages read per manufacturer per run to link or refresh existing products. */
  readonly linkPagesPerManufacturer?: number;
  /** Re-read a product's official page after this many days (image and title changes). */
  readonly refreshDays?: number;
  readonly maxMinutes?: number;
  readonly fetcher?: PoliteFetcher;
  readonly now?: () => Date;
}

export interface ManufacturerStats {
  slug: string;
  status: "ok" | "blocked" | "skipped" | "error";
  note: string | null;
  pagesRead: number;
  refreshed: number;
  linked: number;
  linkCandidates: number;
  created: number;
  createdCandidates: number;
  published: number;
  /** Links sent back to review by the exact part-number re-check. */
  rechecked: number;
}

export interface CatalogSyncSummary {
  readonly status: "succeeded" | "partial" | "failed" | "skipped" | "disabled";
  readonly runId: string | null;
  readonly reason?: string;
  readonly manufacturers: readonly ManufacturerStats[];
  readonly requests: number;
}

export function catalogUserAgent(): string {
  const base = env().PUBLIC_BASE_URL;
  return `${CATALOG_BOT_TOKEN}/1.0 (+${base ? `${base.replace(/\/$/, "")}/methodology#price-collection` : "product catalog; respects robots.txt"})`;
}

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  modelNumber: string | null;
  category: CategoryCode;
  productLine: string | null;
  generation: string | null;
  manufacturerUrl: string | null;
  officialCheckedAt: Date | null;
  recordStatus: string;
  specs: unknown;
  /** Fields a person corrected (D-024); the job leaves those links alone. */
  corrections: Record<string, unknown>;
};

/** What to look for on the official site; family pages omit capacity, wattage and speed. */
function subjectFor(product: ProductRow, manufacturer: string, family: boolean): MatchSubject {
  const specs = (product.specs ?? {}) as Record<string, { value?: unknown } | undefined>;
  const context = [product.generation, product.productLine];
  for (const key of [
    "cpu.codename",
    "cpu.family",
    "cpu.socket",
    "gpu.chip",
    "motherboard.chipset",
    "memory.type",
  ]) {
    const value = specs[key]?.value;
    if (typeof value === "string") context.push(value);
  }
  return {
    manufacturer,
    name: family ? familyName(product.name) : product.name,
    modelNumber: family ? null : product.modelNumber,
    category: product.category,
    contextWords: context.filter((word): word is string => Boolean(word)),
  };
}

/**
 * Only the page's own identifiers count for the part number: its structured part number and SKU,
 * its title and its address. Page text lists related products' part numbers too.
 */
function ownIdentifiers(info: OfficialPageInfo, url: string): string {
  return [info.mpn, info.sku, info.title, url].filter(Boolean).join(" ");
}

function judge(
  subject: MatchSubject,
  info: OfficialPageInfo,
  cleaned: string | null,
  url: string,
): MatchResult {
  const identifiers = ownIdentifiers(info, url);
  if (containsModelNumber(identifiers, subject.modelNumber)) {
    return {
      verdict: "strong",
      score: 100,
      reasons: ["box part number found on the official page"],
    };
  }
  // The manufacturer's own site: our cleaned name never repeats the brand, which is fine here.
  const own = (result: MatchResult): MatchResult => ({
    ...result,
    reasons: result.reasons.filter((reason) => reason !== "manufacturer not named"),
  });
  const byTitle = cleaned ? own(scoreListing(subject, cleaned)) : null;
  const byUrl = own(scoreListing(subject, url));
  if (byTitle && byTitle.verdict !== "none") return byTitle;
  return byUrl.verdict === "strong"
    ? { ...byUrl, verdict: "weak", reasons: [...byUrl.reasons, "title did not confirm"] }
    : (byTitle ?? byUrl);
}

async function recordPage(
  db: Executor,
  manufacturerId: string,
  url: string,
  values: Partial<typeof manufacturerPages.$inferInsert> & { status: string },
  now: Date,
) {
  await db
    .insert(manufacturerPages)
    .values({ manufacturerId, url, checkedAt: now, ...values })
    .onConflictDoUpdate({
      target: [manufacturerPages.manufacturerId, manufacturerPages.url],
      set: { ...values, checkedAt: now, updatedAt: now },
    });
}

async function applyOfficial(
  db: Executor,
  product: ProductRow,
  url: string,
  info: OfficialPageInfo,
  now: Date,
) {
  await db
    .update(products)
    .set({
      manufacturerUrl: product.manufacturerUrl ?? url,
      imageUrl: info.imageUrl,
      officialTitle: info.title,
      officialCheckedAt: now,
      updatedAt: now,
    })
    .where(eq(products.id, product.id));
}

/**
 * Links this job made because of a part number are re-checked against the page's own identifiers
 * with exact part-number matching (a longer part number is another variant). Failures are
 * unlinked and wait for review; links from the catalog data are never touched.
 */
async function recheckOfficialLinks(
  db: Executor,
  manufacturerId: string,
  rows: ProductRow[],
  now: Date,
): Promise<number> {
  const pages = await db
    .select()
    .from(manufacturerPages)
    .where(
      and(
        eq(manufacturerPages.manufacturerId, manufacturerId),
        eq(manufacturerPages.status, "linked"),
        sql`${manufacturerPages.reasons} @> '["box part number found on the official page"]'::jsonb`,
      ),
    );
  let unlinked = 0;
  for (const page of pages) {
    const product = rows.find((row) => row.id === page.productId);
    // Also catches a link the product lost while the page record stayed "linked".
    if (!product || (product.manufacturerUrl !== page.url && product.manufacturerUrl !== null)) {
      continue;
    }
    // A person checked this product's part number or official page: keep it.
    if (product.corrections.modelNumber || product.corrections.manufacturerUrl) continue;
    const own = [page.modelNumber, page.title, page.url].filter(Boolean).join(" ");
    if (containsModelNumber(own, product.modelNumber)) continue;
    await db
      .update(products)
      .set({
        manufacturerUrl: null,
        imageUrl: null,
        officialTitle: null,
        officialCheckedAt: null,
        updatedAt: now,
      })
      .where(eq(products.id, product.id));
    await db
      .update(manufacturerPages)
      .set({
        status: "candidate",
        reasons: ["re-check: the part number did not match exactly"],
        updatedAt: now,
      })
      .where(eq(manufacturerPages.id, page.id));
    product.manufacturerUrl = null;
    product.officialCheckedAt = null;
    unlinked += 1;
  }
  return unlinked;
}

function emptyStats(slug: string): ManufacturerStats {
  return {
    slug,
    status: "ok",
    note: null,
    pagesRead: 0,
    refreshed: 0,
    linked: 0,
    linkCandidates: 0,
    created: 0,
    createdCandidates: 0,
    published: 0,
    rechecked: 0,
  };
}

async function runManufacturer(
  db: Executor,
  fetcher: PoliteFetcher,
  manufacturer: typeof manufacturers.$inferSelect,
  options: CatalogSyncOptions,
  now: () => Date,
  deadline: number,
): Promise<ManufacturerStats> {
  const stats = emptyStats(manufacturer.slug);
  const parsed = ManufacturerSyncConfig.safeParse(manufacturer.catalogSyncConfig);
  if (!parsed.success)
    return { ...stats, status: "error", note: "invalid catalog sync configuration" };
  const config = parsed.data;
  if (manufacturer.catalogSyncBlockedUntil && manufacturer.catalogSyncBlockedUntil > now()) {
    return { ...stats, status: "skipped", note: "paused after a block" };
  }
  const origin = new URL(config.sitemaps[0]!).origin;
  const bare = (host: string) => host.replace(/^www\./, "");
  const sameSite = (url: string) => {
    try {
      return bare(new URL(url).hostname) === bare(new URL(origin).hostname);
    } catch {
      return false;
    }
  };
  await fetcher.robots(origin);
  fetcher.setMinInterval(origin, config.minIntervalSeconds * 1000);
  const shouldStop = () => Date.now() > deadline || fetcher.blockedReason(origin) !== null;
  let linkBudget = options.linkPagesPerManufacturer ?? 60;

  const rows = (await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      modelNumber: products.modelNumber,
      category: products.categoryCode,
      productLine: products.productLine,
      generation: products.generation,
      manufacturerUrl: products.manufacturerUrl,
      officialCheckedAt: products.officialCheckedAt,
      recordStatus: products.recordStatus,
      specs: products.specs,
      corrections: products.corrections,
    })
    .from(products)
    .where(
      and(
        eq(products.manufacturerId, manufacturer.id),
        inArray(products.recordStatus, ["published", "draft"]),
      ),
    )) as ProductRow[];
  stats.rechecked = await recheckOfficialLinks(db, manufacturer.id, rows, now());
  const staleBefore = new Date(now().getTime() - (options.refreshDays ?? 30) * DAY_MS);
  const due = rows.filter((row) => !row.officialCheckedAt || row.officialCheckedAt < staleBefore);

  // A. Products with an official link: re-read it for the image and title.
  for (const product of due.filter((row) => row.manufacturerUrl && sameSite(row.manufacturerUrl))) {
    if (linkBudget <= 0 || shouldStop()) break;
    linkBudget -= 1;
    const response = await fetcher.get(product.manufacturerUrl!);
    stats.pagesRead += 1;
    if (response.kind !== "ok") continue;
    await applyOfficial(
      db,
      product,
      product.manufacturerUrl!,
      extractOfficialPage(response.body, response.url),
      now(),
    );
    stats.refreshed += 1;
  }

  // The sitemap: product pages per category.
  const sitemap = shouldStop()
    ? { urls: [], errors: [] }
    : await collectSitemapUrls(fetcher, config.sitemaps, {
        maxFiles: config.maxSitemapFiles,
        childPattern: config.sitemapChildPattern
          ? new RegExp(config.sitemapChildPattern, "i")
          : undefined,
      });
  if (sitemap.urls.length === 0 && sitemap.errors.length > 0)
    stats.note = `sitemap: ${sitemap.errors[0]}`;
  const byCategory = new Map<string, { urls: string[]; discover: boolean; family: boolean }>();
  for (const url of sitemap.urls) {
    const path = new URL(url).pathname;
    if (
      config.excludeUrlPatterns.some((pattern) => url.toLowerCase().includes(pattern.toLowerCase()))
    )
      continue;
    for (const match of categoriesForPath(path, config)) {
      const entry = byCategory.get(match.category) ?? {
        urls: [],
        discover: match.discover,
        family: match.family,
      };
      entry.urls.push(url);
      byCategory.set(match.category, entry);
    }
  }
  const indexes = new Map<string, UrlIndex>(
    [...byCategory].map(([category, entry]) => [category, buildUrlIndex(entry.urls, config)]),
  );
  const known = new Set(
    (
      await db
        .select({ url: manufacturerPages.url })
        .from(manufacturerPages)
        .where(eq(manufacturerPages.manufacturerId, manufacturer.id))
    ).map((row) => row.url),
  );
  for (const row of rows) if (row.manufacturerUrl) known.add(row.manufacturerUrl);

  // B. Link products without an official page.
  for (const product of due.filter((row) => !row.manufacturerUrl)) {
    if (linkBudget <= 0 || shouldStop()) break;
    const index = indexes.get(product.category);
    if (!index) continue;
    const family = byCategory.get(product.category)?.family === true;
    const subject = subjectFor(product, manufacturer.name, family);
    const judged: {
      url: string;
      info: OfficialPageInfo;
      result: MatchResult;
      cleaned: string | null;
    }[] = [];
    for (const candidate of candidateUrls(index, subject)) {
      if (linkBudget <= 0 || shouldStop()) break;
      linkBudget -= 1;
      const response = await fetcher.get(candidate.url);
      stats.pagesRead += 1;
      if (response.kind !== "ok") continue;
      const info = extractOfficialPage(response.body, response.url);
      const cleaned = info.title ? cleanOfficialName(info.title, manufacturer.name, config) : null;
      judged.push({
        url: candidate.url,
        info,
        cleaned,
        result: judge(subject, info, cleaned, candidate.url),
      });
    }
    const chosen = pickBest(judged);
    for (const entry of judged) {
      known.add(entry.url);
      const status =
        entry === chosen ? "linked" : entry.result.verdict === "none" ? "ignored" : "candidate";
      await recordPage(
        db,
        manufacturer.id,
        entry.url,
        {
          status,
          productId: status === "ignored" ? null : product.id,
          categoryCode: product.category,
          title: entry.info.title,
          name: entry.cleaned,
          modelNumber: entry.info.mpn,
          imageUrl: entry.info.imageUrl,
          score: entry.result.score,
          reasons: [...entry.result.reasons],
        },
        now(),
      );
      if (status === "linked") {
        await applyOfficial(db, product, entry.url, entry.info, now());
        stats.linked += 1;
      } else if (status === "candidate") stats.linkCandidates += 1;
    }
    if (judged.length === 0) {
      // Nothing to read: remember the check so the product is not retried every run.
      await db
        .update(products)
        .set({ officialCheckedAt: now() })
        .where(eq(products.id, product.id));
    }
  }

  // C. New components: official pages not seen before, in categories with one page per model.
  if ((options.discover ?? true) && config.discoveryPagesPerRun > 0) {
    let budget = config.discoveryPagesPerRun;
    for (const [category, entry] of byCategory) {
      if (!entry.discover) continue;
      const others = rows.filter((row) => row.category === category);
      for (const url of entry.urls) {
        if (budget <= 0 || shouldStop()) break;
        if (known.has(url)) continue;
        budget -= 1;
        known.add(url);
        const response = await fetcher.get(url);
        stats.pagesRead += 1;
        if (response.kind !== "ok") {
          await recordPage(
            db,
            manufacturer.id,
            url,
            { status: "error", reasons: [response.kind] },
            now(),
          );
          continue;
        }
        const info = extractOfficialPage(response.body, response.url);
        const name = info.title ? cleanOfficialName(info.title, manufacturer.name, config) : null;
        const base = {
          categoryCode: category,
          title: info.title,
          name,
          modelNumber: info.mpn,
          imageUrl: info.imageUrl,
        };
        // Already in the catalog under our name: link it instead of adding a duplicate.
        const duplicate = name
          ? others.find(
              (row) =>
                containsModelNumber(ownIdentifiers(info, url), row.modelNumber) ||
                scoreListing(subjectFor(row, manufacturer.name, false), name).verdict === "strong",
            )
          : undefined;
        if (duplicate) {
          await recordPage(
            db,
            manufacturer.id,
            url,
            {
              ...base,
              status: duplicate.manufacturerUrl ? "ignored" : "linked",
              productId: duplicate.id,
              reasons: ["already in the catalog"],
            },
            now(),
          );
          if (!duplicate.manufacturerUrl) {
            await applyOfficial(db, duplicate, url, info, now());
            stats.linked += 1;
          }
          continue;
        }
        const issues = name
          ? validateProductName(name, manufacturer.name)
          : [{ message: "no product name on the page" }];
        if (!name || issues.length > 0) {
          await recordPage(
            db,
            manufacturer.id,
            url,
            { ...base, status: "candidate", reasons: issues.map((issue) => issue.message) },
            now(),
          );
          stats.createdCandidates += 1;
          continue;
        }
        try {
          const created = await upsertProduct(
            db,
            {
              category: category as CategoryCode,
              manufacturerSlug: manufacturer.slug,
              name,
              modelNumber: info.mpn,
              manufacturerUrl: url,
              recordStatus: "draft",
              origin: "official",
            },
            "system:catalog-sync",
          );
          await db
            .update(products)
            .set({ imageUrl: info.imageUrl, officialTitle: info.title, officialCheckedAt: now() })
            .where(eq(products.id, created.id));
          await recordPage(
            db,
            manufacturer.id,
            url,
            { ...base, status: "created", productId: created.id, reasons: ["created as a draft"] },
            now(),
          );
          stats.created += 1;
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          await recordPage(
            db,
            manufacturer.id,
            url,
            { ...base, status: "candidate", reasons: [error.message] },
            now(),
          );
          stats.createdCandidates += 1;
        }
      }
    }
  }

  // D. Publish drafts that a shop in the default country is confirmed to sell.
  if (config.autoPublish === "when_sold_in_region") {
    const sold = await db
      .selectDistinct({ id: products.id })
      .from(products)
      .innerJoin(retailerListings, eq(retailerListings.productId, products.id))
      .innerJoin(retailers, eq(retailers.id, retailerListings.retailerId))
      .where(
        and(
          eq(products.manufacturerId, manufacturer.id),
          eq(products.recordStatus, "draft"),
          eq(products.origin, "official"),
          eq(retailerListings.status, "confirmed"),
          eq(retailers.regionCode, env().DEFAULT_REGION),
        ),
      );
    if (sold.length > 0) {
      await db
        .update(products)
        .set({ recordStatus: "published", updatedAt: now() })
        .where(
          inArray(
            products.id,
            sold.map((row) => row.id),
          ),
        );
      stats.published = sold.length;
    }
  }

  const blocked = fetcher.blockedReason(origin);
  if (blocked) {
    stats.status = "blocked";
    stats.note = blocked;
  }
  await db
    .update(manufacturers)
    .set({
      catalogSyncLastRunAt: now(),
      catalogSyncLastError: blocked ?? stats.note,
      catalogSyncBlockedUntil: blocked ? new Date(now().getTime() + DAY_MS) : null,
    })
    .where(eq(manufacturers.id, manufacturer.id));
  return stats;
}

export async function runCatalogSync(
  db: Executor,
  options: CatalogSyncOptions,
): Promise<CatalogSyncSummary> {
  if (!env().PRICE_COLLECTION_ENABLED)
    return { status: "disabled", runId: null, manufacturers: [], requests: 0 };
  const now = options.now ?? (() => new Date());
  const holder = randomUUID();
  if (!(await acquireLease(db, LEASE_NAME, holder, LEASE_TTL_MS, now()))) {
    return {
      status: "skipped",
      runId: null,
      reason: "another run is in progress",
      manufacturers: [],
      requests: 0,
    };
  }
  const stopRenewing = keepLeaseAlive(db, LEASE_NAME, holder, LEASE_TTL_MS);
  await closeAbandonedRuns(db, LEASE_NAME, now());
  const [run] = await db
    .insert(collectionRuns)
    .values({ job: LEASE_NAME, trigger: options.trigger, status: "running", startedAt: now() })
    .returning({ id: collectionRuns.id });
  const runId = run!.id;
  const fetcher =
    options.fetcher ??
    new PoliteFetcher({ userAgent: catalogUserAgent(), productToken: CATALOG_BOT_TOKEN });
  const deadline = Date.now() + (options.maxMinutes ?? 50) * 60_000;
  const log = logger.child({ job: LEASE_NAME, runId });
  try {
    const list = (
      await db.select().from(manufacturers).where(eq(manufacturers.catalogSyncEnabled, true))
    ).filter((row) => !options.manufacturers || options.manufacturers.includes(row.slug));
    const results = await Promise.all(
      list.map((row) =>
        runManufacturer(db, fetcher, row, options, now, deadline).catch((error: unknown) => {
          log.error({ err: error, manufacturer: row.slug }, "manufacturer sync failed");
          return {
            ...emptyStats(row.slug),
            status: "error" as const,
            note: String(error).slice(0, 200),
          };
        }),
      ),
    );
    const failed = results.filter((result) => result.status === "error").length;
    const status = failed === 0 ? "succeeded" : failed === results.length ? "failed" : "partial";
    await db
      .update(collectionRuns)
      .set({
        status,
        finishedAt: now(),
        stats: { requests: fetcher.requests, manufacturers: results } as unknown as Record<
          string,
          unknown
        >,
      })
      .where(eq(collectionRuns.id, runId));
    return { status, runId, manufacturers: results, requests: fetcher.requests };
  } catch (error) {
    await db
      .update(collectionRuns)
      .set({ status: "failed", finishedAt: now(), error: String(error).slice(0, 1000) })
      .where(eq(collectionRuns.id, runId));
    throw error;
  } finally {
    stopRenewing();
    await releaseLease(db, LEASE_NAME, holder);
  }
}

/** Drafts and pages waiting for a person (CLI and future admin screen). */
export async function catalogReviewQueue(db: Executor) {
  const drafts = await db
    .select({
      slug: products.slug,
      name: products.name,
      category: products.categoryCode,
      url: products.manufacturerUrl,
      createdAt: products.createdAt,
    })
    .from(products)
    .where(and(eq(products.recordStatus, "draft"), eq(products.origin, "official")));
  const pages = await db
    .select()
    .from(manufacturerPages)
    .where(eq(manufacturerPages.status, "candidate"));
  return { drafts, pages };
}

export const _testing = { subjectFor };
