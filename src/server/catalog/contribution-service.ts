import "server-only";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import {
  checkContribution,
  ContributionInput,
  contributionReference,
  isOfficialSource,
  PRODUCT_FIELDS,
  type ContributionKind,
  type ContributionStatus,
  type ProductCorrections,
  type ProductField,
} from "@/domain/catalog/contributions";
import { getAttribute, isAttributeKey } from "@/domain/hardware/attributes";
import { CATEGORIES, type CategoryCode } from "@/domain/hardware/categories";
import { jsonEquals } from "@/domain/shared/canonical-json";
import type { Confidence } from "@/domain/shared/confidence";
import type { Executor } from "../db/client";
import { contributions, dataSources, manufacturers, products } from "../db/schema";
import {
  ConflictError,
  NotFoundError,
  UnavailableError,
  ValidationError,
  issuesFromZod,
} from "../errors/app-error";
import { writeAudit } from "./audit";
import { searchText } from "./product-service";
import { recordSpecValues } from "./spec-service";

/**
 * Community contributions (D-024). Anyone can suggest a value with a source link; it waits in a
 * queue until a person checks the source and accepts or rejects it. Accepted values are recorded
 * with provenance (source "community", the contributor's link) and never erase history.
 */

export const COMMUNITY_SOURCE_NAME = "Community contributions (reviewed)";

export interface SubmitOptions {
  /** Above this many pending suggestions in total, new ones are refused until the queue drains. */
  readonly maxPending: number;
}

export interface SubmitResult {
  readonly number: number;
  readonly reference: string;
  /** True when the same suggestion was already waiting; no new entry was made. */
  readonly duplicate: boolean;
}

async function loadProduct(db: Executor, where: ReturnType<typeof eq>) {
  const [row] = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      category: products.categoryCode,
      modelNumber: products.modelNumber,
      manufacturerUrl: products.manufacturerUrl,
      releaseDate: products.releaseDate,
      productLine: products.productLine,
      generation: products.generation,
      recordStatus: products.recordStatus,
      specs: products.specs,
      corrections: products.corrections,
      manufacturerName: manufacturers.name,
      manufacturerWebsite: manufacturers.websiteUrl,
    })
    .from(products)
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
    .where(where)
    .limit(1);
  return row;
}
type LoadedProduct = NonNullable<Awaited<ReturnType<typeof loadProduct>>>;

function currentValueOf(product: LoadedProduct, kind: ContributionKind, field: string): unknown {
  if (kind === "spec") {
    const specs = product.specs as Record<string, { value?: unknown } | undefined>;
    return specs[field]?.value ?? null;
  }
  if (kind === "product" && (PRODUCT_FIELDS as readonly string[]).includes(field))
    return product[field as ProductField] ?? null;
  return null;
}

