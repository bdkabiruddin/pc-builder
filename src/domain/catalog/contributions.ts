import { z } from "zod";
import {
  attributesForCategory,
  isAttributeKey,
  getAttribute,
  type AttributeDefinition,
} from "../hardware/attributes";
import type { CategoryCode } from "../hardware/categories";
import { validateProductName } from "../hardware/naming";

/**
 * Community corrections (D-024). Anyone can suggest a value with a source; nothing changes until
 * a person has checked the source and accepted it. This module holds the pure rules: which fields
 * can be corrected, how each value is entered and validated, and when a source counts as official.
 */

export const CONTRIBUTION_KINDS = ["spec", "product", "report"] as const;
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];

export const CONTRIBUTION_STATUSES = ["pending", "accepted", "rejected"] as const;
export type ContributionStatus = (typeof CONTRIBUTION_STATUSES)[number];

/** Product details that can be corrected (besides specifications). */
export const PRODUCT_FIELDS = ["name", "modelNumber", "manufacturerUrl", "releaseDate"] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];

export const PRODUCT_FIELD_LABELS: Record<ProductField, string> = {
  name: "Official name",
  modelNumber: "Part number (on the box label)",
  manufacturerUrl: "Official product page",
  releaseDate: "Release date",
};

/** Problems that are not a single value: a person fixes them by hand. */
export const REPORT_TOPICS = ["photo", "shop-price", "shop-link", "duplicate", "other"] as const;
export type ReportTopic = (typeof REPORT_TOPICS)[number];

export const REPORT_TOPIC_LABELS: Record<ReportTopic, string> = {
  photo: "Wrong photo",
  "shop-price": "Wrong shop price or stock",
  "shop-link": "Shop page is a different product",
  duplicate: "Same product listed twice",
  other: "Something else",
};

const HttpUrl = z
  .url({ protocol: /^https?$/, hostname: z.regexes.domain })
  .max(500, "Use a shorter link (at most 500 characters)");

/** Plain text: control characters removed, whitespace collapsed. */
const PlainText = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " "))
    .pipe(z.string().trim().max(max, `Keep it under ${max} characters`));

const OptionalNote = PlainText(500).optional();

/** Hidden field that people leave empty; automated form fillers tend to fill it. */
const Honeypot = z.string().max(200).optional();

/** The body of a suggestion as sent by the form or the API. */
export const ContributionInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("spec"),
    /** Attribute key, e.g. "cpu.socket". */
    field: z.string().max(80),
    /** Typed value; for structured attributes leave it out and use text. */
    value: z.unknown().optional(),
    /** The value as written on the source (structured attributes only). */
    text: PlainText(500).optional(),
    sourceUrl: HttpUrl,
    note: OptionalNote,
    website: Honeypot,
  }),
  z.object({
    kind: z.literal("product"),
    field: z.enum(PRODUCT_FIELDS),
    value: PlainText(500).pipe(z.string().min(1, "Enter the correct value")),
    sourceUrl: HttpUrl,
    note: OptionalNote,
    website: Honeypot,
  }),
  z.object({
    kind: z.literal("report"),
    field: z.enum(REPORT_TOPICS),
    text: PlainText(1000).pipe(z.string().min(10, "Describe the problem in a sentence or two")),
    sourceUrl: HttpUrl.optional(),
    website: Honeypot,
  }),
]);
export type ContributionInput = z.input<typeof ContributionInput>;

/** How the suggestion form asks for a specification value. */
export type ValueInput =
  | { readonly kind: "enum"; readonly options: readonly (string | number)[] }
  | { readonly kind: "enum-list"; readonly options: readonly string[] }
  | { readonly kind: "boolean" }
  | { readonly kind: "number"; readonly integer: boolean }
  | { readonly kind: "text"; readonly maxLength: number }
  | { readonly kind: "text-list" }
  /** Lists of slots, ports and similar: written as on the source, converted by the reviewer. */
  | { readonly kind: "structured" };

function enumOptions(schema: z.ZodType): readonly (string | number)[] | null {
  if (schema instanceof z.ZodEnum) return schema.options as (string | number)[];
  if (schema instanceof z.ZodLiteral)
    return [...schema.values].filter(
      (value): value is string | number => typeof value === "string" || typeof value === "number",
    );
  return null;
}

export function valueInputFor(attribute: AttributeDefinition): ValueInput {
  const schema = attribute.schema;
  const options = enumOptions(schema);
  if (options) return { kind: "enum", options };
  if (schema instanceof z.ZodBoolean) return { kind: "boolean" };
  if (schema instanceof z.ZodNumber) return { kind: "number", integer: Boolean(schema.isInt) };
  if (schema instanceof z.ZodString) return { kind: "text", maxLength: schema.maxLength ?? 200 };
  if (schema instanceof z.ZodArray) {
    const element = schema.element as z.ZodType;
    const elementOptions = enumOptions(element);
    if (elementOptions && elementOptions.every((option) => typeof option === "string"))
      return { kind: "enum-list", options: elementOptions as string[] };
    if (element instanceof z.ZodString) return { kind: "text-list" };
  }
  return { kind: "structured" };
}

/** A specification the form offers for one category, with its input and unit. */
export interface SpecFieldOption {
  readonly key: string;
  readonly label: string;
  readonly unit?: string;
  readonly critical: boolean;
  readonly description?: string;
  readonly input: ValueInput;
}

