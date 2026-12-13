/**
 * Transport contracts shared by the server (which produces them) and the browser (which consumes
 * them as JSON). Types only; no runtime code, so client bundles never pull in server modules.
 */
import type { BuildCompletion } from "@/domain/build/build";
import type { CompatibilityReport } from "@/domain/compatibility/types";
import type { AttributeKey } from "@/domain/hardware/attributes";
import type { CategoryCode } from "@/domain/hardware/categories";
import type { SpecSheet } from "@/domain/hardware/spec-sheet";
import type { PowerEstimate } from "@/domain/power/power";
import type { BuildPricing, Freshness, PriceKind, Availability } from "@/domain/pricing/prices";
import type { Money } from "@/domain/pricing/money";

/** The JSON shape of a value: Dates become ISO strings. */
export type Jsonify<T> = T extends Date
  ? string
  : T extends readonly (infer U)[]
    ? Jsonify<U>[]
    : T extends object
      ? { [K in keyof T]: Jsonify<T[K]> }
      : T;

export interface ProductSummary {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly category: CategoryCode;
  readonly manufacturer: { readonly slug: string; readonly name: string };
  readonly productLine: string | null;
  readonly releaseDate: string | null;
  readonly lifecycle: string;
  readonly specs: SpecSheet;
  readonly completeness: number;
  readonly verifiedShare: number;
}

export interface ProductPage {
  readonly items: readonly ProductSummary[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export interface PriceTag {
  readonly price: Money;
  readonly kind: PriceKind;
  readonly freshness: Freshness;
  readonly availability: Availability;
  readonly retailerName: string | null;
  readonly observedAt: string;
  readonly url: string | null;
}

export interface ProductListItem extends ProductSummary {
  readonly price: PriceTag | null;
}

export interface ProductListResponse {
  readonly items: readonly ProductListItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly currency: string;
}

export interface ManufacturerFacet {
  readonly slug: string;
  readonly name: string;
  readonly productCount: number;
}

export interface SpecProvenance {
  readonly key: AttributeKey;
  readonly label: string;
  readonly value: unknown;
  readonly confidence: string;
  readonly verification: string;
  readonly sourceKind: string | null;
  readonly sourceName: string | null;
  readonly sourceUrl: string | null;
  readonly recordedAt: string;
  readonly reviewedAt: string | null;
  /** Number of other recorded values (history or candidates) for this attribute. */
  readonly alternatives: number;
}

export interface ProductDetail extends ProductSummary {
  readonly modelNumber: string | null;
  readonly generation: string | null;
  readonly description: string | null;
  readonly manufacturerUrl: string | null;
  readonly documentationUrl: string | null;
  readonly updatedAt: string;
  readonly provenance: readonly SpecProvenance[];
  readonly unknownAttributes: readonly AttributeKey[];
}

export interface EvaluatedItem {
  readonly itemId: string;
  readonly category: CategoryCode;
  readonly productId: string;
  readonly slug: string;
  readonly name: string;
  readonly manufacturer: string;
  readonly quantity: number;
}

export interface DraftEvaluation {
  readonly completion: BuildCompletion;
  readonly compatibility: CompatibilityReport;
  readonly power: PowerEstimate;
  readonly items: readonly EvaluatedItem[];
  readonly pricing: BuildPricing;
  readonly priceCurrencies: readonly { readonly currency: string; readonly products: number }[];
  readonly evaluatedAt: string;
}

export type DraftEvaluationJson = Jsonify<DraftEvaluation>;

/** RFC 9457 problem details as returned by the API. */
export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly code: string;
  readonly requestId: string;
  readonly issues?: readonly { readonly path: string; readonly message: string }[];
}
