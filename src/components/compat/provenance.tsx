import { Badge } from "@/components/ui/badge";

const SOURCE_LABELS: Record<string, string> = {
  manufacturer: "Manufacturer",
  retailer: "Retailer",
  review: "Review",
  community: "Community",
  import: "Import",
  curated_seed: "Curated seed",
  estimate: "Estimate",
};

export function sourceLabel(kind: string | null | undefined): string {
  return kind ? (SOURCE_LABELS[kind] ?? kind) : "Unknown source";
}

/** Compact badge describing how far a value can be trusted. */
export function VerificationBadge({ verification }: { verification: string }) {
  if (verification === "verified") return <Badge tone="ok">Verified</Badge>;
  if (verification === "disputed") return <Badge tone="bad">Disputed</Badge>;
  return <Badge tone="attention">Unverified</Badge>;
}

export function ConfidenceBadge({ confidence }: { confidence: string }) {
  return <Badge tone="neutral">{confidence} confidence</Badge>;
}
