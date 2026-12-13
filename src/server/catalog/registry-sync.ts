import "server-only";
import { notInArray, sql } from "drizzle-orm";
import { listAttributes } from "@/domain/hardware/attributes";
import { CATEGORY_LIST } from "@/domain/hardware/categories";
import type { Executor } from "../db/client";
import { attributeDefinitions, categories } from "../db/schema";

/**
 * Mirrors the code-defined category and attribute registries into the database. Idempotent; runs
 * after migrations. Attributes removed from code are marked deprecated, never deleted, because
 * historical spec values may reference them.
 */
export async function syncRegistry(
  db: Executor,
): Promise<{ categories: number; attributes: number }> {
  await db.transaction(async (tx) => {
    for (const [index, category] of CATEGORY_LIST.entries()) {
      await tx
        .insert(categories)
        .values({
          code: category.code,
          label: category.label,
          pluralLabel: category.pluralLabel,
          slug: category.slug,
          groupName: category.group,
          description: category.description,
          sortOrder: index,
        })
        .onConflictDoUpdate({
          target: categories.code,
          set: {
            label: category.label,
            pluralLabel: category.pluralLabel,
            slug: category.slug,
            groupName: category.group,
            description: category.description,
            sortOrder: index,
            updatedAt: sql`now()`,
          },
        });
    }

    const attributes = listAttributes();
    for (const attribute of attributes) {
      const values = {
        categoryCode: attribute.category,
        label: attribute.label,
        unit: attribute.unit ?? null,
        filterKind: attribute.filter,
        isCritical: attribute.critical,
        description: attribute.description ?? null,
        sortOrder: attribute.order,
        deprecatedAt: null,
      };
      await tx
        .insert(attributeDefinitions)
        .values({ key: attribute.key, ...values })
        .onConflictDoUpdate({
          target: attributeDefinitions.key,
          set: { ...values, updatedAt: sql`now()` },
        });
    }
    await tx
      .update(attributeDefinitions)
      .set({ deprecatedAt: sql`now()` })
      .where(
        notInArray(
          attributeDefinitions.key,
          attributes.map((attribute) => attribute.key),
        ),
      );
  });
  return { categories: CATEGORY_LIST.length, attributes: listAttributes().length };
}
