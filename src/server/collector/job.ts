import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, lte, or, sql } from "drizzle-orm";
import { CATEGORY_CODES, type CategoryCode } from "@/domain/hardware/categories";
import { containsModelNumber } from "@/domain/pricing/matching";
import { RetailerCollectionConfig } from "@/domain/pricing/collection";
import { regionByCode } from "@/domain/pricing/regions";
import { env } from "../config/env";
import type { Executor } from "../db/client";
import {
  collectionRuns,
  dataSources,
  manufacturers,
  products,
  retailerListings,
  retailers,
} from "../db/schema";
import { logger } from "../logging/logger";
import { buildUrlIndex, type DiscoverySubject, discoverForShop } from "./discovery";
import { extractOffer } from "./extract";
import { PoliteFetcher } from "./fetcher";
import { acquireLease, keepLeaseAlive, releaseLease } from "./lease";
import { applyExtraction, markGone, recordFailure, type ShopContext } from "./listings";
import { collectSitemapUrls } from "./sitemaps";

/**
 * The price collection job (D-022). Triggered by cron (CLI or authenticated endpoint). One run at
 * a time (lease); every enabled shop is processed in parallel, each paced on its own.
 */
export const BOT_PRODUCT_TOKEN = "PCBuilderPriceBot";
const LEASE_NAME = "price-collection";
/** Short, renewed while running: a dead run frees the job within this time. */
const LEASE_TTL_MS = 20 * 60 * 1000;

export interface CollectionOptions {
  readonly trigger: "cron" | "cli" | "api" | "test";
  /** Only these shop slugs. */
  readonly retailers?: readonly string[];
  /** Look for pages of products not linked yet (default true). */
  readonly discover?: boolean;
  /** Refresh at most this many pages per shop per run. */
  readonly maxRefreshPerShop?: number;
  /** Discovery page reads per shop per run. */
  readonly discoveryPagesPerShop?: number;
  /** Stop starting new requests after this many minutes. */
  readonly maxMinutes?: number;
  readonly fetcher?: PoliteFetcher;
  readonly now?: () => Date;
}

export interface ShopStats {
  slug: string;
  status: "ok" | "blocked" | "skipped" | "error";
  note: string | null;
  refreshed: number;
  changed: number;
  unchanged: number;
  noPrice: number;
  suspect: number;
  failed: number;
  gone: number;
  discoveryPages: number;
  confirmed: number;
  candidates: number;
  /** Links sent back to review by the part-number re-check. */
  rechecked: number;
}

export interface CollectionSummary {
  readonly status: "succeeded" | "partial" | "failed" | "skipped" | "disabled";
  readonly runId: string | null;
  readonly reason?: string;
  readonly shops: readonly ShopStats[];
  readonly requests: number;
}

export function botUserAgent(): string {
  const base = env().PUBLIC_BASE_URL;
  return `${BOT_PRODUCT_TOKEN}/1.0 (+${base ? `${base.replace(/\/$/, "")}/methodology#price-collection` : "price comparison; respects robots.txt"})`;
}

async function ensureCollectionSource(db: Executor): Promise<string> {
  const name = "Shop product pages (automatic collection)";
  const [existing] = await db
    .select({ id: dataSources.id })
    .from(dataSources)
    .where(and(eq(dataSources.kind, "retailer"), eq(dataSources.name, name)))
    .limit(1);
  if (existing) return existing.id;
  const [row] = await db
    .insert(dataSources)
    .values({
      kind: "retailer",
      name,
      notes: "Prices and stock read from each shop's public product page on a schedule (D-022).",
    })
    .returning({ id: dataSources.id });
  return row!.id;
}

async function loadSubjects(db: Executor): Promise<DiscoverySubject[]> {
  const rows = await db
    .select({
      productId: products.id,
      name: products.name,
      modelNumber: products.modelNumber,
      category: products.categoryCode,
      manufacturer: manufacturers.name,
      generation: products.generation,
      productLine: products.productLine,
      specs: products.specs,
    })
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    // Drafts added from official pages too: a confirmed shop page is what publishes them (D-023).
    .where(
      or(
        eq(products.recordStatus, "published"),
        and(eq(products.recordStatus, "draft"), eq(products.origin, "official")),
      ),
    );
  const order = new Map(CATEGORY_CODES.map((code, index) => [code, index]));
  return rows
    .map(({ generation, productLine, specs, ...row }) => ({
      ...row,
      category: row.category as CategoryCode,
      contextWords: [
        generation,
        productLine,
        ...CONTEXT_SPECS.map((key) => {
          const value = (specs as Record<string, { value?: unknown } | undefined> | null)?.[key]
            ?.value;
          return typeof value === "string" ? value : null;
        }),
      ].filter((word): word is string => Boolean(word)),
    }))
    .sort(
      (a, b) =>
        (order.get(a.category) ?? 99) - (order.get(b.category) ?? 99) ||
        a.name.localeCompare(b.name),
    );
}

