import { PriceTag } from "@/components/catalog/price-tag";
import { formatMoney } from "@/domain/pricing/money";
import type { OfferRange, PriceTag as PriceTagData } from "@/lib/contracts";
import { cn } from "@/lib/cn";

/**
 * A product's shop prices in a list: "৳13,599 – ৳14,500 · 4 shops · 3 in stock". Falls back to the
 * single price tag (e.g. a launch MSRP reference) when no shop in the country lists it.
 */
export function OfferRangeTag({
  offers,
  fallback,
  align = "end",
}: {
  offers: OfferRange | null;
  fallback: PriceTagData | null;
  align?: "start" | "end";
}) {
  if (!offers || offers.listedStores === 0) return <PriceTag price={fallback} align={align} />;
  const alignment = align === "end" ? "items-end text-right" : "items-start";
  if (!offers.low || !offers.high) {
    return (
      <span className={cn("flex flex-col gap-0.5", alignment)}>
        <span className="text-sm font-medium text-fg-muted">No current price</span>
        <span className="text-xs text-fg-muted">
          Listed at {offers.listedStores} {offers.listedStores === 1 ? "shop" : "shops"}
        </span>
      </span>
    );
  }
  const same = offers.low.amountMinor === offers.high.amountMinor;
  return (
    <span className={cn("flex flex-col gap-0.5", alignment)}>
      <span className="text-sm font-semibold whitespace-nowrap tabular">
        {formatMoney(offers.low)}
        {same ? "" : ` – ${formatMoney(offers.high)}`}
      </span>
      <span className="text-xs text-fg-muted">
        {offers.pricedStores} {offers.pricedStores === 1 ? "shop" : "shops"}
        {offers.inStockStores > 0 ? (
          <span className="text-ok"> · {offers.inStockStores} in stock</span>
        ) : (
          " · none in stock"
        )}
      </span>
    </span>
  );
}
