import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { SpecSheet } from "@/domain/hardware/spec-sheet";
import type { ProductCorrections } from "@/domain/catalog/contributions";
import type { ManufacturerSyncConfig } from "@/domain/catalog/official";
import type { RetailerCollectionConfig } from "@/domain/pricing/collection";

/**
 * Database schema. See docs/DATABASE_SCHEMA.md for the rationale behind each table.
 * Enum value lists are duplicated literally here (rather than imported from the domain) so that a
 * domain change can never silently alter the database: changing an enum requires a migration.
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
};

/**
 * JSONB with an exact round trip. Both node-postgres and PGlite already decode JSONB, and drizzle's
 * built-in jsonb type then JSON.parse()s string values a second time, which turns the string "2280"
 * into the number 2280. This type passes decoded values through untouched.
 */
function jsonbExact<T>(name: string) {
  return customType<{ data: T; driverData: unknown }>({
    dataType() {
      return "jsonb";
    },
    toDriver(value: T): string {
      return JSON.stringify(value);
    },
    fromDriver(value: unknown): T {
      return value as T;
    },
  })(name);
}

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

export const sourceKindEnum = pgEnum("source_kind", [
  "manufacturer",
  "retailer",
  "review",
  "community",
  "import",
  "curated_seed",
  "estimate",
]);
export const verificationEnum = pgEnum("verification_state", [
  "verified",
  "unverified",
  "disputed",
]);
export const confidenceEnum = pgEnum("confidence_level", ["low", "medium", "high"]);
export const specValueStatusEnum = pgEnum("spec_value_status", [
  "selected",
  "candidate",
  "superseded",
  "rejected",
]);
export const lifecycleEnum = pgEnum("product_lifecycle", [
  "announced",
  "active",
  "end_of_life",
  "discontinued",
]);
export const recordStatusEnum = pgEnum("record_status", ["draft", "published", "archived"]);
export const priceKindEnum = pgEnum("price_kind", [
  "live",
  "feed",
  "scraped",
  "manual",
  "msrp",
  "estimated",
]);
/** Link between a catalog product and its page at one shop (D-022). */
export const listingStatusEnum = pgEnum("listing_status", [
  "candidate", // found automatically, waiting for review
  "confirmed", // checked on schedule
  "rejected", // reviewed: not this product
  "gone", // the page disappeared (404/410); rediscovery may find a new one
  "broken", // failed repeatedly; needs a look
]);
export const availabilityEnum = pgEnum("availability", [
  "in_stock",
  "limited",
  "preorder",
  "out_of_stock",
  "unknown",
]);
export const severityEnum = pgEnum("rule_severity", ["critical", "major", "minor", "info"]);

// ─── Catalog ────────────────────────────────────────────────────────────────

/** Mirror of the code-defined category registry (src/domain/hardware/categories.ts). */
export const categories = pgTable("categories", {
  code: text("code").primaryKey(),
  label: text("label").notNull(),
  pluralLabel: text("plural_label").notNull(),
  slug: text("slug").notNull().unique(),
  groupName: text("group_name").notNull(),
  description: text("description").notNull(),
  sortOrder: integer("sort_order").notNull(),
  updatedAt: timestamps.updatedAt,
});

/** Mirror of the code-defined attribute registry, for referential integrity of spec values. */
export const attributeDefinitions = pgTable(
  "attribute_definitions",
  {
    key: text("key").primaryKey(),
    categoryCode: text("category_code")
      .notNull()
      .references(() => categories.code, { onDelete: "restrict" }),
    label: text("label").notNull(),
    unit: text("unit"),
    filterKind: text("filter_kind").notNull(),
    isCritical: boolean("is_critical").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull(),
    deprecatedAt: timestamp("deprecated_at", { withTimezone: true, mode: "date" }),
    updatedAt: timestamps.updatedAt,
  },
  (table) => [index("attribute_definitions_category_idx").on(table.categoryCode)],
);

