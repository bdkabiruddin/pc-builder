import "server-only";
import type { PoliteFetcher } from "./fetcher";

/**
 * Product page URLs from a shop's sitemaps (sitemap indexes are followed; product sitemaps first).
 * Sitemaps exist for crawlers, so this is how shop pages are found: never through site search,
 * which shops disallow in robots.txt.
 */
export interface SitemapResult {
  readonly urls: string[];
  readonly files: number;
  readonly errors: string[];
}

function locs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map(
    (match) => match[1]!.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"),
  );
}

const bareHost = (host: string) => host.replace(/^www\./, "").toLowerCase();

/**
 * Rewrites a URL of the same site (http/https, with or without "www.") to the shop's configured
 * origin: some shops list http:// or bare-domain URLs in sitemaps while only one host is meant
 * for crawlers. URLs of other sites are dropped.
 */
export function toShopOrigin(url: string, origin: string): string | null {
  try {
    const parsed = new URL(url);
    const target = new URL(origin);
    if (bareHost(parsed.hostname) !== bareHost(target.hostname)) return null;
    return `${target.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

export async function collectSitemapUrls(
  fetcher: PoliteFetcher,
  roots: readonly string[],
  limits: { maxFiles?: number; maxUrls?: number; childPattern?: RegExp } = {},
): Promise<SitemapResult> {
  const maxFiles = limits.maxFiles ?? 40;
  const origin = new URL(roots[0] ?? "https://invalid.example").origin;
  const maxUrls = limits.maxUrls ?? 250_000;
  const queue = [...roots];
  const seen = new Set<string>();
  const urls = new Set<string>();
  const errors: string[] = [];
  let files = 0;

  while (queue.length > 0 && files < maxFiles && urls.size < maxUrls) {
    const next = queue.shift()!;
    if (seen.has(next)) continue;
    seen.add(next);
    const result = await fetcher.get(next, { maxBytes: 64 * 1024 * 1024 });
    files += 1;
    if (result.kind !== "ok") {
      errors.push(
        `${next}: ${result.kind === "blocked" || result.kind === "error" ? result.reason : result.kind}`,
      );
      if (result.kind === "blocked") break;
      continue;
    }
    const entries = locs(result.body);
    if (/<sitemapindex[\s>]/i.test(result.body)) {
      // Product sitemaps first; skip obvious non-product ones (posts, pages, tags, images).
      const children = entries
        .filter(
          (url) =>
            !/(post|page|tag|author|image|video|blog|news)[-_]?sitemap|sitemap[-_]?(post|page|tag|author|image|video|blog|news)/i.test(
              url,
            ),
        )
        .sort((a, b) => Number(/product/i.test(b)) - Number(/product/i.test(a)));
      queue.unshift(
        ...children
          .filter((child) => !limits.childPattern || limits.childPattern.test(child))
          .map((child) => toShopOrigin(child, origin))
          .filter((child): child is string => child !== null),
      );
    } else {
      for (const entry of entries) {
        if (urls.size >= maxUrls) break;
        const normalized = toShopOrigin(entry, origin);
        if (normalized) urls.add(normalized);
      }
    }
  }
  return { urls: [...urls], files, errors };
}