/** Records a suggestion for a published product. Validates everything; applies nothing. */
export async function submitContribution(
  db: Executor,
  productSlug: string,
  raw: unknown,
  options: SubmitOptions,
): Promise<SubmitResult> {
  const parsed = ContributionInput.safeParse(raw);
  if (!parsed.success)
    throw new ValidationError("Check the suggestion", issuesFromZod(parsed.error));
  // People never see the hidden field; automated form fillers do.
  if (parsed.data.website) throw new ValidationError("This suggestion could not be accepted");

  const product = await loadProduct(db, eq(products.slug, productSlug));
  if (!product || product.recordStatus !== "published")
    throw new NotFoundError(`Product "${productSlug}" not found`);

  const checked = checkContribution(parsed.data, {
    category: product.category as CategoryCode,
    manufacturerName: product.manufacturerName,
  });
  if (!checked.ok) throw new ValidationError("Check the suggestion", checked.issues);
  const suggestion = checked.contribution;

  const current = currentValueOf(product, suggestion.kind, suggestion.field);
  if (suggestion.value !== null && current !== null && jsonEquals(current, suggestion.value))
    throw new ValidationError("The site already shows this value", [
      { path: "value", message: "This is already the value shown for this product" },
    ]);

  return db.transaction(async (tx) => {
    const [same] = await tx
      .select({ number: contributions.number })
      .from(contributions)
      .where(
        and(
          eq(contributions.productId, product.id),
          eq(contributions.status, "pending"),
          eq(contributions.kind, suggestion.kind),
          eq(contributions.field, suggestion.field),
          suggestion.value !== null
            ? sql`${contributions.proposedValue} = ${JSON.stringify(suggestion.value)}::jsonb`
            : sql`${contributions.proposedText} = ${suggestion.text}`,
        ),
      )
      .limit(1);
    if (same)
      return {
        number: same.number,
        reference: contributionReference(same.number),
        duplicate: true,
      };

    const [pending] = await tx
      .select({ total: count() })
      .from(contributions)
      .where(eq(contributions.status, "pending"));
    if ((pending?.total ?? 0) >= options.maxPending)
      throw new UnavailableError(
        "Many suggestions are waiting for review right now. Please try again in a day or two.",
      );

    const [row] = await tx
      .insert(contributions)
      .values({
        productId: product.id,
        kind: suggestion.kind,
        field: suggestion.field,
        proposedValue: suggestion.value,
        proposedText: suggestion.text,
        currentValue: current,
        sourceUrl: suggestion.sourceUrl,
        note: suggestion.note,
      })
      .returning({ number: contributions.number });
    if (!row) throw new Error("Contribution insert returned no row");
    return { number: row.number, reference: contributionReference(row.number), duplicate: false };
  });
}

export interface ContributionView {
  readonly number: number;
  readonly reference: string;
  readonly status: ContributionStatus;
  readonly kind: ContributionKind;
  readonly field: string;
  readonly fieldLabel: string;
  readonly proposedValue: unknown;
  readonly proposedText: string | null;
  readonly currentValue: unknown;
  readonly appliedValue: unknown;
  readonly sourceUrl: string | null;
  readonly sourceIsOfficial: boolean;
  readonly note: string | null;
  readonly reviewNote: string | null;
  readonly reviewedBy: string | null;
  readonly reviewedAt: Date | null;
  readonly createdAt: Date;
  readonly product: {
    readonly slug: string;
    readonly name: string;
    readonly manufacturer: string;
    readonly category: string;
    readonly officialUrl: string | null;
  };
}

function fieldLabel(kind: string, field: string): string {
  if (kind === "spec" && isAttributeKey(field)) return getAttribute(field).label;
  return field;
}

const viewColumns = {
  number: contributions.number,
  status: contributions.status,
  kind: contributions.kind,
  field: contributions.field,
  proposedValue: contributions.proposedValue,
  proposedText: contributions.proposedText,
  currentValue: contributions.currentValue,
  appliedValue: contributions.appliedValue,
  sourceUrl: contributions.sourceUrl,
  note: contributions.note,
  reviewNote: contributions.reviewNote,
  reviewedBy: contributions.reviewedBy,
  reviewedAt: contributions.reviewedAt,
  createdAt: contributions.createdAt,
  productSlug: products.slug,
  productName: products.name,
  productCategory: products.categoryCode,
  productUrl: products.manufacturerUrl,
  manufacturer: manufacturers.name,
  manufacturerWebsite: manufacturers.websiteUrl,
};

function selectViews(db: Executor) {
  return db
    .select(viewColumns)
    .from(contributions)
    .innerJoin(products, eq(products.id, contributions.productId))
    .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId));
}
type ViewRow = Awaited<ReturnType<typeof selectViews>>[number];

function toView(row: ViewRow): ContributionView {
  return {
    number: row.number,
    reference: contributionReference(row.number),
    status: row.status as ContributionStatus,
    kind: row.kind as ContributionKind,
    field: row.field,
    fieldLabel: fieldLabel(row.kind, row.field),
    proposedValue: row.proposedValue,
    proposedText: row.proposedText,
    currentValue: row.currentValue,
    appliedValue: row.appliedValue,
    sourceUrl: row.sourceUrl,
    sourceIsOfficial: isOfficialSource(row.sourceUrl, [row.manufacturerWebsite, row.productUrl]),
    note: row.note,
    reviewNote: row.reviewNote,
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    product: {
      slug: row.productSlug,
      name: row.productName,
      manufacturer: row.manufacturer,
      category: row.productCategory,
      officialUrl: row.productUrl,
    },
  };
}

