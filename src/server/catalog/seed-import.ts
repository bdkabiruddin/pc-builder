import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { CATEGORY_CODES } from "@/domain/hardware/categories";
import { SOURCE_KINDS } from "@/domain/hardware/spec-sheet";
import { CURRENCIES, CurrencyCodeSchema, fromMajor } from "@/domain/pricing/money";
import { AVAILABILITY } from "@/domain/pricing/prices";
import { RetailerCollectionConfig } from "@/domain/pricing/collection";
import { REGIONS } from "@/domain/pricing/regions";
import type { Executor } from "../db/client";
import {
  currencies,
  dataSources,
  priceObservations,
  products,
  regions,
  retailers,
} from "../db/schema";
import { ValidationError, issuesFromZod, type ErrorIssue } from "../errors/app-error";
import { ManufacturerInput, upsertManufacturer, upsertProduct } from "./product-service";
import { recordSpecValues, validateSpecWrites } from "./spec-service";

/**
 * Catalog import format (used by the seed dataset and, later, admin JSON imports).
 * Every file declares one data source; all values in it are recorded with that provenance.
 */
export const CatalogImportFile = z.object({
  source: z.object({
    kind: z.enum(SOURCE_KINDS),
    name: z.string().min(1).max(200),
    publisher: z.string().max(200).nullish(),
    url: z.url().nullish(),
    notes: z.string().max(2000).nullish(),
    /** Verification state applied to every value in the file. */
    verification: z.enum(["verified", "unverified"]),
    confidence: z.enum(["low", "medium", "high"]),
  }),
  manufacturers: z.array(ManufacturerInput).default([]),
  /** Shops: one country each. */
  retailers: z
    .array(
      z.object({
        slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
        name: z.string().trim().min(1).max(120),
        region: z.enum(REGIONS.map((region) => region.code) as [string, ...string[]]),
        websiteUrl: z.url().nullish(),
        kind: z.enum(["retailer", "distributor", "marketplace"]).default("retailer"),
        description: z.string().max(500).nullish(),
        locations: z.string().max(300).nullish(),
        /** Where the shop and its website were confirmed. */
        sourceUrl: z.url().nullish(),
        verifiedOn: z.iso.date().nullish(),
        /** Automatic price collection from the shop's product pages (D-022). */
        collection: z
          .object({
            enabled: z.boolean(),
            /** Why it is on or off, e.g. "robots.txt allows product pages (checked 2026-12-13)". */
            note: z.string().max(300).nullish(),
            config: RetailerCollectionConfig.nullish(),
          })
          .refine((value) => !value.enabled || value.config, {
            message: "an enabled shop needs a collection config",
          })
          .nullish(),
      }),
    )
    .default([]),
  /**
   * Shop offers (kind manual: copied by a person from the shop's page; feed: from a permitted
   * partner feed). Products are referenced by slug; never invent prices.
   */
  prices: z
    .array(
      z.object({
        product: z.string().regex(/^[a-z0-9-]{1,128}$/),
        retailer: z.string(),
        amount: z.number().positive(),
        currency: CurrencyCodeSchema,
        kind: z.enum(["manual", "feed"]).default("manual"),
        availability: z.enum(AVAILABILITY).default("unknown"),
        url: z.url().nullish(),
        observedAt: z.iso.datetime({ offset: true }).or(z.iso.date()),
      }),
    )
    .default([]),
  products: z
    .array(
      z.object({
        category: z.enum(CATEGORY_CODES),
        manufacturer: z.string(),
        /** The manufacturer's official name (product page or box label), without the manufacturer. */
        name: z.string(),
        /** Earlier catalog names, when correcting a name to the official one. */
        formerNames: z.array(z.string()).optional(),
        /** Part number as printed on the box label / manufacturer page. */
        modelNumber: z.string().nullish(),
        productLine: z.string().nullish(),
        generation: z.string().nullish(),
        releaseDate: z.iso.date().nullish(),
        lifecycle: z.enum(["announced", "active", "end_of_life", "discontinued"]).optional(),
        description: z.string().nullish(),
        manufacturerUrl: z.url().nullish(),
        documentationUrl: z.url().nullish(),
        specs: z.record(z.string(), z.unknown()),
        /** Where individual values can be checked: attribute key → link (manual, spec sheet…). */
        specSources: z.record(z.string(), z.url({ protocol: /^https?$/ })).optional(),
        msrp: z
          .object({
            amount: z.number().positive(),
            currency: CurrencyCodeSchema,
            date: z.iso.date(),
          })
          .optional(),
      }),
    )
    .default([]),
});
export type CatalogImportFile = z.input<typeof CatalogImportFile>;

