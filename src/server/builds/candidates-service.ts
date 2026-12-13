import "server-only";
import { z } from "zod";
import { REGION_CODES, regionByCode } from "@/domain/pricing/regions";
import { type BuildComponent, BuildItemsInput } from "@/domain/build/build";
import { evaluateCompatibility } from "@/domain/compatibility/engine";
import { statusForItem } from "@/domain/compatibility/item-status";
import { CATEGORIES, CATEGORY_CODES } from "@/domain/hardware/categories";
import { parseFilterParams } from "@/domain/hardware/filters";
import { CurrencyCodeSchema } from "@/domain/pricing/money";
import type { CandidateCompatibility, CandidateListResponse } from "@/lib/contracts";
import { type PricingContext, withPrices } from "../catalog/listing-service";
import {
  getProductSummariesByIds,
  listFacets,
  listMatchingProductIds,
  loadComponentSnapshots,
  ProductListQuery,
} from "../catalog/queries";
import type { Executor } from "../db/client";
import { issuesFromZod, ValidationError } from "../errors/app-error";
import { resolveBuildComponents } from "./evaluation-service";
import { loadRuleSettings } from "./rule-settings";

/** Maximum candidates checked against the build per request. */
export const CANDIDATE_CHECK_LIMIT = 400;
const CANDIDATE_ITEM_ID = "candidate";

export const CandidatesRequest = z.object({
  /** The current build. */
  items: BuildItemsInput,
  category: z.enum(CATEGORY_CODES),
  /** Index of the build item the candidate would replace. */
  replaceIndex: z.int().min(0).max(63).optional(),
  q: z.string().trim().max(120).optional(),
  manufacturer: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(64)
    .optional(),
  sort: z.string().trim().max(80).default("relevance"),
  quality: z.enum(["any", "complete", "verified"]).default("any"),
  /** Filter parameters exactly as in URLs: [["f.gpu.length_mm.max", "300"], …]. */
  filters: z
    .array(z.tuple([z.string().max(120), z.string().max(120)]))
    .max(300)
    .default([]),
  onlyCompatible: z.boolean().default(true),
  page: z.int().min(1).max(1000).default(1),
  pageSize: z.int().min(1).max(60).default(20),
  currency: CurrencyCodeSchema.optional(),
  /** Country whose shop prices are used; its currency is the default currency. */
  region: z.enum(REGION_CODES).optional(),
});
export type CandidatesRequest = z.input<typeof CandidatesRequest>;

/**
 * Lists catalog candidates for one build slot, each checked against the rest of the build with
 * the real compatibility engine. Incompatible candidates can be hidden; unknown results are never
 * hidden because missing data is not evidence of incompatibility.
 */
export async function listCandidates(
  db: Executor,
  raw: unknown,
  defaults: Omit<PricingContext, "currency"> & { currency: PricingContext["currency"] },
): Promise<CandidateListResponse> {
  const parsed = CandidatesRequest.safeParse(raw);
  if (!parsed.success)
    throw new ValidationError("Invalid candidate request", issuesFromZod(parsed.error));
  const request = parsed.data;
  if (
    request.replaceIndex !== undefined &&
    request.items[request.replaceIndex]?.category !== request.category
  ) {
    throw new ValidationError("replaceIndex must point to an item of the requested category");
  }

  const { components } = await resolveBuildComponents(db, request.items);
  const singleItem = CATEGORIES[request.category].slot.maxItems === 1;
  const replaced =
    request.replaceIndex !== undefined ? components[request.replaceIndex] : undefined;
  // Mirrors the builder: choosing a part for a single-item slot replaces the current one.
  const base: BuildComponent[] = components.filter((component, index) =>
    request.replaceIndex !== undefined
      ? index !== request.replaceIndex
      : !(singleItem && component.product.category === request.category),
  );

  const query = ProductListQuery.parse({
    category: request.category,
    q: request.q,
    manufacturer: request.manufacturer,
    sort: request.sort,
    quality: request.quality,
    page: 1,
    pageSize: 1,
  });
  const filters = parseFilterParams(request.category, request.filters);
  const [ids, facets, settings] = await Promise.all([
    listMatchingProductIds(db, query, filters, CANDIDATE_CHECK_LIMIT + 1),
    listFacets(db, query, filters),
    loadRuleSettings(db),
  ]);
  const truncated = ids.length > CANDIDATE_CHECK_LIMIT;
  const checkedIds = ids.slice(0, CANDIDATE_CHECK_LIMIT);
  const snapshots = await loadComponentSnapshots(db, checkedIds);

  const checked: { id: string; compatibility: CandidateCompatibility }[] = [];
  for (const id of checkedIds) {
    const snapshot = snapshots.get(id)?.snapshot;
    if (!snapshot) continue;
    let compatibility: CandidateCompatibility = { status: null, reason: null, issues: 0 };
    if (base.length > 0) {
      const candidate: BuildComponent = {
        itemId: CANDIDATE_ITEM_ID,
        quantity: replaced?.quantity ?? 1,
        product: snapshot,
      };
      const { report } = evaluateCompatibility({ components: [...base, candidate] }, { settings });
      const status = statusForItem(report.findings, CANDIDATE_ITEM_ID, { interactionsOnly: true });
      compatibility = {
        status: status.status,
        reason:
          status.status && status.status !== "compatible" ? (status.finding?.title ?? null) : null,
        issues: status.issues,
      };
    }
    checked.push({ id, compatibility });
  }

  const visible = request.onlyCompatible
    ? checked.filter((entry) => entry.compatibility.status !== "incompatible")
    : checked;
  const start = (request.page - 1) * request.pageSize;
  const pageEntries = visible.slice(start, start + request.pageSize);
  const summaries = await getProductSummariesByIds(
    db,
    pageEntries.map((entry) => entry.id),
  );
  const currency =
    request.currency ??
    (request.region ? regionByCode(request.region)?.currency : undefined) ??
    defaults.currency;
  const priced = await withPrices(db, summaries, {
    currency,
    region: request.region ?? defaults.region,
    now: defaults.now,
  });
  const compatibilityById = new Map(pageEntries.map((entry) => [entry.id, entry.compatibility]));

  return {
    items: priced.map((item) => ({
      ...item,
      compatibility: compatibilityById.get(item.id) ?? { status: null, reason: null, issues: 0 },
    })),
    total: visible.length,
    page: request.page,
    pageSize: request.pageSize,
    currency,
    facets,
    hiddenIncompatible: checked.length - visible.length,
    truncated,
  };
}
