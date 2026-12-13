import { canonicalJson } from "../shared/canonical-json";
import { attributesForCategory, type AttributeKey, type Unit } from "./attributes";
import type { CategoryCode } from "./categories";
import { formatSpecValue } from "./format";
import { type ComponentSnapshot, effectiveConfidence } from "./spec-sheet";

/**
 * Side-by-side comparison of products from one category. Pure: the caller loads the snapshots.
 * "Best" is only marked for attributes whose better direction is objective (registry `better`),
 * and only when at least two products have known, different values.
 */

export const MAX_COMPARE_ITEMS = 4;

export interface ComparisonCell {
  readonly display: string;
  readonly value: unknown;
  readonly verification: string;
  readonly confidence: string;
}

export interface ComparisonRow {
  readonly key: AttributeKey;
  readonly label: string;
  readonly unit: Unit | null;
  /** One cell per product, in input order; null = unknown. */
  readonly cells: readonly (ComparisonCell | null)[];
  /** True when not all products share the same known value (unknown counts as different). */
  readonly differs: boolean;
  /** Indexes of the products with the best value, when an objective direction exists. */
  readonly best: readonly number[];
  readonly better: "higher" | "lower" | null;
}

export interface Comparison {
  readonly category: CategoryCode;
  readonly rows: readonly ComparisonRow[];
  readonly differingRows: number;
}

export class ComparisonError extends Error {
  override readonly name = "ComparisonError";
}

export function compareComponents(components: readonly ComponentSnapshot[]): Comparison {
  if (components.length < 2) throw new ComparisonError("Select at least two products to compare.");
  if (components.length > MAX_COMPARE_ITEMS) {
    throw new ComparisonError(`Compare at most ${MAX_COMPARE_ITEMS} products at a time.`);
  }
  const category = components[0]!.category;
  if (components.some((component) => component.category !== category)) {
    throw new ComparisonError("Only products from the same category can be compared.");
  }

  const rows: ComparisonRow[] = [];
  for (const attribute of attributesForCategory(category)) {
    const key = attribute.key as AttributeKey;
    const cells = components.map((component): ComparisonCell | null => {
      const fact = component.specs[key];
      if (!fact) return null;
      return {
        display: formatSpecValue(key, fact.value),
        value: fact.value,
        verification: fact.verification,
        confidence: effectiveConfidence(fact),
      };
    });
    if (cells.every((cell) => cell === null)) continue;

    const serialized = cells.map((cell) => (cell ? canonicalJson(cell.value) : null));
    const differs = serialized.some((value) => value === null || value !== serialized[0]);

    let best: number[] = [];
    if (attribute.better && differs) {
      const numeric = cells
        .map((cell, index) => ({
          index,
          value: typeof cell?.value === "number" ? cell.value : undefined,
        }))
        .filter((entry): entry is { index: number; value: number } => entry.value !== undefined);
      if (numeric.length >= 2) {
        const target =
          attribute.better === "higher"
            ? Math.max(...numeric.map((entry) => entry.value))
            : Math.min(...numeric.map((entry) => entry.value));
        best = numeric.filter((entry) => entry.value === target).map((entry) => entry.index);
        if (best.length === numeric.length) best = [];
      }
    }

    rows.push({
      key,
      label: attribute.label,
      unit: attribute.unit ?? null,
      cells,
      differs,
      best,
      better: attribute.better ?? null,
    });
  }
  return { category, rows, differingRows: rows.filter((row) => row.differs).length };
}