export interface ImportReport {
  readonly retailersUpserted: number;
  readonly offersInserted: number;
  readonly productsCreated: number;
  readonly productsUpdated: number;
  readonly specsInserted: number;
  readonly specsUnchanged: number;
  readonly specsSuperseded: number;
  readonly pricesInserted: number;
}

/** Reference data required by pricing: currencies and the initial regions. Idempotent. */
export async function seedReferenceData(db: Executor): Promise<void> {
  for (const [code, meta] of Object.entries(CURRENCIES)) {
    await db
      .insert(currencies)
      .values({ code, name: meta.name, minorUnits: meta.minorUnits })
      .onConflictDoUpdate({
        target: currencies.code,
        set: { name: meta.name, minorUnits: meta.minorUnits },
      });
  }
  const initialRegions = REGIONS.map((region) => ({
    code: region.code,
    name: region.name,
    defaultCurrency: region.currency,
  }));
  for (const region of initialRegions) {
    await db
      .insert(regions)
      .values(region)
      .onConflictDoUpdate({
        target: regions.code,
        set: { name: region.name, defaultCurrency: region.defaultCurrency },
      });
  }
}

async function ensureSource(
  db: Executor,
  source: z.output<typeof CatalogImportFile>["source"],
): Promise<string> {
  const [existing] = await db
    .select({ id: dataSources.id })
    .from(dataSources)
    .where(and(eq(dataSources.kind, source.kind), eq(dataSources.name, source.name)))
    .limit(1);
  if (existing) return existing.id;
  const [row] = await db
    .insert(dataSources)
    .values({
      kind: source.kind,
      name: source.name,
      publisher: source.publisher ?? null,
      url: source.url ?? null,
      notes: source.notes ?? null,
      retrievedAt: new Date(),
    })
    .returning({ id: dataSources.id });
  if (!row) throw new Error("Data source insert returned no row");
  return row.id;
}

/**
 * Validates the whole file before writing anything: either every product is valid and the import
 * runs, or nothing is written and every problem is reported.
 */
export function validateImportFile(raw: unknown): z.output<typeof CatalogImportFile> {
  const parsed = CatalogImportFile.safeParse(raw);
  if (!parsed.success)
    throw new ValidationError(
      "Import file does not match the catalog format",
      issuesFromZod(parsed.error),
    );
  const file = parsed.data;
  const issues: ErrorIssue[] = [];
  const seen = new Set<string>();
  file.products.forEach((product, index) => {
    const identity = `${product.manufacturer}::${(product.modelNumber ?? product.name).toLowerCase()}`;
    if (seen.has(identity))
      issues.push({ path: `products.${index}`, message: `Duplicate product ${product.name}` });
    seen.add(identity);
    const writes = Object.entries(product.specs).map(([key, value]) => ({
      key,
      value,
      confidence: file.source.confidence,
      verification: file.source.verification,
      sourceId: "pending",
    }));
    const { issues: specIssues } = validateSpecWrites(product.category, writes);
    for (const issue of specIssues) {
      issues.push({ path: `products.${index}(${product.name}).specs`, message: issue.message });
    }
    for (const key of Object.keys(product.specSources ?? {})) {
      if (!(key in product.specs))
        issues.push({
          path: `products.${index}(${product.name}).specSources.${key}`,
          message: "A source link for a value that is not in specs",
        });
    }
  });
  if (issues.length > 0)
    throw new ValidationError(
      `Import file has ${issues.length} invalid entr${issues.length === 1 ? "y" : "ies"}`,
      issues,
    );
  return file;
}

type ImportFile = z.output<typeof CatalogImportFile>;

async function upsertRetailer(
  db: Executor,
  retailer: ImportFile["retailers"][number],
): Promise<void> {
  const values = {
    name: retailer.name,
    regionCode: retailer.region,
    websiteUrl: retailer.websiteUrl ?? null,
    kind: retailer.kind,
    description: retailer.description ?? null,
    locations: retailer.locations ?? null,
    sourceUrl: retailer.sourceUrl ?? null,
    verifiedAt: retailer.verifiedOn ? new Date(`${retailer.verifiedOn}T00:00:00Z`) : null,
    collectionEnabled: retailer.collection?.enabled ?? false,
    collectionConfig: retailer.collection?.config ?? null,
    collectionNote: retailer.collection?.note ?? null,
  };
  await db
    .insert(retailers)
    .values({ slug: retailer.slug, ...values })
    .onConflictDoUpdate({ target: retailers.slug, set: { ...values, updatedAt: new Date() } });
}

