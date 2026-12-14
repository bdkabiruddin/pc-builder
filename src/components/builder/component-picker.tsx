"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { DataQualityMeter } from "@/components/catalog/data-quality";
import { FilterPanel, formParams } from "@/components/catalog/filter-panel";
import { ProductImage } from "@/components/catalog/product-image";
import { OfferRangeTag } from "@/components/pricing/offer-range";
import { SpecSummary } from "@/components/catalog/spec-summary";
import { StatusBadge } from "@/components/compat/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchIcon, XIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import type { CompatibilityStatus } from "@/domain/compatibility/types";
import { CATEGORIES, type CategoryCode } from "@/domain/hardware/categories";
import { activeFilterCount, parseFilterParams, specSortOptions } from "@/domain/hardware/filters";
import type { CurrencyCode } from "@/domain/pricing/money";
import type { CandidateListResponse, Jsonify } from "@/lib/contracts";
import { cn } from "@/lib/cn";
import { ApiError, searchCandidates } from "./api-client";

type Response = Jsonify<CandidateListResponse>;
type Item = Response["items"][number];

export interface PickerRequest {
  readonly category: CategoryCode;
  /** Index of the draft item being replaced, if any. */
  readonly replaceIndex?: number;
}

export interface PickerBuildItem {
  readonly category: CategoryCode;
  readonly productId: string;
  readonly quantity: number;
}

const PAGE_SIZE = 20;
const DEBOUNCE_MS = 400;

const BASE_SORTS = [
  { value: "relevance", label: "Relevance" },
  { value: "name", label: "Name" },
  { value: "newest", label: "Newest" },
  { value: "completeness", label: "Most complete data" },
];

interface ResultState {
  readonly key: string;
  readonly page: number;
  readonly response: Response;
  readonly items: readonly Item[];
}

function CompatibilityLine({ item, hasOtherParts }: { item: Item; hasOtherParts: boolean }) {
  const { status, reason } = item.compatibility;
  if (!hasOtherParts) return null;
  if (status === null)
    return <span className="text-xs text-fg-subtle">Nothing to check against yet</span>;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      <StatusBadge status={status as CompatibilityStatus} short />
      {reason ? <span className="min-w-0 truncate text-xs text-fg-muted">{reason}</span> : null}
    </span>
  );
}

/**
 * Component picker (native <dialog>: focus trap, Escape and inert background from the platform).
 * Uses the catalog's filters and checks every candidate against the rest of the build.
 */