/** Specification values that shops commonly repeat in titles (used only to tolerate extra words). */
const CONTEXT_SPECS = [
  "cpu.family",
  "cpu.codename",
  "cpu.architecture",
  "cpu.socket",
  "cpu.igpu_name",
  "gpu.chip",
  "gpu.architecture",
  "gpu.vram_type",
  "motherboard.socket",
  "motherboard.chipset",
  "motherboard.form_factor",
  "memory.type",
  "storage.interface",
  "psu.efficiency",
  "psu.form_factor",
  "case.size_class",
];

/**
 * Links once confirmed by a part number found anywhere on the page are re-checked against the
 * page's own identifiers (address, title, code): page text lists related products' part numbers.
 * Failures go back to review. No network needed.
 */
async function recheckPartNumberLinks(
  db: Executor,
  retailerId: string,
  subjects: readonly DiscoverySubject[],
  now: Date,
): Promise<number> {
  const rows = await db
    .select()
    .from(retailerListings)
    .where(
      and(
        eq(retailerListings.retailerId, retailerId),
        eq(retailerListings.status, "confirmed"),
        eq(retailerListings.matchMethod, "auto"),
        sql`${retailerListings.matchReasons} @> '["box part number found on the page"]'::jsonb`,
      ),
    );
  const modelNumbers = new Map(subjects.map((subject) => [subject.productId, subject.modelNumber]));
  let demoted = 0;
  for (const listing of rows) {
    const own = [listing.url, listing.externalTitle, listing.externalSku].filter(Boolean).join(" ");
    if (containsModelNumber(own, modelNumbers.get(listing.productId))) continue;
    await db
      .update(retailerListings)
      .set({
        status: "candidate",
        currentObservationId: null,
        lastError: "re-check: the part number was only in the page text",
        updatedAt: now,
      })
      .where(eq(retailerListings.id, listing.id));
    demoted += 1;
  }
  return demoted;
}

function emptyStats(slug: string): ShopStats {
  return {
    slug,
    status: "ok",
    note: null,
    refreshed: 0,
    changed: 0,
    unchanged: 0,
    noPrice: 0,
    suspect: 0,
    failed: 0,
    gone: 0,
    discoveryPages: 0,
    confirmed: 0,
    candidates: 0,
    rechecked: 0,
  };
}

async function runShop(
  db: Executor,
  fetcher: PoliteFetcher,
  shop: typeof retailers.$inferSelect,
  subjects: readonly DiscoverySubject[],
  sourceId: string,
  options: CollectionOptions,
  now: () => Date,
  deadline: number,
): Promise<ShopStats> {
  const stats = emptyStats(shop.slug);
  const parsed = RetailerCollectionConfig.safeParse(shop.collectionConfig);
  const region = regionByCode(shop.regionCode);
  if (!parsed.success || !region) {
    return { ...stats, status: "error", note: "invalid collection configuration" };
  }
  const config = parsed.data;
  const started = now();
  if (shop.collectionBlockedUntil && shop.collectionBlockedUntil > started) {
    return {
      ...stats,
      status: "skipped",
      note: `blocked until ${shop.collectionBlockedUntil.toISOString()}`,
    };
  }
  const origin = new URL(config.sitemaps[0]!).origin;
  const context: ShopContext = {
    retailerId: shop.id,
    regionCode: shop.regionCode,
    currency: region.currency,
    refreshHours: config.refreshHours,
    sourceId,
  };
  const shouldStop = () => Date.now() > deadline || fetcher.blockedReason(origin) !== null;

  stats.rechecked = await recheckPartNumberLinks(db, shop.id, subjects, started);
  await fetcher.robots(origin);
  fetcher.setMinInterval(origin, config.minIntervalSeconds * 1000);

  // 1. Refresh confirmed pages that are due.
  if (!fetcher.blockedReason(origin)) {
    const due = await db
      .select()
      .from(retailerListings)
      .where(
        and(
          eq(retailerListings.retailerId, shop.id),
          eq(retailerListings.status, "confirmed"),
          lte(retailerListings.nextCheckAt, started),
        ),
      )
      .orderBy(asc(retailerListings.nextCheckAt))
      .limit(options.maxRefreshPerShop ?? 400);
    const subjectsById = new Map(subjects.map((subject) => [subject.productId, subject]));
    for (const listing of due) {
      if (shouldStop()) break;
      const subject = subjectsById.get(listing.productId);
      if (!subject) continue;
      const response = await fetcher.get(listing.url);
      stats.refreshed += 1;
      const at = now();
      if (response.kind === "blocked") break;
      if (response.kind === "not_found") {
        await markGone(db, listing, response.status, at);
        stats.gone += 1;
      } else if (response.kind === "robots_disallowed") {
        await recordFailure(db, listing, "robots.txt disallows this page", null, at);
        stats.failed += 1;
      } else if (response.kind === "error") {
        await recordFailure(db, listing, response.reason, response.status, at);
        stats.failed += 1;
      } else {
        const outcome = await applyExtraction(
          db,
          context,
          listing,
          subject,
          extractOffer(response.body, config.extraction),
          at,
        );
        if (outcome === "changed") stats.changed += 1;
        else if (outcome === "unchanged") stats.unchanged += 1;
        else if (outcome === "no_price") stats.noPrice += 1;
        else if (outcome === "suspect") stats.suspect += 1;
        else stats.failed += 1;
      }
    }
  }

  // 2. Discover pages for products not linked yet, within a small page budget.
  if ((options.discover ?? true) && !shouldStop()) {
    const sitemap = await collectSitemapUrls(fetcher, config.sitemaps);
    if (sitemap.urls.length > 0 && !shouldStop()) {
      // Sitemap URLs are already normalized to the shop's origin.
      const index = buildUrlIndex(sitemap.urls, config);
      const discovery = await discoverForShop(
        db,
        fetcher,
        context,
        config,
        index,
        subjects,
        { pages: options.discoveryPagesPerShop ?? 40 },
        now(),
        shouldStop,
      );
      stats.discoveryPages = discovery.pagesRead;
      stats.confirmed = discovery.confirmed;
      stats.candidates = discovery.candidates;
    } else if (sitemap.errors.length > 0) {
      stats.note = `sitemap: ${sitemap.errors[0]}`;
    }
  }

  const blocked = fetcher.blockedReason(origin);
  if (blocked) {
    stats.status = "blocked";
    stats.note = blocked;
  }
  await db
    .update(retailers)
    .set({
      collectionLastRunAt: now(),
      collectionLastError: blocked ?? stats.note,
      collectionBlockedUntil: blocked ? new Date(now().getTime() + 24 * 60 * 60 * 1000) : null,
    })
    .where(eq(retailers.id, shop.id));
  return stats;
}

