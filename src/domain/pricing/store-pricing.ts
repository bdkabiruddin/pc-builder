import { addMoney, type CurrencyCode, type Money, money, multiplyMoney } from "./money";
import { type Availability, type Freshness, type PriceKind, priceFreshness } from "./prices";

/**
 * Prices per shop (D-022): the range for one product, and what a whole build costs at each shop
 * or when every part is bought where it is cheapest.
 */
export interface StoreOffer {
  readonly retailerSlug: string;
  readonly retailerName: string;
  /** Null when the shop's page shows no price ("to be announced", "call for price"). */
  readonly price: Money | null;
  readonly availability: Availability;
  readonly kind: PriceKind;
  readonly url: string | null;
  /** When this value was last confirmed. */
  readonly checkedAt: Date;
}

export interface RankedOffer extends StoreOffer {
  readonly freshness: Freshness;
  /** Has a current price that can be bought now or ordered (not out of stock, not stale). */
  readonly purchasable: boolean;
}

const BUYABLE: ReadonlySet<Availability> = new Set(["in_stock", "limited", "preorder", "unknown"]);
const IN_STOCK: ReadonlySet<Availability> = new Set(["in_stock", "limited"]);

export function isInStock(availability: Availability): boolean {
  return IN_STOCK.has(availability);
}

export function rankOffer(offer: StoreOffer, now: Date): RankedOffer {
  const freshness = priceFreshness({ kind: offer.kind, observedAt: offer.checkedAt }, now);
  return {
    ...offer,
    freshness,
    purchasable: offer.price !== null && BUYABLE.has(offer.availability) && freshness !== "stale",
  };
}

/** In stock first, then lowest price, then shops without a price, then stale ones. */
export function sortOffers(offers: readonly RankedOffer[]): RankedOffer[] {
  const group = (offer: RankedOffer) =>
    offer.freshness === "stale"
      ? 4
      : offer.price === null
        ? 3
        : isInStock(offer.availability)
          ? 0
          : offer.purchasable
            ? 1
            : 2;
  return [...offers].sort(
    (a, b) =>
      group(a) - group(b) ||
      (a.price?.amountMinor ?? 0) - (b.price?.amountMinor ?? 0) ||
      a.retailerName.localeCompare(b.retailerName),
  );
}

export interface OfferSummary {
  /** Lowest and highest current price among shops that can sell it now (null when none). */
  readonly low: Money | null;
  readonly high: Money | null;
  /** Shops with a current price. */
  readonly pricedStores: number;
  readonly inStockStores: number;
  /** Shops that list the product at all (also without price or out of stock). */
  readonly listedStores: number;
}

export function summarizeOffers(offers: readonly RankedOffer[]): OfferSummary {
  const current = offers.filter((offer) => offer.purchasable && offer.price);
  const amounts = current.map((offer) => offer.price!.amountMinor);
  const currency = current[0]?.price?.currency;
  return {
    low: currency ? money(Math.min(...amounts), currency) : null,
    high: currency ? money(Math.max(...amounts), currency) : null,
    pricedStores: current.length,
    inStockStores: current.filter((offer) => isInStock(offer.availability)).length,
    listedStores: offers.length,
  };
}

export interface BuildLineInput {
  readonly itemId: string;
  readonly productId: string;
  readonly quantity: number;
}

export interface StoreLine {
  readonly itemId: string;
  readonly offer: RankedOffer | null;
  /** Price × quantity when the shop can sell it. */
  readonly lineTotal: Money | null;
}

export interface StoreBuildTotal {
  readonly retailerSlug: string;
  readonly retailerName: string;
  readonly lines: readonly StoreLine[];
  /** Sum of lines the shop can sell; never includes a guess for the others. */
  readonly total: Money;
  readonly pricedItems: number;
  readonly inStockItems: number;
  readonly itemCount: number;
  readonly complete: boolean;
}

export interface BestMix {
  readonly lines: readonly StoreLine[];
  readonly total: Money;
  readonly pricedItems: number;
  readonly itemCount: number;
  readonly complete: boolean;
  /** Shops needed to buy every priced part at its lowest price. */
  readonly stores: readonly string[];
}

export interface BuildByStore {
  readonly currency: CurrencyCode;
  readonly stores: readonly StoreBuildTotal[];
  readonly bestMix: BestMix;
}

function usable(offer: RankedOffer, inStockOnly: boolean): boolean {
  return offer.purchasable && (!inStockOnly || isInStock(offer.availability));
}

/**
 * Totals per shop for a build. Shops are ranked by how many parts they can supply, then by total.
 * The best mix takes each part from the cheapest shop that can sell it.
 */
export function priceBuildByStore(
  items: readonly BuildLineInput[],
  offersByProduct: ReadonlyMap<string, readonly RankedOffer[]>,
  options: { currency: CurrencyCode; inStockOnly?: boolean },
): BuildByStore {
  const inStockOnly = options.inStockOnly ?? false;
  const shops = new Map<string, string>();
  for (const item of items) {
    for (const offer of offersByProduct.get(item.productId) ?? []) {
      shops.set(offer.retailerSlug, offer.retailerName);
    }
  }

  const lineFor = (item: BuildLineInput, offer: RankedOffer | null): StoreLine => ({
    itemId: item.itemId,
    offer,
    lineTotal:
      offer && offer.price && usable(offer, inStockOnly)
        ? multiplyMoney(offer.price, item.quantity)
        : null,
  });

  const stores: StoreBuildTotal[] = [...shops.entries()].map(([slug, name]) => {
    const lines = items.map((item) =>
      lineFor(
        item,
        (offersByProduct.get(item.productId) ?? []).find((offer) => offer.retailerSlug === slug) ??
          null,
      ),
    );
    const priced = lines.filter((line) => line.lineTotal);
    return {
      retailerSlug: slug,
      retailerName: name,
      lines,
      total: priced.reduce(
        (sum, line) => addMoney(sum, line.lineTotal!),
        money(0, options.currency),
      ),
      pricedItems: priced.length,
      inStockItems: priced.filter((line) => line.offer && isInStock(line.offer.availability))
        .length,
      itemCount: items.length,
      complete: items.length > 0 && priced.length === items.length,
    };
  });
  stores.sort(
    (a, b) =>
      b.pricedItems - a.pricedItems ||
      a.total.amountMinor - b.total.amountMinor ||
      a.retailerName.localeCompare(b.retailerName),
  );

  const mixLines = items.map((item) => {
    const best = (offersByProduct.get(item.productId) ?? [])
      .filter((offer) => offer.price && usable(offer, inStockOnly))
      .sort(
        (a, b) =>
          a.price!.amountMinor - b.price!.amountMinor ||
          Number(isInStock(b.availability)) - Number(isInStock(a.availability)),
      )[0];
    return lineFor(item, best ?? null);
  });
  const mixPriced = mixLines.filter((line) => line.lineTotal);
  return {
    currency: options.currency,
    stores: stores.filter((store) => store.pricedItems > 0),
    bestMix: {
      lines: mixLines,
      total: mixPriced.reduce(
        (sum, line) => addMoney(sum, line.lineTotal!),
        money(0, options.currency),
      ),
      pricedItems: mixPriced.length,
      itemCount: items.length,
      complete: items.length > 0 && mixPriced.length === items.length,
      stores: [...new Set(mixPriced.map((line) => line.offer!.retailerName))],
    },
  };
}
