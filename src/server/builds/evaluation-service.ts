import "server-only";
import { z } from "zod";
import { REGION_CODES, regionByCode } from "@/domain/pricing/regions";
import {
  type BuildComponent,
  type BuildItemInput,
  BuildItemsInput,
  validateBuildItems,
} from "@/domain/build/build";
import { evaluateBuild } from "@/domain/build/evaluation";
import { type CurrencyCode, CurrencyCodeSchema } from "@/domain/pricing/money";
import { priceBuild } from "@/domain/pricing/prices";
import type { DraftEvaluation } from "@/lib/contracts";
import { loadComponentSnapshots, type ResolvedComponent } from "../catalog/queries";
import type { Executor } from "../db/client";
import { NotFoundError, ValidationError, issuesFromZod } from "../errors/app-error";
import { availablePriceCurrencies, loadCurrentPrices } from "../pricing/queries";
import { loadRuleSettings } from "./rule-settings";

export const EvaluateRequest = z.object({
  items: BuildItemsInput,
  currency: CurrencyCodeSchema.optional(),
  /** Country whose shop prices are used; its currency is the default currency. */
  region: z.enum(REGION_CODES).optional(),
});
export type EvaluateRequest = z.input<typeof EvaluateRequest>;

export interface EvaluationDefaults {
  readonly currency: CurrencyCode;
  readonly region: string;
  readonly now?: Date;
}

/**
 * Evaluates a draft build (a list of catalog product ids) end to end: structural validation,
 * component loading, compatibility, power, completion and pricing.
 */
/**
 * Loads and validates a build's line items: every product must exist, be published, belong to the
 * stated category, and respect the slot rules. Item ids are "<category>-<index>".
 */
export async function resolveBuildComponents(
  db: Executor,
  items: readonly BuildItemInput[],
): Promise<{ components: BuildComponent[]; resolved: Map<string, ResolvedComponent> }> {
  const resolved = await loadComponentSnapshots(
    db,
    items.map((item) => item.productId),
  );
  const missing = items.filter((item) => !resolved.has(item.productId));
  if (missing.length > 0) {
    throw new NotFoundError(
      `Unknown product${missing.length === 1 ? "" : "s"}: ${missing.map((item) => item.productId).join(", ")}`,
    );
  }
  const categories = new Map(
    [...resolved].map(([id, component]) => [id, component.snapshot.category]),
  );
  const issues = validateBuildItems(items, categories);
  if (issues.length > 0) {
    throw new ValidationError(
      "Build items are not valid",
      issues.map((issue) => ({ path: `items.${issue.index ?? 0}`, message: issue.message })),
    );
  }
  const components: BuildComponent[] = items.map((item, index) => ({
    itemId: `${item.category}-${index}`,
    quantity: item.quantity,
    product: resolved.get(item.productId)!.snapshot,
  }));
  return { components, resolved };
}

export async function evaluateDraft(
  db: Executor,
  raw: unknown,
  defaults: EvaluationDefaults,
): Promise<DraftEvaluation> {
  const parsed = EvaluateRequest.safeParse(raw);
  if (!parsed.success) throw new ValidationError("Invalid build", issuesFromZod(parsed.error));
  const request = parsed.data;

  const { components, resolved } = await resolveBuildComponents(db, request.items);
  const settings = await loadRuleSettings(db);
  const evaluation = evaluateBuild({ components }, { settings });

  const region = request.region ?? defaults.region;
  const currency =
    request.currency ??
    (request.region ? regionByCode(request.region)?.currency : undefined) ??
    defaults.currency;
  const productIds = request.items.map((item) => item.productId);
  const [prices, priceCurrencies] = await Promise.all([
    loadCurrentPrices(db, productIds, currency),
    availablePriceCurrencies(db, productIds),
  ]);
  const pricing = priceBuild(
    components.map((component) => ({
      itemId: component.itemId,
      productId: component.product.id,
      category: component.product.category,
      quantity: component.quantity,
    })),
    prices,
    { currency, regionCode: region, now: defaults.now ?? new Date() },
  );

  return {
    ...evaluation,
    items: components.map((component) => ({
      itemId: component.itemId,
      category: component.product.category,
      productId: component.product.id,
      slug: resolved.get(component.product.id)!.slug,
      name: component.product.name,
      manufacturer: component.product.manufacturer,
      quantity: component.quantity,
    })),
    pricing,
    priceCurrencies,
    evaluatedAt: (defaults.now ?? new Date()).toISOString(),
  };
}
