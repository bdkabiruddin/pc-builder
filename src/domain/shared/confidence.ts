/**
 * Confidence describes how much we trust a piece of data or a conclusion derived from it.
 * Ordered from weakest to strongest.
 */
export const CONFIDENCE_LEVELS = ["low", "medium", "high"] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

const RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };

export function weakestConfidence(
  levels: readonly Confidence[],
  fallback: Confidence = "high",
): Confidence {
  let result: Confidence = fallback;
  for (const level of levels) {
    if (RANK[level] < RANK[result]) result = level;
  }
  return result;
}

export function capConfidence(level: Confidence, cap: Confidence): Confidence {
  return RANK[level] > RANK[cap] ? cap : level;
}

export function compareConfidence(a: Confidence, b: Confidence): number {
  return RANK[a] - RANK[b];
}
