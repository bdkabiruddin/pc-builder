"use client";

import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { ExternalIcon } from "@/components/ui/icons";
import { formatMoney, type Money } from "@/domain/pricing/money";
import type { Availability } from "@/domain/pricing/prices";
import type { DraftEvaluationJson } from "@/lib/contracts";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/time-ago";
import { StockBadge } from "./stock-badge";

type ByStore = NonNullable<DraftEvaluationJson["byStore"]>["all"];
type Line = ByStore["stores"][number]["lines"][number];

/**
 * What a build costs at each shop, and the cheapest mix across shops (D-022). Shops that can
 * supply the whole build come first. Missing parts are never guessed: totals say what they cover.
 */
export function PriceByStore({
  evaluation,
  countryName,
}: {
  evaluation: DraftEvaluationJson | null;
  countryName: string;
}) {
  const [inStockOnly, setInStockOnly] = useState(false);
  const toggleId = useId();
  const data = evaluation?.byStore
    ? inStockOnly
      ? evaluation.byStore.inStockOnly
      : evaluation.byStore.all
    : null;
  const items = evaluation?.items ?? [];
  const names = new Map(items.map((item) => [item.itemId, `${item.manufacturer} ${item.name}`]));

  return (
    <Card id="price-by-store" className="overflow-hidden">
      <CardHeader
        title="Price by store"
        description={`What this build costs at shops in ${countryName}, from the prices on their pages.`}
      />
      {items.length === 0 ? (
        <p className="p-4 text-sm text-fg-muted">Add parts to compare shops.</p>
      ) : !data || data.stores.length === 0 ? (
        <p className="p-4 text-sm text-fg-muted">
          No shop in {countryName} lists {inStockOnly ? "these parts in stock" : "these parts"} with
          us yet.
          {inStockOnly ? (
            <>
              {" "}
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                onClick={() => setInStockOnly(false)}
              >
                Include out-of-stock and pre-order offers
              </button>
              .
            </>
          ) : null}
        </p>
      ) : (
        <div className="space-y-4 p-4">
          <div
            role="group"
            aria-labelledby={`${toggleId}-label`}
            className="flex items-center gap-2 text-sm"
          >
            <span id={`${toggleId}-label`} className="text-fg-muted">
              Count
            </span>
            <div className="inline-flex rounded-lg border border-border p-0.5">
              {[
                { value: false, label: "All offers" },
                { value: true, label: "In stock only" },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={inStockOnly === option.value}
                  onClick={() => setInStockOnly(option.value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-sm font-medium pointer-coarse:py-2",
                    inStockOnly === option.value
                      ? "bg-accent-soft text-accent"
                      : "text-fg-muted hover:text-fg",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <section
            aria-label="Lowest total across shops"
            className="rounded-lg border border-ok/40 bg-ok-soft/40 p-3"
          >
            <p className="text-xs font-medium tracking-wide text-fg-muted uppercase">
              Lowest total
            </p>
            <p className="text-2xl font-semibold tabular">
              {formatMoney(data.bestMix.total as Money)}
            </p>
            <p className="text-xs text-fg-muted">
              Each part from the shop selling it cheapest
              {data.bestMix.stores.length > 0
                ? ` · ${data.bestMix.stores.length} ${data.bestMix.stores.length === 1 ? "shop" : "shops"}`
                : ""}
              {data.bestMix.complete
                ? ""
                : ` · ${data.bestMix.pricedItems} of ${data.bestMix.itemCount} parts priced; the total leaves the rest out`}
            </p>
            <Lines
              lines={data.bestMix.lines}
              names={names}
              showShop
              summary="Where to buy each part"
            />
          </section>

          <ul className="space-y-2" aria-label="Totals by shop">
            {data.stores.map((store, index) => (
              <li key={store.retailerSlug} className="rounded-lg border border-border">
                <div className="flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                      {store.retailerName}
                      {index === 0 && store.complete ? (
                        <Badge tone="ok">Best single shop</Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-fg-muted">
                      {store.complete ? (
                        <span className="text-ok">All {store.itemCount} parts</span>
                      ) : (
                        `${store.pricedItems} of ${store.itemCount} parts`
                      )}
                      {` · ${store.inStockItems} in stock`}
                    </p>
                  </div>
                  <p className="shrink-0 text-right">
                    <span className="block font-semibold tabular">
                      {formatMoney(store.total as Money)}
                    </span>
                    {!store.complete ? (
                      <span className="block text-xs text-fg-muted">
                        for {store.pricedItems} {store.pricedItems === 1 ? "part" : "parts"}
                      </span>
                    ) : null}
                  </p>
                </div>
                <div className="border-t border-border px-3 pb-2">
                  <Lines lines={store.lines} names={names} summary="Parts at this shop" />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-fg-muted">
            Prices change often; confirm on each shop&apos;s page. Out-of-stock offers and prices
            not confirmed for 3 days are not counted.
          </p>
        </div>
      )}
    </Card>
  );
}

function Lines({
  lines,
  names,
  summary,
  showShop = false,
}: {
  lines: readonly Line[];
  names: ReadonlyMap<string, string>;
  summary: string;
  showShop?: boolean;
}) {
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-xs font-medium text-accent select-none pointer-coarse:py-2">
        {summary}
      </summary>
      <ul className="mt-2 divide-y divide-border">
        {lines.map((line) => (
          <li key={line.itemId} className="flex items-start justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate">{names.get(line.itemId) ?? line.itemId}</p>
              {line.offer ? (
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                  {showShop ? (
                    <span className="font-medium text-fg">{line.offer.retailerName}</span>
                  ) : null}
                  <StockBadge availability={line.offer.availability as Availability} />
                  <span>checked {timeAgo(line.offer.checkedAt)}</span>
                  {line.offer.url ? (
                    <a
                      href={line.offer.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline pointer-coarse:min-h-8"
                    >
                      Visit <ExternalIcon className="size-3" />
                      <span className="sr-only">
                        (opens {line.offer.retailerName} in a new tab)
                      </span>
                    </a>
                  ) : null}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-fg-muted">Not available</p>
              )}
            </div>
            <span className={cn("shrink-0 tabular", !line.lineTotal && "text-fg-muted")}>
              {line.lineTotal
                ? formatMoney(line.lineTotal as Money)
                : line.offer?.price
                  ? "not counted"
                  : "—"}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
