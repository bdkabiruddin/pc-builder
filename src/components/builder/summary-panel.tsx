"use client";

import { VERDICT_META, VerdictBadge } from "@/components/compat/status";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { BoltIcon } from "@/components/ui/icons";
import { Progress } from "@/components/ui/progress";
import { CATEGORIES } from "@/domain/hardware/categories";
import { CURRENCY_CODES, type CurrencyCode, formatMoney } from "@/domain/pricing/money";
import type { DraftEvaluationJson } from "@/lib/contracts";

const BASIS_LABEL: Record<string, string> = {
  spec: "spec",
  derived: "derived",
  modeled: "modeled",
};

export function SummaryPanel({
  evaluation,
  currency,
  onCurrencyChange,
  pending,
}: {
  evaluation: DraftEvaluationJson | null;
  currency: CurrencyCode;
  onCurrencyChange: (currency: CurrencyCode) => void;
  pending: boolean;
}) {
  const verdict = evaluation?.compatibility.verdict ?? "empty";
  const completion = evaluation?.completion;
  const power = evaluation?.power;
  const pricing = evaluation?.pricing;
  const bestMix = evaluation?.byStore?.all.bestMix;
  const otherCurrencies = (evaluation?.priceCurrencies ?? []).filter(
    (entry) => entry.currency !== currency,
  );

  return (
    <Card className="overflow-hidden" role="region" aria-label="Build status">
      <div className="space-y-3 p-4" aria-live="polite" aria-busy={pending}>
        <div className="flex items-center justify-between gap-2">
          <VerdictBadge verdict={verdict} />
          {pending ? <span className="text-xs text-fg-subtle">Checking…</span> : null}
        </div>
        <p className="text-sm text-fg-muted">{VERDICT_META[verdict].summary}</p>
        {evaluation && evaluation.compatibility.minorUnknowns > 0 && verdict !== "unverified" ? (
          <p className="text-xs text-fg-subtle">
            {evaluation.compatibility.minorUnknowns} minor check
            {evaluation.compatibility.minorUnknowns === 1 ? "" : "s"} could not be verified.
          </p>
        ) : null}
      </div>

      <div className="space-y-2 border-t border-border p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">Completion</span>
          <span className="font-mono tabular">{completion?.percent ?? 0}%</span>
        </div>
        <Progress
          value={completion?.percent ?? 0}
          label="Build completion"
          tone={completion?.isComplete ? "ok" : "accent"}
        />
        {completion && completion.missing.length > 0 ? (
          <p className="text-xs text-fg-muted">
            Missing: {completion.missing.map((code) => CATEGORIES[code].label).join(", ")}
          </p>
        ) : null}
      </div>

      <div className="space-y-2 border-t border-border p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-1.5 font-medium">
            <BoltIcon className="size-4 text-attention" /> Estimated load
          </span>
          <span className="font-mono tabular">
            {power
              ? power.sustainedW !== null
                ? `${power.sustainedW} W`
                : `≥ ${power.knownW} W`
              : "—"}
          </span>
        </div>
        {power ? (
          <>
            <p className="text-xs text-fg-muted">
              {power.recommendedPsuW !== null ? (
                <>
                  Recommended PSU:{" "}
                  <span className="font-mono text-fg">{power.recommendedPsuW} W</span>
                  {power.gpuVendorRecommendationW ? (
                    <> · GPU vendor minimum {power.gpuVendorRecommendationW} W</>
                  ) : null}
                </>
              ) : (
                <>Some power figures are unknown, so no PSU size can be recommended.</>
              )}
            </p>
            {power.lines.length > 0 ? (
              <details className="text-xs">
                <summary className="cursor-pointer text-fg-muted select-none hover:text-fg pointer-coarse:py-2">
                  Breakdown · {power.confidence} confidence · model {power.modelVersion}
                </summary>
                <table className="mt-2 w-full">
                  <caption className="sr-only">Power estimate per component</caption>
                  <tbody>
                    {power.lines.map((line, index) => (
                      <tr key={`${line.label}-${index}`} className="align-top">
                        <td className="py-0.5 pr-2 text-fg-muted">
                          {line.label}
                          {line.quantity > 1 ? ` ×${line.quantity}` : ""}
                        </td>
                        <td className="py-0.5 pr-2 text-right font-mono tabular">
                          {line.totalWatts !== null ? `${line.totalWatts} W` : "?"}
                        </td>
                        <td className="py-0.5 text-right">
                          <Badge
                            tone={
                              line.basis === "spec"
                                ? "ok"
                                : line.basis === null
                                  ? "unknown"
                                  : "neutral"
                            }
                            className="text-[11px]"
                          >
                            {line.basis ? BASIS_LABEL[line.basis] : "unknown"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="space-y-2 border-t border-border p-4">
        <div className="flex items-center justify-between gap-2 text-sm">
          <label htmlFor="currency" className="font-medium">
            Price
          </label>
          <select
            id="currency"
            value={currency}
            onChange={(event) => onCurrencyChange(event.target.value as CurrencyCode)}
            className="h-8 rounded-lg border border-border-strong bg-bg px-2 text-sm pointer-coarse:h-10"
          >
            {CURRENCY_CODES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
        {bestMix && bestMix.pricedItems > 0 ? (
          <>
            <p className="text-2xl font-semibold tabular">{formatMoney(bestMix.total)}</p>
            <p className="text-xs text-fg-muted">
              Lowest total from {bestMix.stores.length}{" "}
              {bestMix.stores.length === 1 ? "shop" : "shops"} · {bestMix.pricedItems} of{" "}
              {bestMix.itemCount} parts priced
              {bestMix.complete ? "" : "; the total leaves the rest out"}.{" "}
              <a href="#price-by-store" className="font-medium text-accent hover:underline">
                Compare shops
              </a>
            </p>
          </>
        ) : pricing ? (
          <>
            <p className="text-2xl font-semibold tabular">
              {pricing.pricedCount > 0 ? formatMoney(pricing.subtotal) : "—"}
            </p>
            <p className="text-xs text-fg-muted">
              {pricing.itemCount === 0
                ? "No parts selected."
                : `${pricing.pricedCount} of ${pricing.itemCount} parts priced in ${pricing.currency}.`}
              {pricing.pricedCount > 0 && !pricing.isComplete
                ? " The total excludes unpriced parts."
                : ""}
              {pricing.referencePricedCount > 0
                ? ` ${pricing.referencePricedCount} priced from launch MSRP (reference, not an offer).`
                : ""}
              {pricing.stalePricedCount > 0
                ? ` ${pricing.stalePricedCount} price(s) are stale.`
                : ""}
            </p>
            {otherCurrencies.length > 0 ? (
              <p className="text-xs text-fg-subtle">
                Price data also available in{" "}
                {otherCurrencies.map((entry, index) => (
                  <span key={entry.currency}>
                    {index > 0 ? ", " : ""}
                    <button
                      type="button"
                      className="font-medium text-accent hover:underline pointer-coarse:px-2 pointer-coarse:py-2"
                      onClick={() => onCurrencyChange(entry.currency as CurrencyCode)}
                    >
                      {entry.currency}
                    </button>{" "}
                    ({entry.products} part{entry.products === 1 ? "" : "s"})
                  </span>
                ))}
                .
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-xs text-fg-muted">Add parts to see pricing.</p>
        )}
      </div>
    </Card>
  );
}
