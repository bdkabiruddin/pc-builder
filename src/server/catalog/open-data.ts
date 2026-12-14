import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  OPEN_DATA_EXCLUSIONS,
  OPEN_DATA_LICENSE,
  type OpenDataset,
  type OpenProduct,
  type OpenSpecValue,
} from "@/domain/catalog/open-data";
import { listAttributes } from "@/domain/hardware/attributes";
import type { Executor } from "../db/client";
import { dataSources, manufacturers, products, retailers, specValues } from "../db/schema";

/**
 * Builds the open dataset (D-024) from the live catalog: published products, their selected
 * specification values with provenance, manufacturers and the shop directory.
 */
export async function buildOpenDataset(db: Executor, now = new Date()): Promise<OpenDataset> {
  const productRows = await db
    .select({
      id: products.id,
      slug: products.slug,
      category: products.categoryCode,
      manufacturer: manufacturers.slug,
      name: products.name,
      modelNumber: products.modelNumber,
      productLine: products.productLine,
      generation: products.generation,
      releaseDate: products.releaseDate,
      lifecycle: products.lifecycle,
      officialUrl: products.manufacturerUrl,
    })
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(eq(products.recordStatus, "published"))
    .orderBy(asc(products.categoryCode), asc(products.slug));

  const ids = productRows.map((row) => row.id);
  const valueRows =
    ids.length === 0
      ? []
      : await db
          .select({
            productId: specValues.productId,
            key: specValues.attributeKey,
            value: specValues.value,
            verification: specValues.verification,
            confidence: specValues.confidence,
            sourceKind: dataSources.kind,
            sourceName: dataSources.name,
            sourceUrl: specValues.sourceUrl,
          })
          .from(specValues)
          .leftJoin(dataSources, eq(dataSources.id, specValues.sourceId))
          .where(and(eq(specValues.status, "selected"), inArray(specValues.productId, ids)))
          .orderBy(asc(specValues.attributeKey));

  const specsByProduct = new Map<string, Record<string, OpenSpecValue>>();
  for (const row of valueRows) {
    const specs = specsByProduct.get(row.productId) ?? {};
    specs[row.key] = {
      value: row.value,
      verification: row.verification,
      confidence: row.confidence,
      source: { kind: row.sourceKind, name: row.sourceName },
      sourceUrl: row.sourceUrl,
    };
    specsByProduct.set(row.productId, specs);
  }

  const openProducts: OpenProduct[] = productRows.map(({ id, ...product }) => ({
    ...product,
    specs: specsByProduct.get(id) ?? {},
  }));
  const usedManufacturers = new Set(openProducts.map((product) => product.manufacturer));
  const manufacturerRows = await db
    .select({
      slug: manufacturers.slug,
      name: manufacturers.name,
      websiteUrl: manufacturers.websiteUrl,
    })
    .from(manufacturers)
    .orderBy(asc(manufacturers.slug));
  const shopRows = await db
    .select({
      slug: retailers.slug,
      name: retailers.name,
      country: retailers.regionCode,
      websiteUrl: retailers.websiteUrl,
      kind: retailers.kind,
    })
    .from(retailers)
    .where(eq(retailers.isActive, true))
    .orderBy(asc(retailers.regionCode), asc(retailers.slug));

  return {
    name: "PC Builder open hardware dataset",
    description:
      "PC components with official names, box-label part numbers, official product pages and " +
      "specifications. Every value states its source and whether it was checked against " +
      "official documentation; a value that is not listed is unknown.",
    license: OPEN_DATA_LICENSE,
    excluded: OPEN_DATA_EXCLUSIONS,
    contribute:
      "Suggest a correction on any product page (with a link to the source), or open an issue " +
      "or pull request on the project's repository. A person checks every suggestion.",
    generatedAt: now.toISOString(),
    counts: {
      manufacturers: usedManufacturers.size,
      products: openProducts.length,
      specs: valueRows.length,
    },
    attributes: listAttributes().map((attribute) => ({
      key: attribute.key,
      category: attribute.category,
      label: attribute.label,
      unit: attribute.unit ?? null,
      critical: attribute.critical,
    })),
    manufacturers: manufacturerRows.filter((row) => usedManufacturers.has(row.slug)),
    shops: shopRows,
    products: openProducts,
  };
}

const CACHE_MS = 10 * 60 * 1000;
let cached: { at: number; dataset: Promise<OpenDataset> } | null = null;

/** The dataset, rebuilt at most every 10 minutes (it is the same for every visitor). */
export function openDataset(db: Executor, now = Date.now()): Promise<OpenDataset> {
  if (!cached || now - cached.at > CACHE_MS) {
    const dataset = buildOpenDataset(db, new Date(now));
    cached = { at: now, dataset };
    // A failed build is not kept: the next request tries again.
    dataset.catch(() => {
      if (cached?.dataset === dataset) cached = null;
    });
  }
  return cached.dataset;
}
