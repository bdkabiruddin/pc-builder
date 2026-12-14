import "server-only";
import { and, asc, count, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import {
  type AttributeKey,
  attributesForCategory,
  isAttributeKey,
} from "@/domain/hardware/attributes";
import { CATEGORIES, CATEGORY_CODES, type CategoryCode } from "@/domain/hardware/categories";
import {
  type FacetResult,
  facetsForCategory,
  type FilterSelection,
  parseSpecSort,
} from "@/domain/hardware/filters";
import type { ComponentSnapshot, SpecSheet } from "@/domain/hardware/spec-sheet";
import type {
  ManufacturerFacet,
  ProductDetail,
  ProductPage,
  ProductSummary,
  SpecProvenance,
} from "@/lib/contracts";
import type { Executor } from "../db/client";
import { dataSources, manufacturers, products, specValues } from "../db/schema";
import { NotFoundError } from "../errors/app-error";
import { computeFacetsSql, filterConditions, numericValue } from "./filtering";

export const SORT_OPTIONS = ["relevance", "name", "newest", "completeness"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

/** Data-quality filter: "complete" = every applicable critical spec known; "verified" = all verified. */
export const QUALITY_OPTIONS = ["any", "complete", "verified"] as const;
export type QualityOption = (typeof QUALITY_OPTIONS)[number];

export const ProductListQuery = z.object({
  category: z.enum(CATEGORY_CODES).optional(),
  q: z.string().trim().max(120).optional(),
  manufacturer: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(64)
    .optional(),
  /** A SORT_OPTIONS value or, with a category, a spec sort such as "gpu.vram_gb.desc". */
  sort: z.string().trim().max(80).default("relevance"),
  quality: z.enum(QUALITY_OPTIONS).default("any"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});
export type ProductListQuery = z.output<typeof ProductListQuery>;

/**
 * Converts free text into a prefix tsquery over the 'simple' configuration. Only letters and digits
 * survive, so user input can never inject tsquery operators.
 */
export function toPrefixTsQuery(text: string): string | null {
  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 0)
    .slice(0, 8);
  if (tokens.length === 0) return null;
  return tokens.map((token) => `${token}:*`).join(" & ");
}

const summaryColumns = {
  id: products.id,
  slug: products.slug,
  name: products.name,
  category: products.categoryCode,
  manufacturerSlug: manufacturers.slug,
  manufacturerName: manufacturers.name,
  productLine: products.productLine,
  releaseDate: products.releaseDate,
  lifecycle: products.lifecycle,
  specs: products.specs,
  completeness: products.completeness,
  verifiedShare: products.verifiedShare,
  imageUrl: products.imageUrl,
};

type SummaryRow = {
  id: string;
  slug: string;
  name: string;
  category: string;
  manufacturerSlug: string;
  manufacturerName: string;
  productLine: string | null;
  releaseDate: string | null;
  lifecycle: string;
  specs: SpecSheet;
  completeness: number;
  verifiedShare: number;
  imageUrl: string | null;
};

function toSummary(row: SummaryRow): ProductSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category as CategoryCode,
    manufacturer: { slug: row.manufacturerSlug, name: row.manufacturerName },
    productLine: row.productLine,
    releaseDate: row.releaseDate,
    lifecycle: row.lifecycle,
    specs: row.specs,
    completeness: Number(row.completeness),
    verifiedShare: Number(row.verifiedShare),
    imageUrl: row.imageUrl,
  };
}

/** Conditions shared by listings and facets: everything except attribute filters. */
export function baseListConditions(query: ProductListQuery): SQL[] {
  const conditions: SQL[] = [eq(products.recordStatus, "published")];
  if (query.category) conditions.push(eq(products.categoryCode, query.category));
  if (query.manufacturer) conditions.push(eq(manufacturers.slug, query.manufacturer));
  const tsQuery = query.q ? toPrefixTsQuery(query.q) : null;
  if (tsQuery) conditions.push(sql`${products.searchVector} @@ to_tsquery('simple', ${tsQuery})`);
  if (query.quality === "complete") conditions.push(sql`${products.completeness} >= 1`);
  if (query.quality === "verified") {
    conditions.push(sql`${products.completeness} >= 1 and ${products.verifiedShare} >= 1`);
  }
  return conditions;
}

