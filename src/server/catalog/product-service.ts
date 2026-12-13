import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { CATEGORIES, CATEGORY_CODES } from "@/domain/hardware/categories";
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
});

export const ProductInput = z.object({
  category: z.enum(CATEGORY_CODES),
  manufacturerSlug: z.string().min(1),
  name: z.string().trim().min(2).max(200),
  modelNumber: z.string().trim().min(1).max(120).nullish(),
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
  const [row] = await db
    .insert(manufacturers)
    .values({ slug: input.slug, name: input.name, websiteUrl: input.websiteUrl ?? null })
    .onConflictDoUpdate({
      target: manufacturers.slug,
      set: { name: input.name, websiteUrl: input.websiteUrl ?? null, updatedAt: new Date() },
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

    const values = {
      categoryCode: input.category,
      manufacturerId: manufacturer.id,
      name: input.name,
      modelNumber: input.modelNumber ?? null,
      productLine: input.productLine ?? null,
      generation: input.generation ?? null,
      releaseDate: input.releaseDate ?? null,
      lifecycle: input.lifecycle,
      description: input.description ?? null,
      manufacturerUrl: input.manufacturerUrl ?? null,
      documentationUrl: input.documentationUrl ?? null,
      searchText: searchText([
        manufacturer.name,
        input.name,
        input.productLine,
        input.modelNumber,
        input.generation,
        CATEGORIES[input.category].label,
      ]),
    };

    const found = existing[0];
    if (found) {
      if (found.categoryCode !== input.category) {
        throw new ConflictError(
          `Product ${found.slug} already exists in category "${found.categoryCode}"`,
        );
      }
      const changed = (Object.keys(values) as (keyof typeof values)[]).filter(
        (key) => found[key] !== values[key],
      );
      if (changed.length > 0) {
        await tx
          .update(products)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(products.id, found.id));
        await writeAudit(tx, {
          actor,
          action: "product.update",
          entityType: "product",
          entityId: found.id,
          before: Object.fromEntries(changed.map((key) => [key, found[key]])),
          after: Object.fromEntries(changed.map((key) => [key, values[key]])),
        });
      }
      return { id: found.id, slug: found.slug, created: false, changed: changed.length > 0 };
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
      .values({ ...values, slug })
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