export async function listContributions(
  db: Executor,
  filter: { status?: ContributionStatus; limit?: number } = {},
): Promise<ContributionView[]> {
  const rows = await selectViews(db)
    .where(filter.status ? eq(contributions.status, filter.status) : undefined)
    .orderBy(filter.status === "pending" ? asc(contributions.number) : desc(contributions.number))
    .limit(filter.limit ?? 50);
  return rows.map(toView);
}

export async function getContribution(db: Executor, number: number): Promise<ContributionView> {
  const [row] = await selectViews(db).where(eq(contributions.number, number)).limit(1);
  if (!row) throw new NotFoundError(`Contribution ${contributionReference(number)} not found`);
  return toView(row);
}

/** Suggestions waiting for review, for one product (shown on its page). */
export async function pendingContributionCount(db: Executor, productId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(contributions)
    .where(and(eq(contributions.productId, productId), eq(contributions.status, "pending")));
  return row?.total ?? 0;
}

async function communitySourceId(db: Executor): Promise<string> {
  const [existing] = await db
    .select({ id: dataSources.id })
    .from(dataSources)
    .where(and(eq(dataSources.kind, "community"), eq(dataSources.name, COMMUNITY_SOURCE_NAME)))
    .limit(1);
  if (existing) return existing.id;
  const [row] = await db
    .insert(dataSources)
    .values({
      kind: "community",
      name: COMMUNITY_SOURCE_NAME,
      publisher: "PC Builder contributors",
      notes:
        "Values suggested by visitors with a source link and accepted after a person checked " +
        "the source. Each value keeps the contributor's link and its contribution number.",
      retrievedAt: new Date(),
    })
    .returning({ id: dataSources.id });
  if (!row) throw new Error("Data source insert returned no row");
  return row.id;
}

export interface AcceptOptions {
  readonly actor: string;
  /** The value to record instead of the proposed one (required for values sent as text). */
  readonly value?: unknown;
  /** Defaults: verified and high when the source is the manufacturer's own site, else unverified. */
  readonly verification?: "verified" | "unverified";
  readonly confidence?: Confidence;
  readonly note?: string;
  readonly now?: Date;
}

async function pendingRow(tx: Executor, number: number) {
  const [row] = await tx
    .select()
    .from(contributions)
    .where(eq(contributions.number, number))
    .for("update")
    .limit(1);
  if (!row) throw new NotFoundError(`Contribution ${contributionReference(number)} not found`);
  if (row.status !== "pending")
    throw new ConflictError(`${contributionReference(number)} was already ${row.status}`);
  return row;
}

async function applyProductCorrection(
  tx: Executor,
  product: LoadedProduct,
  field: ProductField,
  value: string,
  number: number,
  actor: string,
  now: Date,
): Promise<void> {
  const before = product[field] ?? null;
  if (field === "modelNumber") {
    const [taken] = await tx
      .select({ slug: products.slug })
      .from(products)
      .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
      .where(
        and(
          eq(manufacturers.name, product.manufacturerName),
          eq(products.modelNumber, value),
          sql`${products.id} <> ${product.id}`,
        ),
      )
      .limit(1);
    if (taken)
      throw new ConflictError(
        `${taken.slug} already has part number ${value}: possibly the same product listed twice`,
      );
  }
  const corrections: ProductCorrections = {
    ...product.corrections,
    // Keep the value imports state (the first "from"), so re-imports keep this correction.
    [field]: {
      from: product.corrections[field]?.from ?? before,
      to: value,
      contribution: number,
      at: now.toISOString(),
    },
  };
  const next = { ...product, [field]: value };
  // The URL slug stays: links people shared keep working after a name correction.
  await tx
    .update(products)
    .set({
      [field]: value,
      corrections,
      searchText: searchText([
        product.manufacturerName,
        next.name,
        product.productLine,
        next.modelNumber,
        product.generation,
        CATEGORIES[product.category as CategoryCode].label,
      ]),
      updatedAt: now,
    })
    .where(eq(products.id, product.id));
  await writeAudit(tx, {
    actor,
    action: "product.correct",
    entityType: "product",
    entityId: product.id,
    before: { [field]: before },
    after: { [field]: value, contribution: contributionReference(number) },
  });
}

