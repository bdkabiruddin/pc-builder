import type { CompatibilityStatus, Finding } from "./types";

const STATUS_RANK: Readonly<Record<CompatibilityStatus, number>> = {
  compatible: 0,
  limited: 1,
  attention: 2,
  unknown: 3,
  incompatible: 4,
};

export interface ItemStatus {
  readonly status: CompatibilityStatus | null;
  readonly finding: Finding | null;
  /** Findings involving the item whose status is not "compatible". */
  readonly issues: number;
}

/**
 * The worst status among findings that involve a line item. Unknown results on minor/info checks
 * are disclosed elsewhere and do not flag the item. With `interactionsOnly`, findings that concern
 * the item alone (e.g. "no display output" for a lone CPU) are ignored: they describe what the
 * build still needs, not a conflict with other parts.
 */
export function statusForItem(
  findings: readonly Pick<Finding, "status" | "severity" | "affected" | "title">[],
  itemId: string,
  options: { interactionsOnly?: boolean } = {},
): ItemStatus {
  let worst: CompatibilityStatus | null = null;
  let worstFinding: Finding | null = null;
  let issues = 0;
  for (const finding of findings) {
    if (!finding.affected.some((ref) => ref.itemId === itemId)) continue;
    if (options.interactionsOnly && !finding.affected.some((ref) => ref.itemId !== itemId))
      continue;
    const minorUnknown =
      finding.status === "unknown" &&
      finding.severity !== "critical" &&
      finding.severity !== "major";
    if (minorUnknown) continue;
    if (finding.status !== "compatible") issues += 1;
    if (worst === null || STATUS_RANK[finding.status] > STATUS_RANK[worst]) {
      worst = finding.status;
      worstFinding = finding as Finding;
    }
  }
  return { status: worst, finding: worstFinding, issues };
}
