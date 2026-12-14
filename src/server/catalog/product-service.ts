import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { ProductCorrections, ProductField } from "@/domain/catalog/contributions";
import { ManufacturerSyncConfig } from "@/domain/catalog/official";
import { CATEGORIES, CATEGORY_CODES } from "@/domain/hardware/categories";
import { validateProductName } from "@/domain/hardware/naming";
import type { Executor } from "../db/client";
import { manufacturers, products } from "../db/schema";
import { ConflictError, NotFoundError, ValidationError, issuesFromZod } from "../errors/app-error";
import { writeAudit } from "./audit";

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

export const ManufacturerInput = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: z.string().trim().min(1).max(120),
  websiteUrl: z.url().nullish(),
  /**
   * Reading the manufacturer's official product pages (D-023). Optional: an entry without it
   * leaves the stored setting unchanged, so one file can own it.
   */
  catalogSync: z
    .object({
      enabled: z.boolean(),
      note: z.string().max(300).nullish(),
      config: ManufacturerSyncConfig.nullish(),
    })
    .refine((value) => !value.enabled || value.config, {
      message: "an enabled manufacturer needs a catalog sync config",
    })
    .optional(),
});

export const ProductInput = z.object({
  category: z.enum(CATEGORY_CODES),
  manufacturerSlug: z.string().min(1),
  name: z.string().trim().min(2).max(200),
  /**
   * Earlier names of this product in our catalog (for corrections to the official name). The
   * product keeps its id and URL slug; only the displayed name changes.
   */
  formerNames: z.array(z.string().trim().min(2).max(200)).max(10).default([]),
  modelNumber: z.string().trim().min(1).max(120).nullish(),
  /** Only set by the official-page job: new products start as drafts there (D-023). */
  recordStatus: z.enum(["draft", "published", "archived"]).optional(),
  origin: z.enum(["curated", "official"]).optional(),
  productLine: z.string().trim().min(1).max(120).nullish(),
  generation: z.string().trim().min(1).max(120).nullish(),
  releaseDate: z.iso.date().nullish(),
  lifecycle: z.enum(["announced", "active", "end_of_life", "discontinued"]).default("active"),
  description: z.string().trim().max(4000).nullish(),
  manufacturerUrl: z.url().nullish(),
  documentationUrl: z.url().nullish(),
});
export type ProductInput = z.input<typeof ProductInput>;

export async function upsertManufacturer(
  db: Executor,
  raw: z.input<typeof ManufacturerInput>,
): Promise<string> {
  const parsed = ManufacturerInput.safeParse(raw);
  if (!parsed.success)
    throw new ValidationError("Invalid manufacturer", issuesFromZod(parsed.error));
  const input = parsed.data;
  const sync = input.catalogSync
    ? {
        catalogSyncEnabled: input.catalogSync.enabled,
        catalogSyncConfig: input.catalogSync.config ?? null,
        catalogSyncNote: input.catalogSync.note ?? null,
      }
    : {};
  const [row] = await db
    .insert(manufacturers)
    .values({ slug: input.slug, name: input.name, websiteUrl: input.websiteUrl ?? null, ...sync })
    .onConflictDoUpdate({
      target: manufacturers.slug,
      set: {
        name: input.name,
        websiteUrl: input.websiteUrl ?? null,
        ...sync,
        updatedAt: new Date(),
      },
    })
    .returning({ id: manufacturers.id });
  if (!row) throw new Error("Manufacturer upsert returned no row");
  return row.id;
}

/**
 * Text indexed for full-text search. Prefix search only matches the start of a token, so mixed
 * letter/digit tokens are also indexed as their parts: "9800x3d" adds "9800" and "x3d", and
 * "i5-14600k" adds "14600" and "k", so searches such as "x3d" or "14600" find the product.
 */
export function searchText(parts: readonly (string | null | undefined)[]): string {
  const base = parts
    .filter((part): part is string => Boolean(part))
    .join(" ")
    .toLowerCase();
  const variants = new Set<string>();
  for (const token of base.split(/[^\p{L}\p{N}]+/u)) {
    const pieces = token.split(/(?<=\p{N})(?=\p{L})|(?<=\p{L})(?=\p{N})/u);
    if (pieces.length < 2) continue;
    // Keep digit runs together with the letters that follow them as a suffix ("x3d" from "9800x3d").
    for (let index = 1; index < pieces.length; index += 1)
      variants.add(pieces.slice(index).join(""));
    for (const piece of pieces) if (piece.length > 1) variants.add(piece);
  }
  return variants.size > 0 ? `${base} ${[...variants].join(" ")}` : base;
}

export interface UpsertProductResult {
  readonly id: string;
  readonly slug: string;
  readonly created: boolean;
  /** For existing products: whether any core field changed. */
  readonly changed: boolean;
}

type CorrectableFields = Record<ProductField, string | null>;

/**
 * Keeps reviewed corrections (D-024) through re-imports: an import that still states the value a
 * correction replaced keeps the correction; an import that states another value wins, and the
 * correction marker is dropped.
 */
function keepCorrections(
  found: CorrectableFields & { readonly corrections: ProductCorrections },
  stated: CorrectableFields,
): { fields: CorrectableFields; corrections: ProductCorrections } {
  const fields = { ...stated };
  const corrections: Record<string, unknown> = {};
  for (const field of Object.keys(found.corrections) as ProductField[]) {
    const marker = found.corrections[field];
    if (!marker) continue;
    if (stated[field] === marker.from) {
      fields[field] = found[field];
      corrections[field] = marker;
    } else if (stated[field] === found[field]) {
      corrections[field] = marker;
    }
  }
  return { fields, corrections: corrections as ProductCorrections };
}

