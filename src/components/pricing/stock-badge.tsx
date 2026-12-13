import { Badge, type Tone } from "@/components/ui/badge";
import type { Availability } from "@/domain/pricing/prices";

const STOCK: Record<Availability, { label: string; tone: Tone }> = {
  in_stock: { label: "In stock", tone: "ok" },
  limited: { label: "Limited stock", tone: "limited" },
  preorder: { label: "Pre-order", tone: "accent" },
  out_of_stock: { label: "Out of stock", tone: "neutral" },
  unknown: { label: "Stock unknown", tone: "unknown" },
};

export function stockLabel(availability: Availability): string {
  return STOCK[availability].label;
}

export function StockBadge({ availability }: { availability: Availability }) {
  const meta = STOCK[availability];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
