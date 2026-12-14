import "server-only";
import { and, eq } from "drizzle-orm";
import type { RetailerCollectionConfig } from "@/domain/pricing/collection";
import {
  containsModelNumber,
  type MatchResult,
  type MatchSubject,
  matchTokens,
  scoreListing,
  subjectTokens,
} from "@/domain/pricing/matching";
import type { Executor } from "../db/client";
import { retailerListings } from "../db/schema";
import { extractOffer, type ExtractedOffer } from "./extract";
import type { PoliteFetcher } from "./fetcher";
import { applyExtraction, type ShopContext } from "./listings";
import { pickBest } from "./pick-best";

/**
 * Finds a shop's page for catalog products: candidate URLs from the sitemap (by URL words), then
 * the page itself is read and judged by its title and the box part number. Only a single strict
 * match is confirmed automatically; anything else is stored for review (D-022).
 */
export interface DiscoverySubject extends MatchSubject {
  readonly productId: string;
}

export interface DiscoveryStats {
  pagesRead: number;
  confirmed: number;
  candidates: number;
  rejected: number;
  errors: number;
}

export interface UrlIndex {
  readonly urls: readonly string[];
  readonly postings: ReadonlyMap<string, readonly number[]>;
}

export function buildUrlIndex(
  urls: readonly string[],
  config: { readonly excludeUrlPatterns: readonly string[] },
): UrlIndex {
  const excludes = config.excludeUrlPatterns.map((pattern) => pattern.toLowerCase());
  const kept = urls.filter((url) => {
    const lower = url.toLowerCase();
    return !excludes.some((pattern) => lower.includes(pattern));
  });
  const postings = new Map<string, number[]>();
  kept.forEach((url, index) => {
    for (const token of new Set(matchTokens(url))) {
      const list = postings.get(token);
      if (list) list.push(index);
      else postings.set(token, [index]);
    }
  });
  return { urls: kept, postings };
}

/** Sitemap URLs containing every required word of the product name, best first. */
export function candidateUrls(
  index: UrlIndex,
  subject: MatchSubject,
  limit = 3,
): { url: string; result: MatchResult }[] {
  const { hard } = subjectTokens(subject.name);
  const lists = [...hard].map((token) => index.postings.get(token) ?? []);
  if (lists.length === 0 || lists.some((list) => list.length === 0)) return [];
  lists.sort((a, b) => a.length - b.length);
  let matches = new Set(lists[0]);
  for (const list of lists.slice(1)) {
    const next = new Set(list);
    matches = new Set([...matches].filter((entry) => next.has(entry)));
    if (matches.size === 0) return [];
  }
  return [...matches]
    .map((entry) => {
      const url = index.urls[entry]!;
      // An address with our exact part number is this product, whatever else it says.
      const result: MatchResult = containsModelNumber(url, subject.modelNumber)
        ? {
            verdict: "strong",
            score: 100,
            reasons: ["box part number in the address"],
            extraWords: 0,
          }
        : scoreListing(subject, url);
      return { url, result };
    })
    .filter((candidate) => candidate.result.verdict !== "none")
    .sort((a, b) => b.result.score - a.result.score || a.url.length - b.url.length)
    .slice(0, limit);
}

function judgePage(
  subject: MatchSubject,
  urlResult: MatchResult,
  page: ExtractedOffer,
  url: string,
): MatchResult {
  const titleResult = page.title ? scoreListing(subject, page.title) : urlResult;
  if (
    titleResult.verdict === "none" &&
    titleResult.reasons.some((reason) => reason.startsWith("not a single"))
  ) {
    return titleResult;
  }
  // Only the page's own identifiers: page text lists related products' part numbers too.
  const identifiers = [page.sku, page.mpn, page.title, url].filter(Boolean).join(" ");
  if (containsModelNumber(identifiers, subject.modelNumber)) {
    return { verdict: "strong", score: 100, reasons: ["box part number found on the page"] };
  }
  // The page title is the shop's own name for it; the URL slug is a weaker signal.
  if (titleResult.verdict === "none" && urlResult.verdict !== "none") {
    return {
      ...urlResult,
      verdict: "weak",
      reasons: [...urlResult.reasons, `title: ${titleResult.reasons.join("; ")}`],
    };
  }
  return titleResult;
}

export async function discoverForShop(
  db: Executor,
  fetcher: PoliteFetcher,
  context: ShopContext,
  config: RetailerCollectionConfig,
  index: UrlIndex,
  subjects: readonly DiscoverySubject[],
  budget: { pages: number },
  now: Date,
  shouldStop: () => boolean,
): Promise<DiscoveryStats> {
  const stats: DiscoveryStats = {
    pagesRead: 0,
    confirmed: 0,
    candidates: 0,
    rejected: 0,
    errors: 0,
  };
  const known = await db
    .select({
      productId: retailerListings.productId,
      url: retailerListings.url,
      status: retailerListings.status,
    })
    .from(retailerListings)
    .where(eq(retailerListings.retailerId, context.retailerId));
  const coveredProducts = new Set(
    known
      .filter((row) => row.status !== "rejected" && row.status !== "gone")
      .map((row) => row.productId),
  );
  const knownUrls = new Set(known.map((row) => row.url));

  for (const subject of subjects) {
    if (budget.pages <= 0 || shouldStop()) break;
    if (coveredProducts.has(subject.productId)) continue;
    const candidates = candidateUrls(index, subject).filter(
      (candidate) => !knownUrls.has(candidate.url),
    );
    if (candidates.length === 0) continue;

    const judged: { url: string; result: MatchResult; page: ExtractedOffer }[] = [];
    for (const candidate of candidates) {
      if (budget.pages <= 0 || shouldStop()) break;
      budget.pages -= 1;
      const response = await fetcher.get(candidate.url);
      stats.pagesRead += 1;
      if (response.kind === "blocked") return stats;
      if (response.kind !== "ok") {
        stats.errors += 1;
        continue;
      }
      const page = extractOffer(response.body, config.extraction);
      judged.push({
        url: candidate.url,
        result: judgePage(subject, candidate.result, page, candidate.url),
        page,
      });
    }

    const confirmed = pickBest(judged);
    for (const entry of judged) {
      const status =
        entry === confirmed
          ? "confirmed"
          : entry.result.verdict === "none"
            ? "rejected"
            : "candidate";
      const [listing] = await db
        .insert(retailerListings)
        .values({
          productId: subject.productId,
          retailerId: context.retailerId,
          url: entry.url,
          status,
          matchMethod: "auto",
          matchScore: entry.result.score,
          matchReasons: [...entry.result.reasons],
          externalTitle: entry.page.title,
          externalSku: entry.page.sku,
          nextCheckAt: now,
        })
        .onConflictDoNothing()
        .returning();
      knownUrls.add(entry.url);
      if (!listing) continue;
      if (status === "confirmed") {
        stats.confirmed += 1;
        await applyExtraction(db, context, listing, subject, entry.page, now);
      } else if (status === "candidate") stats.candidates += 1;
      else stats.rejected += 1;
    }
  }
  return stats;
}

export async function hasConfirmedListing(db: Executor, productId: string, retailerId: string) {
  const [row] = await db
    .select({ id: retailerListings.id })
    .from(retailerListings)
    .where(
      and(
        eq(retailerListings.productId, productId),
        eq(retailerListings.retailerId, retailerId),
        eq(retailerListings.status, "confirmed"),
      ),
    )
    .limit(1);
  return Boolean(row);
}
