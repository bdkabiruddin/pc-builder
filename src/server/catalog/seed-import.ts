import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { CATEGORY_CODES } from "@/domain/hardware/categories";
import { SOURCE_KINDS } from "@/domain/hardware/spec-sheet";
import { CURRENCIES, CurrencyCodeSchema, fromMajor } from "@/domain/pricing/money";
import type { Executor } from "../db/client";
import { currencies, dataSources, priceObservations, regions } from "../db/schema";
import { ValidationError, issuesFromZod, type ErrorIssue } from "../errors/app-error";
import { upsertManufacturer, upsertProduct } from "./product-service";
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
  manufacturers: z
    .array(z.object({ slug: z.string(), name: z.string(), websiteUrl: z.url().nullish() }))
    .default([]),
  products: z.array(
    z.object({
      category: z.enum(CATEGORY_CODES),
      manufacturer: z.string(),
      name: z.string(),
      modelNumber: z.string().nullish(),
      productLine: z.string().nullish(),
      generation: z.string().nullish(),
      releaseDate: z.iso.date().nullish(),
      lifecycle: z.enum(["announced", "active", "end_of_life", "discontinued"]).optional(),
      description: z.string().nullish(),
      manufacturerUrl: z.url().nullish(),
      documentationUrl: z.url().nullish(),
      specs: z.record(z.string(), z.unknown()),
      msrp: z
        .object({ amount: z.number().positive(), currency: CurrencyCodeSchema, date: z.iso.date() })
        .optional(),
    }),
  ),
});
export type CatalogImportFile = z.input<typeof CatalogImportFile>;

export interface ImportReport {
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
  const initialRegions = [
    { code: "BD", name: "Bangladesh", defaultCurrency: "BDT" },
    { code: "US", name: "United States", defaultCurrency: "USD" },
    { code: "IN", name: "India", defaultCurrency: "INR" },
    { code: "GB", name: "United Kingdom", defaultCurrency: "GBP" },
    { code: "DE", name: "Germany", defaultCurrency: "EUR" },
  ];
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
  });
  if (issues.length > 0)
    throw new ValidationError(
      `Import file has ${issues.length} invalid entr${issues.length === 1 ? "y" : "ies"}`,
      issues,
    );
  return file;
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
    return {
      productsCreated,
      productsUpdated,
      specsInserted,
      specsUnchanged,
      specsSuperseded,
      pricesInserted,
    };
  });
}