export function ComponentPicker({
  request,
  currency,
  region,
  buildItems,
  onSelect,
  onClose,
}: {
  request: PickerRequest | null;
  currency: CurrencyCode;
  /** Country whose shop prices are shown. */
  region: string;
  buildItems: readonly PickerBuildItem[];
  onSelect: (item: Item, request: PickerRequest) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const filterFormRef = useRef<HTMLFormElement>(null);
  const debounce = useRef<number | undefined>(undefined);
  const titleId = useId();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("relevance");
  const [quality, setQuality] = useState("any");
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [filters, setFilters] = useState<[string, string][]>([]);
  const [panelKey, setPanelKey] = useState(0);
  const [page, setPage] = useState({ key: "", value: 1 });
  const [result, setResult] = useState<ResultState | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const category = request?.category;
  const otherParts = buildItems.filter((_, index) => index !== request?.replaceIndex);
  const hasOtherParts = category
    ? otherParts.some(
        (item) => !(CATEGORIES[category].slot.maxItems === 1 && item.category === category),
      )
    : false;
  const queryKey = category
    ? JSON.stringify([
        category,
        request?.replaceIndex,
        query,
        sort,
        quality,
        onlyCompatible,
        filters,
        currency,
        region,
        buildItems,
      ])
    : null;
  const currentPage = page.key === queryKey ? page.value : 1;
  const selection = useMemo(
    () => (category ? parseFilterParams(category, filters) : {}),
    [category, filters],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (request && !dialog.open) dialog.showModal();
    if (!request && dialog.open) dialog.close();
  }, [request]);

  useEffect(() => () => window.clearTimeout(debounce.current), []);

  useEffect(() => {
    if (!category || !queryKey) return;
    const controller = new AbortController();
    const requestedPage = currentPage;
    const timer = window.setTimeout(async () => {
      try {
        const response = await searchCandidates(
          {
            items: buildItems,
            category,
            replaceIndex: request?.replaceIndex,
            q: query.trim() || undefined,
            sort,
            quality,
            filters,
            onlyCompatible,
            page: requestedPage,
            pageSize: PAGE_SIZE,
            currency,
            region,
          },
          controller.signal,
        );
        setResult((previous) => ({
          key: queryKey,
          page: requestedPage,
          response,
          items:
            requestedPage > 1 && previous?.key === queryKey
              ? [...previous.items, ...response.items]
              : response.items,
        }));
        setError(null);
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError({
          key: queryKey,
          message:
            caught instanceof ApiError
              ? caught.message
              : "Could not load parts. Check your connection and try again.",
        });
      }
    }, 120);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    buildItems,
    category,
    currency,
    region,
    currentPage,
    filters,
    onlyCompatible,
    quality,
    query,
    queryKey,
    request?.replaceIndex,
    sort,
  ]);

  const label = category ? CATEGORIES[category].label : "";
  const fresh = result?.key === queryKey ? result : null;
  const loading = !fresh || fresh.page !== currentPage;
  const facets = (fresh ?? result)?.response.facets ?? [];
  const items = fresh?.items ?? [];
  const response = fresh?.response;
  const filterCount = activeFilterCount(selection) + (quality !== "any" ? 1 : 0);

  const readFilters = () => {
    const form = filterFormRef.current;
    if (!form) return;
    setFilters(formParams(form).filter(([key]) => key.startsWith("f.")));
  };

  const resetFilters = () => {
    window.clearTimeout(debounce.current);
    setFilters([]);
    setQuality("any");
    setPanelKey((key) => key + 1);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        window.clearTimeout(debounce.current);
        setText("");
        setQuery("");
        setSort("relevance");
        setQuality("any");
        setFilters([]);
        setPanelKey((key) => key + 1);
        setResult(null);
        setError(null);
        setFiltersOpen(false);
        onClose();
      }}
      className="m-auto h-[min(860px,94dvh)] w-[min(1160px,96vw)] rounded-2xl border border-border bg-surface p-0 text-fg shadow-md backdrop:bg-transparent max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:border-0"
    >
      {request && category ? (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold">
                {request.replaceIndex !== undefined ? "Replace" : "Choose"} {label}
              </h2>
              <p className="text-xs text-fg-muted">
                {hasOtherParts
                  ? "Each part is checked against the rest of your build."
                  : "Add other parts first and this list will show which ones fit."}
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

          <div className="flex flex-wrap items-end gap-2 border-b border-border px-5 py-3">
            <label className="relative min-w-48 flex-1">
              <span className="sr-only">Search {label}</span>
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
              <input
                autoFocus
                type="search"
                value={text}
                onChange={(event) => {
                  const value = event.target.value;
                  setText(value);
                  window.clearTimeout(debounce.current);
                  debounce.current = window.setTimeout(() => setQuery(value), DEBOUNCE_MS);
                }}
                placeholder="Search by name, model or line…"
                className="h-9 w-full rounded-lg border border-border-strong bg-bg pr-3 pl-9 text-sm placeholder:text-fg-subtle"
              />
            </label>
            <label className="flex items-center gap-1.5 text-sm">
              <span className="text-fg-muted">Sort</span>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                className="h-9 max-w-52 rounded-lg border border-border-strong bg-bg px-2 text-sm"
              >
                {BASE_SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
                <optgroup label="By specification">
                  {specSortOptions(category).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            {hasOtherParts ? (
              <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong px-2.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                <input
                  type="checkbox"
                  checked={onlyCompatible}
                  onChange={(event) => setOnlyCompatible(event.target.checked)}
                  className="size-4 accent-[var(--accent)]"
                />
                Hide incompatible
                {response && response.hiddenIncompatible > 0 ? (
                  <span className="font-mono text-xs text-fg-subtle tabular">
                    ({response.hiddenIncompatible})
                  </span>
                ) : null}
              </label>
            ) : null}
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              className="inline-flex h-9 items-center rounded-lg border border-border-strong px-3 text-sm font-medium lg:hidden"
            >
              Filters{filterCount > 0 ? ` (${filterCount})` : ""}
            </button>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]">
            <aside
              aria-label="Filters"
              className={cn(
                "min-h-0 overflow-y-auto border-border px-5 py-3 lg:block lg:border-r",
                filtersOpen ? "block max-h-[45dvh] border-b lg:max-h-none lg:border-b-0" : "hidden",
              )}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wide text-fg-muted uppercase">
                  Filters
                </h3>
                {filterCount > 0 ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Clear all
                  </button>
                ) : null}
              </div>
              <label className="mt-2 flex flex-col gap-1 text-xs font-medium text-fg-muted">
                Data quality
                <select
                  value={quality}
                  onChange={(event) => setQuality(event.target.value)}
                  className="h-8 rounded-md border border-border-strong bg-bg px-2 text-sm text-fg"
                >
                  <option value="any">All products</option>
                  <option value="complete">Complete specifications only</option>
                  <option value="verified">Verified data only</option>
                </select>
              </label>
              <form
                key={panelKey}
                ref={filterFormRef}
                onSubmit={(event) => event.preventDefault()}
                onChange={(event) => {
                  window.clearTimeout(debounce.current);
                  const target: EventTarget = event.target;
                  if (target instanceof HTMLInputElement && target.type === "number") {
                    debounce.current = window.setTimeout(readFilters, DEBOUNCE_MS);
                  } else {
                    readFilters();
                  }
                }}
              >
                {facets.length > 0 ? (
                  <FilterPanel facets={facets} selection={selection} className="mt-2" />
                ) : (
                  <div className="mt-3 space-y-2" aria-hidden>
                    {Array.from({ length: 6 }, (_, index) => (
                      <Skeleton key={index} className="h-6 w-full" />
                    ))}
                  </div>
                )}
              </form>
            </aside>

            <div className="min-h-0 overflow-y-auto px-5 py-3">
              {error?.key === queryKey ? (
                <p role="alert" className="rounded-lg bg-bad-soft p-3 text-sm text-bad">
                  {error.message}
                </p>
              ) : loading && items.length === 0 ? (
                <div className="space-y-2" aria-label="Loading parts">
                  {Array.from({ length: 6 }, (_, index) => (
                    <Skeleton key={index} className="h-20 w-full" />
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="py-10 text-center text-sm text-fg-muted">
                  <p>
                    No {label} matches these filters
                    {onlyCompatible && hasOtherParts ? " and fits your build" : ""}.
                  </p>
                  {response && response.hiddenIncompatible > 0 ? (
                    <button
                      type="button"
                      onClick={() => setOnlyCompatible(false)}
                      className="mt-2 font-medium text-accent hover:underline"
                    >
                      Show {response.hiddenIncompatible} incompatible part
                      {response.hiddenIncompatible === 1 ? "" : "s"}
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  <p className="mb-2 text-xs text-fg-subtle" aria-live="polite">
                    {response?.total ?? 0} result{response?.total === 1 ? "" : "s"}
                    {response && response.hiddenIncompatible > 0
                      ? ` · ${response.hiddenIncompatible} incompatible hidden`
                      : ""}
                    {response?.truncated
                      ? " · only the first 400 matches were checked; narrow your search to check more"
                      : ""}
                  </p>
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li
                        key={item.id}
                        className={cn(
                          "flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center",
                          item.compatibility.status === "incompatible" && "bg-bad-soft/40",
                        )}
                      >
                        <ProductImage
                          src={item.imageUrl}
                          alt=""
                          size="xs"
                          className="hidden sm:flex"
                        />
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
                            <SpecSummary category={item.category} specs={item.specs} limit={5} />
                          </div>
                          <div className="mt-1.5">
                            <CompatibilityLine item={item} hasOtherParts={hasOtherParts} />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-4 sm:justify-end">
                          <DataQualityMeter
                            completeness={item.completeness}
                            verifiedShare={item.verifiedShare}
                          />
                          <div className="w-24">
                            <OfferRangeTag offers={item.offers} fallback={item.price} />
                          </div>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => onSelect(item, request)}
                          >
                            Select
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {response && items.length < response.total ? (
                    <div className="mt-3 flex justify-center">
                      <Button
                        onClick={() => setPage({ key: queryKey ?? "", value: currentPage + 1 })}
                        disabled={loading}
                      >
                        {loading ? "Loading…" : `Load more (${response.total - items.length} left)`}
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
