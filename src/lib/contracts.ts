/**
 * Transport contracts shared by the server (which produces them) and the browser (which consumes
 * them as JSON). Types only; no runtime code, so client bundles never pull in server modules.
 */
import type { BuildByStore } from "@/domain/pricing/store-pricing";
import type { BuildCompletion } from "@/domain/build/build";
import type { CompatibilityReport } from "@/domain/compatibility/types";
import type { AttributeKey } from "@/domain/hardware/attributes";
import type { CategoryCode } from "@/domain/hardware/categories";
import type { FacetResult } from "@/domain/hardware/filters";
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
  /** Photo on the manufacturer's official page (shown from there, with credit), or null. */
  readonly imageUrl: string | null;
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

/** Shop prices for one product in the chosen country (D-022). */
export interface OfferRange {
  /** Lowest and highest price among shops that can sell it now; null when none. */
  readonly low: Money | null;
  readonly high: Money | null;
  readonly pricedStores: number;
  readonly inStockStores: number;
  /** Shops that list it at all (also out of stock or without a price). */
  readonly listedStores: number;
}

export interface ProductListItem extends ProductSummary {
  readonly price: PriceTag | null;
  /** Null when no shop in the country lists it, or prices are shown in another currency. */
  readonly offers: OfferRange | null;
}

export interface ProductListResponse {
  readonly items: readonly ProductListItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly currency: string;
  /** Present when requested (`facets=1`) for a single-category listing. */
  readonly facets?: readonly FacetResult[];
}

/** Compatibility of a candidate part with the rest of the current build. */
export interface CandidateCompatibility {
  /** Worst blocking status among findings involving the candidate; null = nothing to check against. */
  readonly status: "compatible" | "limited" | "attention" | "unknown" | "incompatible" | null;
  /** Title of the finding that determined the status. */
  readonly reason: string | null;
  /** Number of findings involving the candidate that are not "compatible". */
  readonly issues: number;
}

export interface CandidateItem extends ProductListItem {
  readonly compatibility: CandidateCompatibility;
}

export interface CandidateListResponse {
  readonly items: readonly CandidateItem[];
  /** Matching candidates after the compatibility filter. */
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly currency: string;
  readonly facets: readonly FacetResult[];
  /** Candidates hidden because they are incompatible with the current build. */
  readonly hiddenIncompatible: number;
  /** True when more candidates matched than were checked (the check is capped). */
  readonly truncated: boolean;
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
  /**
   * What the build costs at each shop in the country, and the cheapest mix across shops (D-022),
   * counting every buyable offer or in-stock offers only. Null when no shop lists any part, or
   * prices are shown in another currency than the country's.
   */
  readonly byStore: { readonly all: BuildByStore; readonly inStockOnly: BuildByStore } | null;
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