/** Imports shop offers; an identical observation (same shop, product, amount and time) is skipped. */
async function importOffers(
  db: Executor,
  offers: ImportFile["prices"],
  sourceId: string,
): Promise<number> {
  let inserted = 0;
  for (const [index, offer] of offers.entries()) {
    const [product] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, offer.product))
      .limit(1);
    const [shop] = await db
      .select({ id: retailers.id, region: retailers.regionCode })
      .from(retailers)
      .where(eq(retailers.slug, offer.retailer))
      .limit(1);
    if (!product)
      throw new ValidationError("Unknown product in prices", [
        { path: `prices.${index}.product`, message: offer.product },
      ]);
    if (!shop)
      throw new ValidationError("Unknown shop in prices", [
        { path: `prices.${index}.retailer`, message: offer.retailer },
      ]);
    const amount = fromMajor(offer.amount, offer.currency);
    const observedAt = new Date(
      offer.observedAt.length === 10 ? `${offer.observedAt}T00:00:00Z` : offer.observedAt,
    );
    const [existing] = await db
      .select({ id: priceObservations.id })
      .from(priceObservations)
      .where(
        and(
          eq(priceObservations.productId, product.id),
          eq(priceObservations.retailerId, shop.id),
          eq(priceObservations.amountMinor, amount.amountMinor),
          eq(priceObservations.currencyCode, amount.currency),
          eq(priceObservations.observedAt, observedAt),
        ),
      )
      .limit(1);
    if (existing) continue;
    await db.insert(priceObservations).values({
      productId: product.id,
      retailerId: shop.id,
      regionCode: shop.region,
      currencyCode: amount.currency,
      amountMinor: amount.amountMinor,
      kind: offer.kind,
      availability: offer.availability,
      url: offer.url ?? null,
      observedAt,
      sourceId,
    });
    inserted += 1;
  }
  return inserted;
}

export async function importCatalog(
  db: Executor,
  raw: unknown,
  actor: string,
): Promise<ImportReport> {
  const file = validateImportFile(raw);
  return db.transaction(async (tx) => {
    const sourceId = await ensureSource(tx, file.source);
    for (const manufacturer of file.manufacturers) await upsertManufacturer(tx, manufacturer);
    for (const retailer of file.retailers) await upsertRetailer(tx, retailer);

    let productsCreated = 0;
    let productsUpdated = 0;
    let specsInserted = 0;
    let specsUnchanged = 0;
    let specsSuperseded = 0;
    let pricesInserted = 0;

    for (const product of file.products) {
      const result = await upsertProduct(
        tx,
        {
          category: product.category,
          manufacturerSlug: product.manufacturer,
          name: product.name,
          formerNames: product.formerNames,
          modelNumber: product.modelNumber,
          productLine: product.productLine,
          generation: product.generation,
          releaseDate: product.releaseDate,
          lifecycle: product.lifecycle,
          description: product.description,
          manufacturerUrl: product.manufacturerUrl,
          documentationUrl: product.documentationUrl,
        },
        actor,
      );
      if (result.created) productsCreated += 1;
      else if (result.changed) productsUpdated += 1;

      const specs = await recordSpecValues(tx, {
        productId: result.id,
        actor,
        mode: "select",
        writes: Object.entries(product.specs).map(([key, value]) => ({
          key,
          value,
          confidence: file.source.confidence,
          verification: file.source.verification,
          sourceId,
          sourceUrl: product.specSources?.[key] ?? null,
        })),
      });
      specsInserted += specs.inserted;
      specsUnchanged += specs.unchanged;
      specsSuperseded += specs.superseded;

      if (product.msrp) {
        const amount = fromMajor(product.msrp.amount, product.msrp.currency);
        const observedAt = new Date(`${product.msrp.date}T00:00:00Z`);
        const [existing] = await tx
          .select({ id: priceObservations.id })
          .from(priceObservations)
          .where(
            and(
              eq(priceObservations.productId, result.id),
              eq(priceObservations.kind, "msrp"),
              eq(priceObservations.currencyCode, amount.currency),
              eq(priceObservations.amountMinor, amount.amountMinor),
            ),
          )
          .limit(1);
        if (!existing) {
          await tx.insert(priceObservations).values({
            productId: result.id,
            retailerId: null,
            regionCode: null,
            currencyCode: amount.currency,
            amountMinor: amount.amountMinor,
            kind: "msrp",
            availability: "unknown",
            observedAt,
            sourceId,
          });
          pricesInserted += 1;
        }
      }
    }
    const offersInserted = await importOffers(tx, file.prices, sourceId);
    return {
      retailersUpserted: file.retailers.length,
      offersInserted,
      productsCreated,
      productsUpdated,
      specsInserted,
      specsUnchanged,
      specsSuperseded,
      pricesInserted,
    };
  });
}
