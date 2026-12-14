import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { ATTRIBUTES, isAttributeKey, parseAttributeValue } from "@/domain/hardware/attributes";
import type { CategoryCode } from "@/domain/hardware/categories";
import {
  computeCompleteness,
  type SourceKind,
  type SpecFact,
  type SpecSheet,
  type Verification,
} from "@/domain/hardware/spec-sheet";
import { jsonEquals } from "@/domain/shared/canonical-json";
import type { Confidence } from "@/domain/shared/confidence";
import type { Executor } from "../db/client";
import { dataSources, products, specValues } from "../db/schema";
import { NotFoundError, ValidationError, type ErrorIssue } from "../errors/app-error";
import { writeAudit } from "./audit";

export interface SpecWrite {
  readonly key: string;
  readonly value: unknown;
  readonly confidence: Confidence;
  readonly verification: Verification;
  /** Provenance is mandatory: every value must reference a data source. */
  readonly sourceId: string;
  readonly sourceUrl?: string | null;
  readonly note?: string | null;
}

export interface RecordSpecsInput {
  readonly productId: string;
  readonly writes: readonly SpecWrite[];
  readonly actor: string;
  /**
   * "select": the value becomes the product's current value (superseding the previous one).
   * "candidate": stored for review only; never affects the product until a reviewer selects it.
   * Community submissions must always use "candidate".
   */
  readonly mode: "select" | "candidate";
}

export interface RecordSpecsResult {
  readonly inserted: number;
  readonly unchanged: number;
  readonly superseded: number;
}

/** Validates writes against the attribute registry and the product's category. */
export function validateSpecWrites(
  category: CategoryCode,
  writes: readonly SpecWrite[],
): { issues: ErrorIssue[]; values: unknown[] } {
  const issues: ErrorIssue[] = [];
  const values: unknown[] = [];
  const seen = new Set<string>();
  writes.forEach((write, index) => {
    if (seen.has(write.key))
      issues.push({
        path: `${index}.key`,
        message: `Duplicate attribute "${write.key}" in one request`,
      });
    seen.add(write.key);
    const parsed = parseAttributeValue(write.key, write.value);
    if (!parsed.ok) {
      issues.push({ path: `${index}.value`, message: parsed.error });
      values.push(undefined);
      return;
    }
    if (isAttributeKey(write.key) && ATTRIBUTES[write.key].category !== category) {
      issues.push({
        path: `${index}.key`,
        message: `"${write.key}" does not belong to category "${category}"`,
      });
    }
    values.push(parsed.value);
  });
  return { issues, values };
}

/**
 * Records specification values with provenance. Selected values are append-only: the previous
 * selected value is marked superseded (kept for history), never overwritten. Re-recording an
 * identical value from the same source is a no-op, which makes imports idempotent.
 */
export async function recordSpecValues(
  db: Executor,
  input: RecordSpecsInput,
): Promise<RecordSpecsResult> {
  return db.transaction(async (tx) => {
    const [product] = await tx
      .select({ id: products.id, categoryCode: products.categoryCode })
      .from(products)
      .where(eq(products.id, input.productId))
      .limit(1);
    if (!product) throw new NotFoundError(`Product ${input.productId} not found`);

    const { issues, values } = validateSpecWrites(
      product.categoryCode as CategoryCode,
      input.writes,
    );
    if (issues.length > 0) throw new ValidationError("Invalid specification values", issues);

    const now = new Date();
    let inserted = 0;
    let unchanged = 0;
    let superseded = 0;

    for (const [index, write] of input.writes.entries()) {
      const value = values[index];
      if (input.mode === "select") {
        const [current] = await tx
          .select()
          .from(specValues)
          .where(
            and(
              eq(specValues.productId, product.id),
              eq(specValues.attributeKey, write.key),
              eq(specValues.status, "selected"),
            ),
          )
          .limit(1);
        if (
          current &&
          jsonEquals(current.value, value) &&
          current.sourceId === write.sourceId &&
          current.verification === write.verification &&
          current.confidence === write.confidence &&
          // Adding or changing a value's source link is a change too (history keeps the old row).
          (current.sourceUrl ?? null) === (write.sourceUrl ?? null)
        ) {
          unchanged += 1;
          continue;
        }
        // A source repeating what it said before does not undo a newer value from another source
        // (e.g. a reviewed community correction, D-024); a source changing its value does.
        if (current && write.sourceId && current.sourceId !== write.sourceId) {
          const [lastFromSource] = await tx
            .select({ value: specValues.value })
            .from(specValues)
            .where(
              and(
                eq(specValues.productId, product.id),
                eq(specValues.attributeKey, write.key),
                eq(specValues.sourceId, write.sourceId),
                ne(specValues.status, "candidate"),
              ),
            )
            .orderBy(desc(specValues.recordedAt))
            .limit(1);
          if (lastFromSource && jsonEquals(lastFromSource.value, value)) {
            unchanged += 1;
            continue;
          }
        }
        if (current) {
          await tx
            .update(specValues)
            .set({ status: "superseded", supersededAt: now })
            .where(eq(specValues.id, current.id));
          superseded += 1;
        }
      }
      await tx.insert(specValues).values({
        productId: product.id,
        attributeKey: write.key,
        value,
        status: input.mode === "select" ? "selected" : "candidate",
        confidence: write.confidence,
        verification: write.verification,
        sourceId: write.sourceId,
        sourceUrl: write.sourceUrl ?? null,
        note: write.note ?? null,
        recordedAt: now,
        recordedBy: input.actor,
      });
      inserted += 1;
    }

    if (inserted > 0) {
      await writeAudit(tx, {
        actor: input.actor,
        action: input.mode === "select" ? "spec.record" : "spec.propose",
        entityType: "product",
        entityId: product.id,
        after: { keys: input.writes.map((write) => write.key), inserted, superseded },
      });
      if (input.mode === "select") await rebuildSpecProjection(tx, product.id);
    }
    return { inserted, unchanged, superseded };
  });
}

/** Rebuilds products.specs, completeness and verified share from the selected spec values. */
export async function rebuildSpecProjection(db: Executor, productId: string): Promise<SpecSheet> {
  const [product] = await db
    .select({ id: products.id, categoryCode: products.categoryCode, name: products.name })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!product) throw new NotFoundError(`Product ${productId} not found`);

  const rows = await db
    .select({
      key: specValues.attributeKey,
      value: specValues.value,
      confidence: specValues.confidence,
      verification: specValues.verification,
      sourceKind: dataSources.kind,
    })
    .from(specValues)
    .leftJoin(dataSources, eq(dataSources.id, specValues.sourceId))
    .where(and(eq(specValues.productId, productId), eq(specValues.status, "selected")));

  const specs: Record<string, SpecFact> = {};
  for (const row of rows) {
    if (!isAttributeKey(row.key)) continue; // deprecated attribute: kept in history, not projected
    specs[row.key] = {
      value: row.value,
      confidence: row.confidence,
      verification: row.verification,
      sourceKind: (row.sourceKind ?? "import") as SourceKind,
    };
  }
  const sheet = specs as SpecSheet;
  const completeness = computeCompleteness({
    id: product.id,
    category: product.categoryCode as CategoryCode,
    name: product.name,
    manufacturer: "",
    specs: sheet,
  });
  await db
    .update(products)
    .set({
      specs: sheet,
      completeness: Number(completeness.score.toFixed(3)),
      verifiedShare: Number(completeness.verifiedShare.toFixed(3)),
      updatedAt: new Date(),
    })
    .where(eq(products.id, productId));
  return sheet;
}
