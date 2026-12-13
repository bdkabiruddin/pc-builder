import { cn } from "@/lib/cn";

/** Small meter: share of compatibility-critical specs known, and how many are verified. */
export function DataQualityMeter({
  completeness,
  verifiedShare,
  className,
}: {
  completeness: number;
  verifiedShare: number;
  className?: string;
}) {
  const known = Math.round(completeness * 100);
  const verified = Math.round(verifiedShare * 100);
  const label = `${known}% of compatibility specs known, ${verified}% of those verified`;
  return (
    <div className={cn("flex items-center gap-2", className)} title={label}>
      <div
        className="relative h-1.5 w-16 overflow-hidden rounded-full bg-surface-3"
        role="img"
        aria-label={label}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-attention/70"
          style={{ width: `${known}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-ok"
          style={{ width: `${(known * verified) / 100}%` }}
        />
      </div>
      <span className="font-mono text-xs text-fg-muted tabular">{known}%</span>
    </div>
  );
}
