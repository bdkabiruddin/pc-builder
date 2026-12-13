import { formatMoney } from "@/domain/pricing/money";
import type { PriceTag as PriceTagData } from "@/lib/contracts";
import { Badge } from "@/components/ui/badge";

const KIND_LABEL: Record<string, string> = {
  live: "Live",
  feed: "Retailer feed",
  scraped: "From shop page",
  manual: "Manually checked",
  msrp: "Launch MSRP",
  estimated: "Estimate",
};

export function priceKindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind;
}

export function PriceTag({
  price,
  align = "end",
}: {
  price: PriceTagData | null;
  align?: "start" | "end";
}) {
  if (!price) {
    return <span className="text-xs text-fg-subtle italic">No price data</span>;
  }
  const stale = price.freshness === "stale";
  return (
    <span className={`flex flex-col gap-0.5 ${align === "end" ? "items-end" : "items-start"}`}>
      <span className="text-sm font-semibold tabular">{formatMoney(price.price)}</span>
      <Badge
        tone={price.freshness === "reference" ? "neutral" : stale ? "attention" : "ok"}
        className="text-[11px]"
      >
        {priceKindLabel(price.kind)}
        {stale ? " · stale" : ""}
      </Badge>
    </span>
  );
}