/**
 * Accepts a suggestion after a person checked its source. Specifications are recorded as selected
 * values from the community source (the previous value stays in history); product details are
 * corrected and marked so imports keep them; reports are closed as fixed.
 */
export async function acceptContribution(
  db: Executor,
  number: number,
  options: AcceptOptions,
): Promise<ContributionView> {
  const now = options.now ?? new Date();
  await db.transaction(async (tx) => {
    const row = await pendingRow(tx, number);
    const product = await loadProduct(tx, eq(products.id, row.productId));
    if (!product) throw new NotFoundError("The product no longer exists");
    let applied: unknown = null;

    if (row.kind === "spec") {
      const value = options.value ?? row.proposedValue;
      if (value === null || value === undefined)
        throw new ValidationError(
          `${contributionReference(number)} was sent as text ("${row.proposedText ?? ""}"): ` +
            "give the value in the catalog format to accept it",
        );
      const official = isOfficialSource(row.sourceUrl, [
        product.manufacturerWebsite,
        product.manufacturerUrl,
      ]);
      await recordSpecValues(tx, {
        productId: product.id,
        actor: options.actor,
        mode: "select",
        writes: [
          {
            key: row.field,
            value,
            verification: options.verification ?? (official ? "verified" : "unverified"),
            confidence: options.confidence ?? (official ? "high" : "medium"),
            sourceId: await communitySourceId(tx),
            sourceUrl: row.sourceUrl,
            note: `Contribution ${contributionReference(number)}`,
          },
        ],
      });
      applied = value;
    } else if (row.kind === "product") {
      const field = row.field as ProductField;
      const value = options.value ?? row.proposedValue;
      const checked = checkContribution(
        ContributionInput.parse({
          kind: "product",
          field,
          value,
          sourceUrl: row.sourceUrl,
        }),
        { category: product.category as CategoryCode, manufacturerName: product.manufacturerName },
      );
      if (!checked.ok)
        throw new ValidationError("The corrected value is not valid", checked.issues);
      await applyProductCorrection(
        tx,
        product,
        field,
        checked.contribution.value as string,
        number,
        options.actor,
        now,
      );
      applied = checked.contribution.value;
    }

    await tx
      .update(contributions)
      .set({
        status: "accepted",
        appliedValue: applied,
        reviewNote: options.note ?? null,
        reviewedBy: options.actor,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(contributions.id, row.id));
    await writeAudit(tx, {
      actor: options.actor,
      action: "contribution.accept",
      entityType: "contribution",
      entityId: contributionReference(number),
      after: { applied, note: options.note ?? null },
    });
  });
  return getContribution(db, number);
}

export async function rejectContribution(
  db: Executor,
  number: number,
  options: { actor: string; reason: string; now?: Date },
): Promise<ContributionView> {
  const reason = options.reason.trim();
  if (reason.length < 3)
    throw new ValidationError('Give a short reason, e.g. "the source shows 65 W, not 105 W"');
  const now = options.now ?? new Date();
  await db.transaction(async (tx) => {
    const row = await pendingRow(tx, number);
    await tx
      .update(contributions)
      .set({
        status: "rejected",
        reviewNote: reason,
        reviewedBy: options.actor,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(contributions.id, row.id));
    await writeAudit(tx, {
      actor: options.actor,
      action: "contribution.reject",
      entityType: "contribution",
      entityId: contributionReference(number),
      after: { reason },
    });
  });
  return getContribution(db, number);
}