function listOrder(query: ProductListQuery): SQL[] {
  const tsQuery = query.q ? toPrefixTsQuery(query.q) : null;
  const specSort = query.category ? parseSpecSort(query.category, query.sort) : undefined;
  if (specSort) {
    return [
      sql`${numericValue(specSort.facet)} ${specSort.direction === "desc" ? sql`desc` : sql`asc`} nulls last`,
      asc(products.name),
    ];
  }
  switch (query.sort) {
    case "name":
      return [asc(products.name)];
    case "newest":
      return [sql`${products.releaseDate} desc nulls last`, asc(products.name)];
    case "completeness":
      return [desc(products.completeness), asc(products.name)];
    default:
      return tsQuery
        ? [
            sql`ts_rank(${products.searchVector}, to_tsquery('simple', ${tsQuery})) desc`,
            asc(products.name),
          ]
        : [asc(manufacturers.name), asc(products.name)];
  }
}

function facetDefinitions(query: ProductListQuery) {
  return query.category ? facetsForCategory(query.category) : [];
}

export async function listProducts(
  db: Executor,
  query: ProductListQuery,
  filters: FilterSelection = {},
): Promise<ProductPage> {
  const where = and(
    ...baseListConditions(query),
    ...filterConditions(facetDefinitions(query), filters),
  );
  const [rows, totals] = await Promise.all([
    db
      .select(summaryColumns)
      .from(products)
      .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
      .where(where)
      .orderBy(...listOrder(query))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db
      .select({ total: count() })
      .from(products)
      .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
      .where(where),
  ]);

  return {
    items: rows.map(toSummary),
    total: totals[0]?.total ?? 0,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** Ids of every product matching a listing (in listing order), capped at `limit`. */
export async function listMatchingProductIds(
  db: Executor,
  query: ProductListQuery,
  filters: FilterSelection,
  limit: number,
): Promise<string[]> {
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(and(...baseListConditions(query), ...filterConditions(facetDefinitions(query), filters)))
    .orderBy(...listOrder(query))
    .limit(limit);
  return rows.map((row) => row.id);
}

/** Facets for a category listing (empty without a category). */
export async function listFacets(
  db: Executor,
  query: ProductListQuery,
  filters: FilterSelection,
): Promise<FacetResult[]> {
  if (!query.category) return [];
  return computeFacetsSql(db, baseListConditions(query), facetDefinitions(query), filters);
}

export async function getProductSummariesByIds(
  db: Executor,
  ids: readonly string[],
): Promise<ProductSummary[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select(summaryColumns)
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(and(inArray(products.id, [...ids]), eq(products.recordStatus, "published")));
  const byId = new Map(rows.map((row) => [row.id, toSummary(row)]));
  return ids.map((id) => byId.get(id)).filter((item): item is ProductSummary => item !== undefined);
}

export async function getProductSummariesBySlugs(
  db: Executor,
  slugs: readonly string[],
): Promise<ProductSummary[]> {
  if (slugs.length === 0) return [];
  const rows = await db
    .select(summaryColumns)
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(and(inArray(products.slug, [...slugs]), eq(products.recordStatus, "published")));
  const bySlug = new Map(rows.map((row) => [row.slug, toSummary(row)]));
  return slugs
    .map((slug) => bySlug.get(slug))
    .filter((item): item is ProductSummary => item !== undefined);
}

/**
 * Products to suggest for comparison with `product`: same category, preferring the same
 * product line, then the same manufacturer, then the most complete data.
 */
export async function listSimilarProducts(
  db: Executor,
  product: {
    id: string;
    category: CategoryCode;
    productLine: string | null;
    manufacturerSlug: string;
  },
  limit = 6,
): Promise<ProductSummary[]> {
  const rows = await db
    .select(summaryColumns)
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(
      and(
        eq(products.categoryCode, product.category),
        eq(products.recordStatus, "published"),
        sql`${products.id} <> ${product.id}`,
      ),
    )
    .orderBy(
      sql`(${products.productLine} is not distinct from ${product.productLine}) desc`,
      sql`(${manufacturers.slug} = ${product.manufacturerSlug}) desc`,
      desc(products.completeness),
      asc(products.name),
    )
    .limit(limit);
  return rows.map(toSummary);
}

export async function listManufacturerFacets(
  db: Executor,
  category?: CategoryCode,
): Promise<ManufacturerFacet[]> {
  const conditions: SQL[] = [eq(products.recordStatus, "published")];
  if (category) conditions.push(eq(products.categoryCode, category));
  const rows = await db
    .select({
      slug: manufacturers.slug,
      name: manufacturers.name,
      productCount: count(products.id),
    })
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(and(...conditions))
    .groupBy(manufacturers.slug, manufacturers.name)
    .orderBy(asc(manufacturers.name));
  return rows;
}

export async function countProductsByCategory(db: Executor): Promise<Record<CategoryCode, number>> {
  const rows = await db
    .select({ category: products.categoryCode, total: count() })
    .from(products)
    .where(eq(products.recordStatus, "published"))
    .groupBy(products.categoryCode);
  const result = Object.fromEntries(CATEGORY_CODES.map((code) => [code, 0])) as Record<
    CategoryCode,
    number
  >;
  for (const row of rows)
    if (row.category in result) result[row.category as CategoryCode] = row.total;
  return result;
}

export async function getProductBySlug(db: Executor, slug: string): Promise<ProductDetail> {
  const [row] = await db
    .select({
      ...summaryColumns,
      modelNumber: products.modelNumber,
      generation: products.generation,
      description: products.description,
      manufacturerUrl: products.manufacturerUrl,
      documentationUrl: products.documentationUrl,
      updatedAt: products.updatedAt,
      recordStatus: products.recordStatus,
    })
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(eq(products.slug, slug))
    .limit(1);
  if (!row || row.recordStatus !== "published")
    throw new NotFoundError(`Product "${slug}" not found`);

  const values = await db
    .select({
      key: specValues.attributeKey,
      value: specValues.value,
      status: specValues.status,
      confidence: specValues.confidence,
      verification: specValues.verification,
      sourceKind: dataSources.kind,
      sourceName: dataSources.name,
      sourceUrl: sql<string | null>`coalesce(${specValues.sourceUrl}, ${dataSources.url})`,
      recordedAt: specValues.recordedAt,
      reviewedAt: specValues.reviewedAt,
    })
    .from(specValues)
    .leftJoin(dataSources, eq(dataSources.id, specValues.sourceId))
    .where(and(eq(specValues.productId, row.id), sql`${specValues.status} <> 'rejected'`));

  const category = row.category as CategoryCode;
  const definitions = attributesForCategory(category);
  const provenance: SpecProvenance[] = [];
  for (const definition of definitions) {
    const key = definition.key as AttributeKey;
    const forKey = values.filter((value) => value.key === key);
    const selected = forKey.find((value) => value.status === "selected");
    if (!selected) continue;
    provenance.push({
      key,
      label: definition.label,
      value: selected.value,
      confidence: selected.confidence,
      verification: selected.verification,
      sourceKind: selected.sourceKind,
      sourceName: selected.sourceName,
      sourceUrl: selected.sourceUrl,
      recordedAt: selected.recordedAt.toISOString(),
      reviewedAt: selected.reviewedAt?.toISOString() ?? null,
      alternatives: forKey.length - 1,
    });
  }

  return {
    ...toSummary(row),
    modelNumber: row.modelNumber,
    generation: row.generation,
    description: row.description,
    manufacturerUrl: row.manufacturerUrl,
    documentationUrl: row.documentationUrl,
    updatedAt: row.updatedAt.toISOString(),
    provenance,
    unknownAttributes: definitions
      .map((definition) => definition.key)
      .filter((key): key is AttributeKey => isAttributeKey(key) && !(key in row.specs)),
  };
}

export interface ResolvedComponent {
  readonly snapshot: ComponentSnapshot;
  readonly slug: string;
}

/** Loads engine-ready snapshots for the given product ids in a single query. */
export async function loadComponentSnapshots(
  db: Executor,
  ids: readonly string[],
): Promise<Map<string, ResolvedComponent>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      category: products.categoryCode,
      specs: products.specs,
      manufacturer: manufacturers.name,
    })
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(and(inArray(products.id, unique), eq(products.recordStatus, "published")));
  return new Map(
    rows.map((row) => [
      row.id,
      {
        slug: row.slug,
        snapshot: {
          id: row.id,
          category: row.category as CategoryCode,
          name: row.name,
          manufacturer: row.manufacturer,
          specs: row.specs,
        },
      },
    ]),
  );
}

export function categoryLabel(code: CategoryCode): string {
  return CATEGORIES[code].label;
}