export function specFieldsForCategory(category: CategoryCode): SpecFieldOption[] {
  return attributesForCategory(category).map((attribute) => ({
    key: attribute.key,
    label: attribute.label,
    ...(attribute.unit ? { unit: attribute.unit } : {}),
    critical: attribute.critical,
    ...(attribute.description ? { description: attribute.description } : {}),
    input: valueInputFor(attribute),
  }));
}

const PRODUCT_FIELD_SCHEMAS: Record<ProductField, z.ZodType<string>> = {
  name: z.string().min(2).max(200),
  modelNumber: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z0-9][A-Za-z0-9 ._/+()-]*$/, "Use the part number exactly as on the box label"),
  manufacturerUrl: HttpUrl,
  releaseDate: z.iso.date("Use the format YYYY-MM-DD"),
};

export interface CheckedContribution {
  readonly kind: ContributionKind;
  readonly field: string;
  /** Validated value ready to apply, or null when a reviewer must convert `text`. */
  readonly value: unknown;
  readonly text: string | null;
  readonly sourceUrl: string | null;
  readonly note: string | null;
}

export interface ContributionIssue {
  readonly path: string;
  readonly message: string;
}

export type CheckResult =
  | { readonly ok: true; readonly contribution: CheckedContribution }
  | { readonly ok: false; readonly issues: readonly ContributionIssue[] };

function zodIssues(error: z.ZodError, prefix: string): ContributionIssue[] {
  return error.issues.map((issue) => ({
    path: [prefix, ...issue.path.map(String)].filter(Boolean).join("."),
    message: issue.message,
  }));
}

/**
 * Validates a parsed suggestion for one product: the field must exist for the product's category,
 * the value must have the attribute's type, and product names must be official names.
 */
export function checkContribution(
  input: z.output<typeof ContributionInput>,
  product: { readonly category: CategoryCode; readonly manufacturerName: string },
): CheckResult {
  if (input.kind === "report") {
    return {
      ok: true,
      contribution: {
        kind: "report",
        field: input.field,
        value: null,
        text: input.text,
        sourceUrl: input.sourceUrl ?? null,
        note: null,
      },
    };
  }

  if (input.kind === "product") {
    const parsed = PRODUCT_FIELD_SCHEMAS[input.field].safeParse(input.value);
    if (!parsed.success) return { ok: false, issues: zodIssues(parsed.error, "value") };
    if (input.field === "name") {
      const issues = validateProductName(parsed.data, product.manufacturerName);
      if (issues.length > 0)
        return {
          ok: false,
          issues: issues.map((issue) => ({ path: "value", message: issue.message })),
        };
    }
    return {
      ok: true,
      contribution: {
        kind: "product",
        field: input.field,
        value: parsed.data,
        text: null,
        sourceUrl: input.sourceUrl,
        note: input.note ?? null,
      },
    };
  }

  if (!isAttributeKey(input.field) || getAttribute(input.field).category !== product.category)
    return {
      ok: false,
      issues: [{ path: "field", message: "This specification does not apply to this product" }],
    };
  const attribute = getAttribute(input.field);
  if (valueInputFor(attribute).kind === "structured") {
    if (!input.text || input.text.length < 2)
      return {
        ok: false,
        issues: [{ path: "text", message: "Write the value as shown on the source" }],
      };
    return {
      ok: true,
      contribution: {
        kind: "spec",
        field: attribute.key,
        value: null,
        text: input.text,
        sourceUrl: input.sourceUrl,
        note: input.note ?? null,
      },
    };
  }
  if (input.value === undefined || input.value === null || input.value === "")
    return { ok: false, issues: [{ path: "value", message: "Enter the correct value" }] };
  const parsed = attribute.schema.safeParse(input.value);
  if (!parsed.success) return { ok: false, issues: zodIssues(parsed.error, "value") };
  return {
    ok: true,
    contribution: {
      kind: "spec",
      field: attribute.key,
      value: parsed.data,
      text: null,
      sourceUrl: input.sourceUrl,
      note: input.note ?? null,
    },
  };
}

/** Two-part suffixes such as "com.bd" or "co.uk" that many unrelated sites share. */
const PUBLIC_SUFFIX_LIKE = /^(?:com|co|net|org|gov|edu|ac|or|ne|go)\.[a-z]{2}$/;

function baseHost(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Whether a source link points at the manufacturer's own site (its website or the product's
 * official page host, including subdomains such as rog.asus.com). Values from those sources count
 * as verified against official documentation once a person has checked them.
 */
export function isOfficialSource(
  sourceUrl: string | null | undefined,
  officialUrls: readonly (string | null | undefined)[],
): boolean {
  if (!sourceUrl) return false;
  const host = baseHost(sourceUrl);
  if (!host) return false;
  return officialUrls.some((url) => {
    const official = url ? baseHost(url) : null;
    if (!official) return false;
    if (host === official || host.endsWith(`.${official}`)) return true;
    // A parent of the official host ("msi.com" for "us.msi.com"), never a bare public suffix.
    return official.endsWith(`.${host}`) && host.includes(".") && !PUBLIC_SUFFIX_LIKE.test(host);
  });
}

/** Short public reference for a contribution, e.g. "C-42". */
export function contributionReference(number: number): string {
  return `C-${number}`;
}

/**
 * Accepted corrections to a product's details, kept on the product so that a later import still
 * stating the old value does not undo them (an import that states a new value wins).
 */
export type ProductCorrections = Partial<
  Record<
    ProductField,
    {
      readonly from: string | null;
      readonly to: string;
      readonly contribution: number;
      readonly at: string;
    }
  >
>;
