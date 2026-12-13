"use client";

import { useEffect, useId, useRef, useState } from "react";
import { DataQualityMeter } from "@/components/catalog/data-quality";
import { PriceTag } from "@/components/catalog/price-tag";
import { SpecSummary } from "@/components/catalog/spec-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchIcon, XIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORIES, type CategoryCode } from "@/domain/hardware/categories";
import type { CurrencyCode } from "@/domain/pricing/money";
import type { Jsonify, ProductListItem } from "@/lib/contracts";
import { ApiError, searchProducts } from "./api-client";

type Item = Jsonify<ProductListItem>;

export interface PickerRequest {
  readonly category: CategoryCode;
  /** Index of the draft item being replaced, if any. */
  readonly replaceIndex?: number;
}

/**
 * Modal component picker built on the native <dialog> element (focus trapping, Escape to close and
 * an inert background come from the platform).
 */
export function ComponentPicker({
  request,
  currency,
  onSelect,
  onClose,
}: {
  request: PickerRequest | null;
  currency: CurrencyCode;
  onSelect: (item: Item, request: PickerRequest) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ key: string; items: Item[]; total: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const category = request?.category;
  const requestKey = category ? `${category}|${query.trim()}|${currency}` : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (request && !dialog.open) dialog.showModal();
    if (!request && dialog.open) dialog.close();
  }, [request]);

  useEffect(() => {
    if (!category || !requestKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({
        category,
        currency,
        pageSize: "30",
        sort: query.trim() ? "relevance" : "name",
      });
      if (query.trim()) params.set("q", query.trim());
      try {
        const response = await searchProducts(params, controller.signal);
        setResults({ key: requestKey, items: response.items, total: response.total });
        setError(null);
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Could not load products. Check your connection and try again.",
        );
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [category, currency, query, requestKey]);

  const label = category ? CATEGORIES[category].label : "";
  const loading = requestKey !== null && results?.key !== requestKey && !error;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        setQuery("");
        setResults(null);
        setError(null);
        onClose();
      }}
      className="m-auto h-[min(760px,90dvh)] w-[min(880px,94vw)] rounded-2xl border border-border bg-surface p-0 text-fg shadow-md backdrop:bg-transparent"
    >
      {request ? (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <h2 id={titleId} className="text-lg font-semibold">
                {request.replaceIndex !== undefined ? "Replace" : "Choose"} {label}
              </h2>
              <p className="text-xs text-fg-muted">
                Compatibility is checked against your build after you select a part.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Close"
              onClick={() => dialogRef.current?.close()}
            >
              <XIcon className="size-4" />
            </Button>
          </div>
          <div className="border-b border-border px-5 py-3">
            <label className="relative block">
              <span className="sr-only">Search {label}</span>
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
              <input
                autoFocus
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={`Search by name, model or line…`}
                className="h-10 w-full rounded-lg border border-border-strong bg-bg pr-3 pl-9 text-sm placeholder:text-fg-subtle"
              />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            {error ? (
              <p role="alert" className="rounded-lg bg-bad-soft p-3 text-sm text-bad">
                {error}
              </p>
            ) : loading || !results ? (
              <div className="space-y-2" aria-label="Loading products">
                {Array.from({ length: 5 }, (_, index) => (
                  <Skeleton key={index} className="h-16 w-full" />
                ))}
              </div>
            ) : results.items.length === 0 ? (
              <p className="py-10 text-center text-sm text-fg-muted">
                Nothing in {label} matches your search.
              </p>
            ) : (
              <>
                <p className="mb-2 text-xs text-fg-subtle" aria-live="polite">
                  {results.total} result{results.total === 1 ? "" : "s"}
                  {results.total > results.items.length
                    ? `, showing ${results.items.length}. Refine your search to narrow down.`
                    : ""}
                </p>
                <ul className="space-y-2">
                  {results.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">
                          <span className="text-fg-muted">{item.manufacturer.name}</span>{" "}
                          {item.name}
                          {item.verifiedShare === 0 ? (
                            <Badge tone="attention" className="ml-2 align-middle">
                              Unverified data
                            </Badge>
                          ) : null}
                        </p>
                        <div className="mt-1">
                          <SpecSummary category={item.category} specs={item.specs} limit={4} />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <DataQualityMeter
                          completeness={item.completeness}
                          verifiedShare={item.verifiedShare}
                        />
                        <div className="w-24">
                          <PriceTag price={item.price} />
                        </div>
                        <Button variant="primary" size="sm" onClick={() => onSelect(item, request)}>
                          Select
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