export async function runCollection(
  db: Executor,
  options: CollectionOptions,
): Promise<CollectionSummary> {
  const config = env();
  if (!config.PRICE_COLLECTION_ENABLED) {
    return { status: "disabled", runId: null, shops: [], requests: 0 };
  }
  const now = options.now ?? (() => new Date());
  const holder = randomUUID();
  if (!(await acquireLease(db, LEASE_NAME, holder, LEASE_TTL_MS, now()))) {
    return {
      status: "skipped",
      runId: null,
      reason: "another run is in progress",
      shops: [],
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
    new PoliteFetcher({ userAgent: botUserAgent(), productToken: BOT_PRODUCT_TOKEN });
  const deadline = Date.now() + (options.maxMinutes ?? 50) * 60_000;
  const log = logger.child({ job: LEASE_NAME, runId });

  try {
    const sourceId = await ensureCollectionSource(db);
    const subjects = await loadSubjects(db);
    const shops = (
      await db
        .select()
        .from(retailers)
        .where(and(eq(retailers.collectionEnabled, true), eq(retailers.isActive, true)))
    ).filter((shop) => !options.retailers || options.retailers.includes(shop.slug));
    log.info({ shops: shops.length }, "price collection started");

    const results = await Promise.all(
      shops.map((shop) =>
        runShop(db, fetcher, shop, subjects, sourceId, options, now, deadline).catch(
          (error: unknown) => {
            log.error({ err: error, shop: shop.slug }, "shop failed");
            return {
              ...emptyStats(shop.slug),
              status: "error" as const,
              note: String(error).slice(0, 200),
            };
          },
        ),
      ),
    );
    const failed = results.filter((result) => result.status === "error").length;
    const status = failed === 0 ? "succeeded" : failed === results.length ? "failed" : "partial";
    await db
      .update(collectionRuns)
      .set({
        status,
        finishedAt: now(),
        stats: { requests: fetcher.requests, shops: results } as unknown as Record<string, unknown>,
      })
      .where(eq(collectionRuns.id, runId));
    log.info({ status, requests: fetcher.requests }, "price collection finished");
    return { status, runId, shops: results, requests: fetcher.requests };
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

/**
 * Runs still marked "running" when a new run gets the lease belong to a process that stopped
 * (only the lease holder runs): record them as failed.
 */
export async function closeAbandonedRuns(db: Executor, job: string, now: Date): Promise<void> {
  await db
    .update(collectionRuns)
    .set({
      status: "failed",
      finishedAt: now,
      error: "the process stopped before the run finished",
    })
    .where(and(eq(collectionRuns.job, job), eq(collectionRuns.status, "running")));
}

/** Latest runs, for monitoring. */
export async function recentRuns(db: Executor, limit = 10) {
  return db
    .select()
    .from(collectionRuns)
    .orderBy(sql`${collectionRuns.startedAt} desc`)
    .limit(limit);
}