/**
 * Creates or updates a product's core record. Products are matched by manufacturer + model number
 * when a model number exists, otherwise by slug. Specifications are written separately through
 * the spec service so that provenance is always recorded.
 */
export async function upsertProduct(
  db: Executor,
  raw: ProductInput,
  actor: string,
): Promise<UpsertProductResult> {
  const parsed = ProductInput.safeParse(raw);
  if (!parsed.success) throw new ValidationError("Invalid product", issuesFromZod(parsed.error));
  const input = parsed.data;

  return db.transaction(async (tx) => {
    const [manufacturer] = await tx
      .select({ id: manufacturers.id, name: manufacturers.name })
      .from(manufacturers)
      .where(eq(manufacturers.slug, input.manufacturerSlug))
      .limit(1);
    if (!manufacturer)
      throw new NotFoundError(`Manufacturer "${input.manufacturerSlug}" not found`);

    const slug = slugify(`${manufacturer.name} ${input.name}`);
    const existing = input.modelNumber
      ? await tx
          .select()
          .from(products)
          .where(
            and(
              eq(products.manufacturerId, manufacturer.id),
              eq(products.modelNumber, input.modelNumber),
            ),
          )
          .limit(1)
      : await tx.select().from(products).where(eq(products.slug, slug)).limit(1);
    if (existing.length === 0 && input.modelNumber) {
      // The part number may have been corrected since (D-024): match on the corrected product.
      const corrected = await tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.manufacturerId, manufacturer.id),
            sql`${products.corrections} -> 'modelNumber' ->> 'from' = ${input.modelNumber}`,
          ),
        )
        .limit(1);
      existing.push(...corrected);
    }
    if (existing.length === 0) {
      for (const former of input.formerNames) {
        const formerSlug = slugify(`${manufacturer.name} ${former}`);
        const match = await tx
          .select()
          .from(products)
          .where(eq(products.slug, formerSlug))
          .limit(1);
        if (match.length > 0) {
          existing.push(...match);
          break;
        }
      }
    }

    const nameIssues = validateProductName(input.name, manufacturer.name);
    if (nameIssues.length > 0) {
      throw new ValidationError(
        `"${input.name}" is not an official product name`,
        nameIssues.map((issue) => ({ path: "name", message: issue.message })),
      );
    }

    const found = existing[0];
    const stated: Record<ProductField, string | null> = {
      name: input.name,
      modelNumber: input.modelNumber ?? null,
      // An official link found by the catalog job (D-023) survives re-imports of data without one.
      manufacturerUrl: input.manufacturerUrl ?? found?.manufacturerUrl ?? null,
      releaseDate: input.releaseDate ?? null,
    };
    const { fields, corrections } = found
      ? keepCorrections(found, stated)
      : { fields: stated, corrections: {} };

    const values = {
      categoryCode: input.category,
      manufacturerId: manufacturer.id,
      name: fields.name ?? input.name,
      modelNumber: fields.modelNumber,
      productLine: input.productLine ?? null,
      generation: input.generation ?? null,
      releaseDate: fields.releaseDate,
      lifecycle: input.lifecycle,
      description: input.description ?? null,
      manufacturerUrl: fields.manufacturerUrl,
      documentationUrl: input.documentationUrl ?? null,
      searchText: searchText([
        manufacturer.name,
        fields.name ?? input.name,
        input.productLine,
        fields.modelNumber,
        input.generation,
        CATEGORIES[input.category].label,
      ]),
    };

    if (found) {
      if (found.categoryCode !== input.category) {
        throw new ConflictError(
          `Product ${found.slug} already exists in category "${found.categoryCode}"`,
        );
      }
      // A corrected (official) name also gets its canonical URL slug, so fresh and existing
      // databases agree. Saved builds reference products by id and are unaffected.
      let nextSlug = found.slug;
      if (found.name !== values.name && found.slug !== slug && !corrections.name) {
        const [taken] = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.slug, slug))
          .limit(1);
        if (!taken) nextSlug = slug;
      }
      const changed = (Object.keys(values) as (keyof typeof values)[]).filter(
        (key) => found[key] !== values[key],
      );
      const correctionsChanged =
        Object.keys(corrections).length !== Object.keys(found.corrections).length;
      if (changed.length > 0 || correctionsChanged) {
        await tx
          .update(products)
          .set({ ...values, corrections, slug: nextSlug, updatedAt: new Date() })
          .where(eq(products.id, found.id));
      }
      if (changed.length > 0) {
        await writeAudit(tx, {
          actor,
          action: "product.update",
          entityType: "product",
          entityId: found.id,
          before: {
            ...Object.fromEntries(changed.map((key) => [key, found[key]])),
            ...(nextSlug !== found.slug ? { slug: found.slug } : {}),
          },
          after: {
            ...Object.fromEntries(changed.map((key) => [key, values[key]])),
            ...(nextSlug !== found.slug ? { slug: nextSlug } : {}),
          },
        });
      }
      return { id: found.id, slug: nextSlug, created: false, changed: changed.length > 0 };
    }

    const [slugTaken] = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, slug))
      .limit(1);
    if (slugTaken)
      throw new ConflictError(`A product with slug "${slug}" already exists (possible duplicate)`);

    const [row] = await tx
      .insert(products)
      .values({
        ...values,
        slug,
        ...(input.recordStatus ? { recordStatus: input.recordStatus } : {}),
        ...(input.origin ? { origin: input.origin } : {}),
      })
      .returning({ id: products.id });
    if (!row) throw new Error("Product insert returned no row");
    await writeAudit(tx, {
      actor,
      action: "product.create",
      entityType: "product",
      entityId: row.id,
      after: { slug, ...input },
    });
    return { id: row.id, slug, created: true, changed: true };
  });
}
