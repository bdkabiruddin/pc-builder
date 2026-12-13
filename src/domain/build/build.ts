import { z } from "zod";
import { CATEGORIES, CATEGORY_CODES, type CategoryCode } from "../hardware/categories";
import type { ComponentSnapshot } from "../hardware/spec-sheet";
import { getValue } from "../hardware/spec-sheet";

/** A line item in a build as stored/transported (references a catalog product). */
export const BuildItemInput = z.object({
  category: z.enum(CATEGORY_CODES),
  productId: z.uuid(),
  quantity: z.int().min(1).max(16).default(1),
});
export type BuildItemInput = z.output<typeof BuildItemInput>;

export const BuildItemsInput = z.array(BuildItemInput).max(64);

/** A resolved line item: the catalog component plus its quantity. */
export interface BuildComponent {
  /** Stable id of the line item within the build (index-based for drafts). */
  readonly itemId: string;
  readonly quantity: number;
  readonly product: ComponentSnapshot;
}

export interface BuildSnapshot {
  readonly components: readonly BuildComponent[];
}

export function componentsOf(
  build: BuildSnapshot,
  category: CategoryCode,
): readonly BuildComponent[] {
  return build.components.filter((component) => component.product.category === category);
}

/** The single component of a max-one category, if present. */
export function componentOf(
  build: BuildSnapshot,
  category: CategoryCode,
): BuildComponent | undefined {
  return build.components.find((component) => component.product.category === category);
}

export interface BuildItemIssue {
  readonly code:
    | "TOO_MANY_ITEMS"
    | "QUANTITY_NOT_ALLOWED"
    | "QUANTITY_TOO_HIGH"
    | "CATEGORY_MISMATCH"
    | "DUPLICATE_PRODUCT";
  readonly category: CategoryCode;
  readonly message: string;
  readonly index?: number;
}

/**
 * Structural validation of a build's line items against the slot rules.
 * `resolvedCategories` (productId → category) lets callers verify that each referenced product
 * really belongs to the category it was placed in.
 */
export function validateBuildItems(
  items: readonly BuildItemInput[],
  resolvedCategories?: ReadonlyMap<string, CategoryCode>,
): BuildItemIssue[] {
  const issues: BuildItemIssue[] = [];
  const counts = new Map<CategoryCode, number>();
  const seen = new Set<string>();

  items.forEach((item, index) => {
    const rules = CATEGORIES[item.category].slot;
    const count = (counts.get(item.category) ?? 0) + 1;
    counts.set(item.category, count);

    if (count > rules.maxItems) {
      issues.push({
        code: "TOO_MANY_ITEMS",
        category: item.category,
        index,
        message: `${CATEGORIES[item.category].label} allows at most ${rules.maxItems} item${rules.maxItems === 1 ? "" : "s"}.`,
      });
    }
    if (item.quantity > 1 && rules.maxQuantity === 1) {
      issues.push({
        code: "QUANTITY_NOT_ALLOWED",
        category: item.category,
        index,
        message: `${CATEGORIES[item.category].label} cannot have a quantity above 1.`,
      });
    } else if (item.quantity > rules.maxQuantity) {
      issues.push({
        code: "QUANTITY_TOO_HIGH",
        category: item.category,
        index,
        message: `${CATEGORIES[item.category].label} quantity cannot exceed ${rules.maxQuantity}.`,
      });
    }
    const key = `${item.category}:${item.productId}`;
    if (seen.has(key)) {
      issues.push({
        code: "DUPLICATE_PRODUCT",
        category: item.category,
        index,
        message: "The same product appears twice; increase its quantity instead.",
      });
    }
    seen.add(key);

    const actual = resolvedCategories?.get(item.productId);
    if (resolvedCategories && actual && actual !== item.category) {
      issues.push({
        code: "CATEGORY_MISMATCH",
        category: item.category,
        index,
        message: `Product belongs to category "${actual}", not "${item.category}".`,
      });
    }
  });

  return issues;
}

export type RequirementState = "satisfied" | "missing" | "not_required";

export interface SlotRequirement {
  readonly category: CategoryCode;
  readonly state: RequirementState;
  /** Why the slot is (not) required, for conditional slots. */
  readonly reason?: string;
}

export interface BuildCompletion {
  /** 0–100, integer. Share of required slots that are filled. */
  readonly percent: number;
  readonly requirements: readonly SlotRequirement[];
  readonly missing: readonly CategoryCode[];
  readonly isComplete: boolean;
}

function conditionalRequirement(build: BuildSnapshot, category: CategoryCode): SlotRequirement {
  const filled = componentsOf(build, category).length > 0;
  const cpu = componentOf(build, "cpu");

  if (category === "cpu_cooler") {
    if (filled) return { category, state: "satisfied" };
    const included = cpu ? getValue(cpu.product, "cpu.cooler_included") : undefined;
    if (included === true) {
      return { category, state: "not_required", reason: "The selected CPU includes a cooler." };
    }
    return {
      category,
      state: "missing",
      reason: cpu
        ? included === false
          ? "The selected CPU does not include a cooler."
          : "It is unknown whether the selected CPU includes a cooler."
        : undefined,
    };
  }

  if (category === "gpu") {
    if (filled) return { category, state: "satisfied" };
    const igpu = cpu ? getValue(cpu.product, "cpu.integrated_graphics") : undefined;
    if (igpu === true) {
      return {
        category,
        state: "not_required",
        reason: "The selected CPU has integrated graphics.",
      };
    }
    return {
      category,
      state: "missing",
      reason: cpu
        ? igpu === false
          ? "The selected CPU has no integrated graphics."
          : "It is unknown whether the selected CPU has integrated graphics."
        : "A graphics card is required unless the CPU has integrated graphics.",
    };
  }

  return { category, state: filled ? "satisfied" : "missing" };
}

export function computeCompletion(build: BuildSnapshot): BuildCompletion {
  const requirements: SlotRequirement[] = [];
  for (const code of CATEGORY_CODES) {
    const rule = CATEGORIES[code].slot.required;
    if (rule === "never") continue;
    if (rule === "always") {
      requirements.push({
        category: code,
        state: componentsOf(build, code).length > 0 ? "satisfied" : "missing",
      });
    } else {
      requirements.push(conditionalRequirement(build, code));
    }
  }
  const counted = requirements.filter((requirement) => requirement.state !== "not_required");
  const satisfied = counted.filter((requirement) => requirement.state === "satisfied").length;
  const missing = counted
    .filter((requirement) => requirement.state === "missing")
    .map((r) => r.category);
  const percent = counted.length === 0 ? 100 : Math.round((satisfied / counted.length) * 100);
  return { percent, requirements, missing, isComplete: missing.length === 0 };
}
