import "server-only";
import {
  type Comparison,
  compareComponents,
  ComparisonError,
  MAX_COMPARE_ITEMS,
} from "@/domain/hardware/compare";
import type { ProductListItem } from "@/lib/contracts";
import type { Executor } from "../db/client";
import { NotFoundError, ValidationError } from "../errors/app-error";
import { type PricingContext, withPrices } from "./listing-service";
import { getProductSummariesBySlugs } from "./queries";

export interface ComparisonResult {
  readonly products: readonly ProductListItem[];
  readonly comparison: Comparison;
}

/** Loads 2–4 products by slug (same category) and compares them. */
export async function compareProductsBySlug(
  db: Executor,
  slugs: readonly string[],
  pricing: PricingContext,
): Promise<ComparisonResult> {
  const unique = [...new Set(slugs)].slice(0, MAX_COMPARE_ITEMS + 1);
  if (unique.some((slug) => !/^[a-z0-9-]{1,128}$/.test(slug)))
    throw new ValidationError("Invalid product slug");
  const summaries = await getProductSummariesBySlugs(db, unique);
  const missing = unique.filter((slug) => !summaries.some((summary) => summary.slug === slug));
  if (missing.length > 0)
    throw new NotFoundError(
      `Unknown product${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}`,
    );
  try {
    const comparison = compareComponents(
      summaries.map((summary) => ({
        id: summary.id,
        category: summary.category,
        name: summary.name,
        manufacturer: summary.manufacturer.name,
        specs: summary.specs,
      })),
    );
    return { products: await withPrices(db, summaries, pricing), comparison };
  } catch (error) {
    if (error instanceof ComparisonError) throw new ValidationError(error.message);
    throw error;
  }
}
