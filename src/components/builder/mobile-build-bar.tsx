"use client";

import { VERDICT_META } from "@/components/compat/status";
import type { Verdict } from "@/domain/compatibility/types";
import { formatMoney } from "@/domain/pricing/money";
import type { DraftEvaluationJson } from "@/lib/contracts";
import { cn } from "@/lib/cn";

const SHORT_VERDICT: Record<Verdict, string> = {
  empty: "No parts yet",
  compatible: "Compatible",
  limited: "Limited",
  attention: "Needs attention",
  unverified: "Not fully verified",
  incompatible: "Incompatible",
};

const TONE_TEXT: Record<string, string> = {
  neutral: "text-fg-muted",
  ok: "text-ok",
  limited: "text-limited",
  attention: "text-attention",
  unknown: "text-unknown",
  bad: "text-bad",
};

/**
 * Build status pinned to the bottom of the screen below `lg`, where the full summary sits after
 * the part list. Links to the full summary.
 */
export function MobileBuildBar({
  evaluation,
  pending,
}: {
  evaluation: DraftEvaluationJson | null;
  pending: boolean;
}) {
  const verdict: Verdict = evaluation?.compatibility.verdict ?? "empty";
  const meta = VERDICT_META[verdict];
  const pricing = evaluation?.pricing;
  const watts = evaluation?.power.sustainedW;
  const best = evaluation?.byStore?.all.bestMix;
  const price =
    best && best.pricedItems > 0
      ? `from ${formatMoney(best.total)}${best.complete ? "" : ` for ${best.pricedItems}/${best.itemCount}`}`
      : !pricing || pricing.pricedCount === 0
        ? "no prices yet"
        : pricing.isComplete
          ? formatMoney(pricing.subtotal)
          : `${formatMoney(pricing.subtotal)} for ${pricing.pricedCount}/${pricing.itemCount}`;
  return (
    <div
      data-print="hide"
      className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-border bg-surface/95 shadow-md backdrop-blur sm:bottom-0 lg:hidden"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2 sm:px-6">
        <meta.Icon className={cn("size-5 shrink-0", TONE_TEXT[meta.tone])} aria-hidden />
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="truncate text-sm font-semibold">
            {SHORT_VERDICT[verdict]}
            {pending ? <span className="font-normal text-fg-subtle"> · checking…</span> : null}
          </p>
          <p className="truncate text-xs text-fg-muted">
            {evaluation?.completion.percent ?? 0}% done
            {watts ? ` · ${watts} W` : ""} · {price}
          </p>
        </div>
        <a
          href="#build-summary"
          className="inline-flex h-10 shrink-0 items-center rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium shadow-sm"
        >
          Summary
        </a>
      </div>
    </div>
  );
}
