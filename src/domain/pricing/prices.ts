import type { CategoryCode } from "../hardware/categories";
import { addMoney, type CurrencyCode, type Money, money, multiplyMoney } from "./money";

/**
 * Price kinds, strongest to weakest:
 *  live      – from an authorized real-time API
 *  feed      – from a permitted retailer/partner data feed (batch)
 *  scraped   – read automatically from the shop's public product page (D-022)
 *  manual    – entered by a curator from a retailer listing
 *  msrp      – manufacturer's suggested/launch price: a reference, not a current offer
 *  estimated – derived value (e.g. currency conversion); never presented as an offer
 */
export const PRICE_KINDS = ["live", "feed", "scraped", "manual", "msrp", "estimated"] as const;
export type PriceKind = (typeof PRICE_KINDS)[number];

export const AVAILABILITY = ["in_stock", "limited", "preorder", "out_of_stock", "unknown"] as const;
export type Availability = (typeof AVAILABILITY)[number];

export type Freshness = "fresh" | "aging" | "stale" | "reference";

export interface PriceObservation {
  readonly productId: string;
  readonly kind: PriceKind;
  readonly price: Money;
  readonly regionCode: string | null;
  readonly retailerName: string | null;
  readonly availability: Availability;
  readonly observedAt: Date;
  readonly url: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Freshness thresholds in days: [fresh, aging]. Older is stale. */
export const FRESHNESS_THRESHOLDS_DAYS: Readonly<
  Record<Exclude<PriceKind, "msrp" | "estimated">, readonly [number, number]>
> = {
  live: [1, 3],
  feed: [2, 7],
  // Checked every few hours: a value not confirmed for 3 days is stale.
  scraped: [1, 3],
  manual: [14, 45],
};

export function priceFreshness(
  observation: Pick<PriceObservation, "kind" | "observedAt">,
  now: Date,
): Freshness {
  if (observation.kind === "msrp" || observation.kind === "estimated") return "reference";
  const [fresh, aging] = FRESHNESS_THRESHOLDS_DAYS[observation.kind];
  const ageDays = (now.getTime() - observation.observedAt.getTime()) / DAY_MS;
  if (ageDays <= fresh) return "fresh";
  if (ageDays <= aging) return "aging";
  return "stale";
}

const KIND_RANK: Readonly<Record<PriceKind, number>> = {
  live: 0,
  feed: 1,
  scraped: 2,
  manual: 3,
  msrp: 4,
  estimated: 5,
};
const FRESHNESS_RANK: Readonly<Record<Freshness, number>> = {
  fresh: 0,
  aging: 1,
  reference: 2,
  stale: 3,
};
const AVAILABILITY_RANK: Readonly<Record<Availability, number>> = {
  in_stock: 0,
  limited: 1,
  preorder: 2,
  unknown: 3,
  out_of_stock: 4,
};

export interface PriceSelectionOptions {
  readonly currency: CurrencyCode;
  /** Region to price for; global (null-region) observations are used as fallback. */
  readonly regionCode: string;
  readonly now: Date;
}

export interface SelectedPrice {
  readonly observation: PriceObservation;
  readonly freshness: Freshness;
  /** True when the chosen price is a reference (MSRP/estimate) rather than an offer. */
  readonly isReference: boolean;
  readonly alternatives: number;
}

/**
 * Picks the most trustworthy current price: in-region offers first, then by freshness, availability,
 * kind and finally lowest amount. Only observations in the requested currency are considered;
 * conversions must be explicit "estimated" observations so they are labelled as such.
 */
export function selectPrice(
  observations: readonly PriceObservation[],
  options: PriceSelectionOptions,
): SelectedPrice | null {
  const candidates = observations.filter(
    (observation) =>
      observation.price.currency === options.currency &&
      (observation.regionCode === options.regionCode || observation.regionCode === null),
  );
  if (candidates.length === 0) return null;
  const ranked = candidates
    .map((observation) => ({ observation, freshness: priceFreshness(observation, options.now) }))
    .sort((a, b) => {
      const regionA = a.observation.regionCode === options.regionCode ? 0 : 1;
      const regionB = b.observation.regionCode === options.regionCode ? 0 : 1;
      return (
        FRESHNESS_RANK[a.freshness] - FRESHNESS_RANK[b.freshness] ||
        regionA - regionB ||
        AVAILABILITY_RANK[a.observation.availability] -
          AVAILABILITY_RANK[b.observation.availability] ||
        KIND_RANK[a.observation.kind] - KIND_RANK[b.observation.kind] ||
        a.observation.price.amountMinor - b.observation.price.amountMinor
      );
    });
  const best = ranked[0]!;
  return {
    observation: best.observation,
    freshness: best.freshness,
    isReference: best.freshness === "reference",
    alternatives: ranked.length - 1,
  };
}

export interface PricedLine {
  readonly itemId: string;
  readonly productId: string;
  readonly category: CategoryCode;
  readonly quantity: number;
  readonly selected: SelectedPrice | null;
  readonly lineTotal: Money | null;
}

export interface BuildPricing {
  readonly currency: CurrencyCode;
  readonly regionCode: string;
  readonly lines: readonly PricedLine[];
  /** Sum of priced lines only. Never includes a guess for unpriced items. */
  readonly subtotal: Money;
  readonly pricedCount: number;
  readonly itemCount: number;
  readonly unpricedItemIds: readonly string[];
  /** True when every line has a price. */
  readonly isComplete: boolean;
  /** Lines priced from a reference (MSRP/estimate) rather than a current offer. */
  readonly referencePricedCount: number;
  readonly stalePricedCount: number;
}

export interface PricingItem {
  readonly itemId: string;
  readonly productId: string;
  readonly category: CategoryCode;
  readonly quantity: number;
}

export function priceBuild(
  items: readonly PricingItem[],
  observationsByProduct: ReadonlyMap<string, readonly PriceObservation[]>,
  options: PriceSelectionOptions,
): BuildPricing {
  let subtotal = money(0, options.currency);
  const lines: PricedLine[] = items.map((item) => {
    const selected = selectPrice(observationsByProduct.get(item.productId) ?? [], options);
    const lineTotal = selected ? multiplyMoney(selected.observation.price, item.quantity) : null;
    if (lineTotal) subtotal = addMoney(subtotal, lineTotal);
    return { ...item, selected, lineTotal };
  });
  const priced = lines.filter((line) => line.selected !== null);
  return {
    currency: options.currency,
    regionCode: options.regionCode,
    lines,
    subtotal,
    pricedCount: priced.length,
    itemCount: lines.length,
    unpricedItemIds: lines.filter((line) => line.selected === null).map((line) => line.itemId),
    isComplete: priced.length === lines.length,
    referencePricedCount: priced.filter((line) => line.selected?.isReference).length,
    stalePricedCount: priced.filter((line) => line.selected?.freshness === "stale").length,
  };
}