export const manufacturers = pgTable("manufacturers", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull().unique(),
  websiteUrl: text("website_url"),
  /** Reading the manufacturer's official product pages (D-023). Data-managed. */
  catalogSyncEnabled: boolean("catalog_sync_enabled").notNull().default(false),
  catalogSyncConfig: jsonbExact<ManufacturerSyncConfig>("catalog_sync_config"),
  catalogSyncNote: text("catalog_sync_note"),
  /** Runtime state, written by the job. */
  catalogSyncLastRunAt: timestamp("catalog_sync_last_run_at", { withTimezone: true, mode: "date" }),
  catalogSyncBlockedUntil: timestamp("catalog_sync_blocked_until", {
    withTimezone: true,
    mode: "date",
  }),
  catalogSyncLastError: text("catalog_sync_last_error"),
  ...timestamps,
});

/** Where a piece of data came from. Referenced by spec values and price observations. */
export const dataSources = pgTable("data_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: sourceKindEnum("kind").notNull(),
  name: text("name").notNull(),
  publisher: text("publisher"),
  url: text("url"),
  retrievedAt: timestamp("retrieved_at", { withTimezone: true, mode: "date" }),
  notes: text("notes"),
  createdAt: timestamps.createdAt,
});

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryCode: text("category_code")
      .notNull()
      .references(() => categories.code, { onDelete: "restrict" }),
    manufacturerId: uuid("manufacturer_id")
      .notNull()
      .references(() => manufacturers.id, { onDelete: "restrict" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    modelNumber: text("model_number"),
    productLine: text("product_line"),
    generation: text("generation"),
    releaseDate: date("release_date", { mode: "string" }),
    lifecycle: lifecycleEnum("lifecycle").notNull().default("active"),
    recordStatus: recordStatusEnum("record_status").notNull().default("published"),
    /** curated (catalog data) or official (added automatically from the manufacturer's page). */
    origin: text("origin").notNull().default("curated"),
    /** Product image as published on the official page; shown from there, with credit (D-023). */
    imageUrl: text("image_url"),
    /** The official page's own title, kept for review of our name. */
    officialTitle: text("official_title"),
    officialCheckedAt: timestamp("official_checked_at", { withTimezone: true, mode: "date" }),
    /** Accepted community corrections of name, part number, official page or date (D-024). */
    corrections: jsonbExact<ProductCorrections>("corrections")
      .notNull()
      .default(sql`'{}'::jsonb`),
    description: text("description"),
    manufacturerUrl: text("manufacturer_url"),
    documentationUrl: text("documentation_url"),
    /** Projection of selected spec values (maintained by SpecService; never written directly). */
    specs: jsonbExact<SpecSheet>("specs")
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** Share of applicable critical attributes that are known (0–1). */
    completeness: numeric("completeness", { precision: 4, scale: 3, mode: "number" })
      .notNull()
      .default(0),
    /** Share of known critical attributes that are verified (0–1). */
    verifiedShare: numeric("verified_share", { precision: 4, scale: 3, mode: "number" })
      .notNull()
      .default(0),
    searchText: text("search_text").notNull().default(""),
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('simple', search_text)`,
    ),
    ...timestamps,
  },
  (table) => [
    index("products_category_status_idx").on(table.categoryCode, table.recordStatus),
    index("products_manufacturer_idx").on(table.manufacturerId),
    index("products_specs_gin_idx").using("gin", table.specs),
    index("products_search_gin_idx").using("gin", table.searchVector),
    uniqueIndex("products_manufacturer_model_uq")
      .on(table.manufacturerId, table.modelNumber)
      .where(sql`${table.modelNumber} is not null`),
    check("products_completeness_range", sql`${table.completeness} between 0 and 1`),
    check("products_verified_share_range", sql`${table.verifiedShare} between 0 and 1`),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    alt: text("alt").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    license: text("license"),
    sourceUrl: text("source_url"),
    createdAt: timestamps.createdAt,
  },
  (table) => [index("product_images_product_idx").on(table.productId)],
);

export const productIdentifiers = pgTable(
  "product_identifiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    scheme: text("scheme").notNull(),
    value: text("value").notNull(),
  },
  (table) => [
    uniqueIndex("product_identifiers_scheme_value_uq").on(table.scheme, table.value),
    index("product_identifiers_product_idx").on(table.productId),
    check(
      "product_identifiers_scheme_valid",
      sql`${table.scheme} in ('ean', 'upc', 'mpn', 'sku', 'asin')`,
    ),
  ],
);

/**
 * One row per recorded value of one attribute of one product. Values are never updated in place:
 * a new value supersedes the old one, preserving history and provenance.
 */
export const specValues = pgTable(
  "spec_values",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    attributeKey: text("attribute_key")
      .notNull()
      .references(() => attributeDefinitions.key, { onDelete: "restrict" }),
    value: jsonbExact<unknown>("value").notNull(),
    status: specValueStatusEnum("status").notNull(),
    confidence: confidenceEnum("confidence").notNull(),
    verification: verificationEnum("verification").notNull(),
    sourceId: uuid("source_id").references(() => dataSources.id, { onDelete: "restrict" }),
    sourceUrl: text("source_url"),
    note: text("note"),
    recordedAt: timestamp("recorded_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    recordedBy: text("recorded_by").notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    reviewedBy: text("reviewed_by"),
    supersededAt: timestamp("superseded_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("spec_values_one_selected_uq")
      .on(table.productId, table.attributeKey)
      .where(sql`${table.status} = 'selected'`),
    index("spec_values_product_attribute_idx").on(table.productId, table.attributeKey),
    index("spec_values_attribute_idx").on(table.attributeKey),
    check(
      "spec_values_superseded_consistent",
      sql`(${table.status} = 'superseded') = (${table.supersededAt} is not null)`,
    ),
  ],
);

// ─── Pricing ────────────────────────────────────────────────────────────────

export const currencies = pgTable(
  "currencies",
  {
    code: text("code").primaryKey(),
    name: text("name").notNull(),
    minorUnits: smallint("minor_units").notNull(),
  },
  (table) => [
    check("currencies_code_format", sql`${table.code} ~ '^[A-Z]{3}$'`),
    check("currencies_minor_units_range", sql`${table.minorUnits} between 0 and 4`),
  ],
);

export const regions = pgTable("regions", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  defaultCurrency: text("default_currency")
    .notNull()
    .references(() => currencies.code, { onDelete: "restrict" }),
});

export const retailers = pgTable(
  "retailers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    websiteUrl: text("website_url"),
    regionCode: text("region_code")
      .notNull()
      .references(() => regions.code, { onDelete: "restrict" }),
    /** retailer = sells to consumers; distributor = authorized importer (often also retails); marketplace = multi-seller platform. */
    kind: text("kind").notNull().default("retailer"),
    description: text("description"),
    /** Free text, e.g. "Dhaka (BCS Computer City), Chattogram". */
    locations: text("locations"),
    /** Where the shop's existence and website were confirmed. */
    sourceUrl: text("source_url"),
    verifiedAt: timestamp("verified_at", { withTimezone: true, mode: "date" }),
    isActive: boolean("is_active").notNull().default(true),
    /** Automatic price collection from the shop's product pages (D-022). Data-managed. */
    collectionEnabled: boolean("collection_enabled").notNull().default(false),
    collectionConfig: jsonbExact<RetailerCollectionConfig>("collection_config"),
    /** Why collection is on or off (e.g. "site blocks automated access"). */
    collectionNote: text("collection_note"),
    /** Runtime state, written by the collector. */
    collectionBlockedUntil: timestamp("collection_blocked_until", {
      withTimezone: true,
      mode: "date",
    }),
    collectionLastError: text("collection_last_error"),
    collectionLastRunAt: timestamp("collection_last_run_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (table) => [
    index("retailers_region_idx").on(table.regionCode),
    check("retailers_kind_valid", sql`${table.kind} in ('retailer', 'distributor', 'marketplace')`),
  ],
);

/**
 * Price history. Values are append-only: a new row is written whenever price or availability
 * changes. For collected (scraped) prices, `last_seen_at` is the only field updated in place: it
 * records that the same value was seen again.
 */
export const priceObservations = pgTable(
  "price_observations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    retailerId: uuid("retailer_id").references(() => retailers.id, { onDelete: "restrict" }),
    regionCode: text("region_code").references(() => regions.code, { onDelete: "restrict" }),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currencies.code, { onDelete: "restrict" }),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    kind: priceKindEnum("kind").notNull(),
    availability: availabilityEnum("availability").notNull().default("unknown"),
    url: text("url"),
    observedAt: timestamp("observed_at", { withTimezone: true, mode: "date" }).notNull(),
    /** Last time this exact value was seen again (collected prices); freshness is based on it. */
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: "date" }),
    /** The shop page the value was collected from. */
    listingId: uuid("listing_id").references((): AnyPgColumn => retailerListings.id, {
      onDelete: "set null",
    }),
    sourceId: uuid("source_id").references(() => dataSources.id, { onDelete: "restrict" }),
    createdAt: timestamps.createdAt,
  },
  (table) => [
    index("price_observations_lookup_idx").on(
      table.productId,
      table.currencyCode,
      table.observedAt.desc(),
    ),
    check("price_observations_amount_positive", sql`${table.amountMinor} > 0`),
    check(
      "price_observations_offer_has_retailer",
      sql`${table.kind} in ('msrp', 'estimated') or ${table.retailerId} is not null`,
    ),
  ],
);

// ─── Price collection from shop pages (D-022) ───────────────────────────────────

export const retailerListings = pgTable(
  "retailer_listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    retailerId: uuid("retailer_id")
      .notNull()
      .references(() => retailers.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    status: listingStatusEnum("status").notNull().default("candidate"),
    /** auto (strict match), manual (a person confirmed it) or import. */
    matchMethod: text("match_method").notNull(),
    /** 0–100. */
    matchScore: smallint("match_score"),
    matchReasons: jsonbExact<string[]>("match_reasons"),
    /** The shop's own title and code, kept only for review: never shown as our product name. */
    externalTitle: text("external_title"),
    externalSku: text("external_sku"),
    /** The observation that is the shop's current price; null when the page shows no price. */
    currentObservationId: uuid("current_observation_id").references(
      (): AnyPgColumn => priceObservations.id,
      { onDelete: "set null" },
    ),
    /** Latest availability seen, also when the page shows no price. */
    lastAvailability: availabilityEnum("last_availability"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true, mode: "date" }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true, mode: "date" }),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    consecutiveFailures: smallint("consecutive_failures").notNull().default(0),
    lastError: text("last_error"),
    lastHttpStatus: smallint("last_http_status"),
    /** A large, unconfirmed price jump: applied only if the next check shows it again. */
    pendingAmountMinor: bigint("pending_amount_minor", { mode: "number" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    reviewedBy: text("reviewed_by"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("retailer_listings_url_unique").on(table.retailerId, table.url),
    uniqueIndex("retailer_listings_one_confirmed")
      .on(table.productId, table.retailerId)
      .where(sql`${table.status} = 'confirmed'`),
    index("retailer_listings_product_idx").on(table.productId),
    index("retailer_listings_due_idx").on(table.status, table.nextCheckAt),
    check(
      "retailer_listings_score_range",
      sql`${table.matchScore} is null or ${table.matchScore} between 0 and 100`,
    ),
  ],
);

/** One run of a scheduled job (price collection, catalog sync), with counts, for monitoring. */
export const collectionRuns = pgTable("collection_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  job: text("job").notNull().default("price-collection"),
  trigger: text("trigger").notNull(),
  status: text("status").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
  stats: jsonbExact<Record<string, unknown>>("stats"),
  error: text("error"),
});

/**
 * Every official product page the catalog job has read (D-023): what it showed, and what became of
 * it (linked to a product, created as a draft, held for review, or ignored).
 */
export const manufacturerPages = pgTable(
  "manufacturer_pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    manufacturerId: uuid("manufacturer_id")
      .notNull()
      .references(() => manufacturers.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** linked | created | candidate | ignored | error */
    status: text("status").notNull(),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    categoryCode: text("category_code"),
    title: text("title"),
    /** Our cleaned name for the page's product. */
    name: text("name"),
    modelNumber: text("model_number"),
    imageUrl: text("image_url"),
    score: smallint("score"),
    reasons: jsonbExact<string[]>("reasons"),
    checkedAt: timestamp("checked_at", { withTimezone: true, mode: "date" }).notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("manufacturer_pages_url_unique").on(table.manufacturerId, table.url),
    index("manufacturer_pages_status_idx").on(table.status),
    check(
      "manufacturer_pages_status_valid",
      sql`${table.status} in ('linked', 'created', 'candidate', 'ignored', 'error')`,
    ),
  ],
);

/**
 * Community suggestions (D-024). Anyone can send one with a source link; nothing changes until a
 * person has checked the source and accepted it. No personal data is stored.
 */
export const contributions = pgTable(
  "contributions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Public reference, shown as C-<number>. */
    number: integer("number").notNull().generatedAlwaysAsIdentity(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** spec | product | report */
    kind: text("kind").notNull(),
    /** Attribute key, product field or report topic. */
    field: text("field").notNull(),
    /** Validated value, or null when a reviewer must convert proposedText. */
    proposedValue: jsonbExact<unknown>("proposed_value"),
    proposedText: text("proposed_text"),
    /** What the product showed when the suggestion was sent. */
    currentValue: jsonbExact<unknown>("current_value"),
    sourceUrl: text("source_url"),
    note: text("note"),
    /** pending | accepted | rejected */
    status: text("status").notNull().default("pending"),
    appliedValue: jsonbExact<unknown>("applied_value"),
    reviewNote: text("review_note"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("contributions_number_unique").on(table.number),
    index("contributions_status_idx").on(table.status, table.createdAt),
    index("contributions_product_idx").on(table.productId, table.status),
    check("contributions_kind_valid", sql`${table.kind} in ('spec', 'product', 'report')`),
    check(
      "contributions_status_valid",
      sql`${table.status} in ('pending', 'accepted', 'rejected')`,
    ),
    check(
      "contributions_reviewed_consistent",
      sql`(${table.status} = 'pending') = (${table.reviewedAt} is null)`,
    ),
  ],
);

/** Leases so a scheduled job never runs twice at the same time (works across processes). */
export const jobLeases = pgTable("job_leases", {
  name: text("name").primaryKey(),
  holder: text("holder").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
});

// ─── Saved builds (no accounts: shared by link, edited with a secret token) ─────

/**
 * A saved build. Anyone with the slug can view it; only holders of the edit token can change it.
 * Only a SHA-256 hash of the token is stored.
 */
export const savedBuilds = pgTable(
  "saved_builds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    editTokenHash: text("edit_token_hash").notNull(),
    title: text("title").notNull(),
    latestRevision: integer("latest_revision").notNull().default(1),
    ...timestamps,
  },
  (table) => [
    check("saved_builds_slug_format", sql`${table.slug} ~ '^[A-Za-z0-9]{10}$'`),
    check("saved_builds_title_length", sql`char_length(${table.title}) between 1 and 120`),
    check("saved_builds_latest_revision_positive", sql`${table.latestRevision} >= 1`),
  ],
);

/** Immutable snapshots: every save adds a revision; earlier revisions stay viewable. */
export const savedBuildRevisions = pgTable(
  "saved_build_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    buildId: uuid("build_id")
      .notNull()
      .references(() => savedBuilds.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    createdAt: timestamps.createdAt,
  },
  (table) => [
    uniqueIndex("saved_build_revisions_build_number_uq").on(table.buildId, table.number),
    check("saved_build_revisions_number_positive", sql`${table.number} >= 1`),
  ],
);

export const savedBuildItems = pgTable(
  "saved_build_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    revisionId: uuid("revision_id")
      .notNull()
      .references(() => savedBuildRevisions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    categoryCode: text("category_code")
      .notNull()
      .references(() => categories.code, { onDelete: "restrict" }),
    /** Restrict: a product referenced by a saved build is archived, never deleted. */
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
  },
  (table) => [
    uniqueIndex("saved_build_items_revision_position_uq").on(table.revisionId, table.position),
    index("saved_build_items_product_idx").on(table.productId),
    check("saved_build_items_quantity_range", sql`${table.quantity} between 1 and 16`),
  ],
);

// ─── Compatibility administration ──────────────────────────────────────────

export const compatibilityRuleSettings = pgTable("compatibility_rule_settings", {
  ruleId: text("rule_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  severity: severityEnum("severity"),
  params: jsonbExact<Record<string, number>>("params")
    .notNull()
    .default(sql`'{}'::jsonb`),
  note: text("note"),
  updatedAt: timestamps.updatedAt,
  updatedBy: text("updated_by").notNull(),
});

// ─── Audit ─────────────────────────────────────────────────────────────────

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    before: jsonbExact<unknown>("before"),
    after: jsonbExact<unknown>("after"),
    createdAt: timestamps.createdAt,
  },
  (table) => [
    index("audit_log_entity_idx").on(table.entityType, table.entityId),
    index("audit_log_created_idx").on(table.createdAt),
  ],
);
