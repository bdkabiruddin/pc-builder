import "server-only";
import type { MatchResult } from "@/domain/pricing/matching";

/**
 * The page to link: the single strong match, or, when sibling pages also match ("H9 Flow RGB",
 * "Smart BX1 RGB 650W"), the single one with the best score ("H9 Flow"). Null when undecided.
 */
export function pickBest<T extends { readonly result: MatchResult }>(
  judged: readonly T[],
): T | null {
  const strong = judged.filter((entry) => entry.result.verdict === "strong");
  if (strong.length <= 1) return strong[0] ?? null;
  const top = Math.max(...strong.map((entry) => entry.result.score));
  const best = strong.filter((entry) => entry.result.score === top);
  if (best.length === 1) return best[0]!;
  // Same score: the page with the fewest extra words is the model itself ("H9 Flow", not "H9 Flow RGB").
  const extra = (entry: T) => entry.result.extraWords ?? Number.POSITIVE_INFINITY;
  const fewest = Math.min(...best.map(extra));
  const closest = best.filter((entry) => extra(entry) === fewest);
  return closest.length === 1 ? closest[0]! : null;
}
