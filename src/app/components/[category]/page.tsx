import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  CatalogForm,
  FilterSidebar,
  FiltersToggle,
  PendingIndicator,
} from "@/components/catalog/catalog-form";
import { DataQualityMeter } from "@/components/catalog/data-quality";
import { FilterPanel } from "@/components/catalog/filter-panel";
import { ProductImage } from "@/components/catalog/product-image";
import { OfferRangeTag } from "@/components/pricing/offer-range";
import { SpecSummary } from "@/components/catalog/spec-summary";
import { CompareButton } from "@/components/compare/compare-button";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { SearchIcon, XIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CATEGORY_LIST,
  categoryBySlug,
  type CategoryDefinition,
} from "@/domain/hardware/categories";
import {
  activeFilterCount,
  type FacetResult,
  parseFilterParams,
  specSortOptions,
} from "@/domain/hardware/filters";
import { CURRENCY_CODES, CurrencyCodeSchema } from "@/domain/pricing/money";
import { listProductsWithPrices } from "@/server/catalog/listing-service";
import {
  listManufacturerFacets,
  ProductListQuery,
  QUALITY_OPTIONS,
  SORT_OPTIONS,
} from "@/server/catalog/queries";
import { userRegion } from "@/server/pricing/user-region";
import { getDb } from "@/server/db";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function generateStaticParams() {
  return CATEGORY_LIST.map((category) => ({ category: category.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/components/[category]">): Promise<Metadata> {
  const category = categoryBySlug((await params).category);
  return { title: category ? category.pluralLabel : "Not found" };
}

const SORT_LABELS: Record<(typeof SORT_OPTIONS)[number], string> = {
  relevance: "Relevance",
  name: "Name",
  newest: "Newest",
  completeness: "Most complete data",
};

const QUALITY_LABELS: Record<(typeof QUALITY_OPTIONS)[number], string> = {
  any: "All products",
  complete: "Complete specifications only",
  verified: "Verified data only",
};

function toEntries(raw: Record<string, string | string[] | undefined>): [string, string][] {
  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) entries.push([key, item]);
  }
  return entries;
}

function hrefWith(path: string, entries: readonly [string, string][]): string {
  const params = new URLSearchParams();
  for (const [key, value] of entries) if (value !== "") params.append(key, value);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

function chipLabel(facet: FacetResult): string {
  if (facet.kind === "range" && facet.selectedRange) {
    const unit = facet.unit ? ` ${facet.unit}` : "";
    const { min, max } = facet.selectedRange;
    if (min !== undefined && max !== undefined) return `${facet.label}: ${min}–${max}${unit}`;
    if (min !== undefined) return `${facet.label} ≥ ${min}${unit}`;
    return `${facet.label} ≤ ${max}${unit}`;
  }
  const chosen = facet.options.filter((option) => option.selected).map((option) => option.label);
  return `${facet.label}: ${chosen.join(" or ")}`;
}

async function Listing({
  category,
  searchParams,
}: {
  category: CategoryDefinition;
  searchParams: SearchParams;
}) {
  const entries = toEntries(await searchParams);
  await connection(); // prices depend on the current time: render per request
  const get = (key: string) => entries.find(([name]) => name === key)?.[1] || undefined;
  const parsed = ProductListQuery.safeParse({
    category: category.code,
    q: get("q"),
    manufacturer: get("manufacturer"),
    sort: get("sort"),
    quality: get("quality"),
    page: get("page"),
    pageSize: 24,
  });
  const query = parsed.success ? parsed.data : ProductListQuery.parse({ category: category.code });
  const filters = parseFilterParams(category.code, entries);
  const region = await userRegion();
  const currencyParam = CurrencyCodeSchema.safeParse(get("currency"));
  const currency = currencyParam.success ? currencyParam.data : region.currency;
  const db = await getDb();
  const [result, manufacturers] = await Promise.all([
    listProductsWithPrices(db, query, { currency, region: region.code }, { filters, facets: true }),
    listManufacturerFacets(db, category.code),
  ]);

  const path = `/components/${category.slug}`;
  const withoutPage = entries.filter(([key]) => key !== "page");
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const facets = result.facets ?? [];
  const active = facets.filter((facet) => facet.active);
  const filterCount =
    activeFilterCount(filters) + (query.manufacturer ? 1 : 0) + (query.quality !== "any" ? 1 : 0);
  const sortOptions = specSortOptions(category.code);
  const resetKey = new URLSearchParams(entries).toString();

  return (
    <CatalogForm
      action={path}
      resetKey={resetKey}
      defaults={{ sort: "relevance", quality: "any", currency: region.currency }}
      className="grid grid-cols-1 gap-6 lg:grid-cols-[272px_minmax(0,1fr)]"
    >
      <FilterSidebar
        className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto lg:pr-1"
        contentClassName="space-y-4"
        resultCount={result.total}
      >
        <label
          className="flex flex-col gap-1 text-xs font-medium text-fg-muted"
          htmlFor="catalog-q"
        >
          Search
          <span className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
            <input
              id="catalog-q"
              type="search"
              name="q"
              defaultValue={query.q ?? ""}
              placeholder={`Search ${category.pluralLabel.toLowerCase()}…`}
              className="h-9 w-full rounded-lg border border-border-strong bg-bg pr-3 pl-8 text-sm text-fg placeholder:text-fg-subtle"
            />
          </span>
        </label>
        <label
          className="flex flex-col gap-1 text-xs font-medium text-fg-muted"
          htmlFor="catalog-manufacturer"
        >
          Manufacturer
          <select
            id="catalog-manufacturer"
            name="manufacturer"
            defaultValue={query.manufacturer ?? ""}
            className="h-9 rounded-lg border border-border-strong bg-bg px-2 text-sm text-fg"
          >
            <option value="">All manufacturers</option>
            {manufacturers.map((manufacturer) => (
              <option key={manufacturer.slug} value={manufacturer.slug}>
                {manufacturer.name} ({manufacturer.productCount})
              </option>
            ))}
          </select>
        </label>
        <label
          className="flex flex-col gap-1 text-xs font-medium text-fg-muted"
          htmlFor="catalog-quality"
        >
          Data quality
          <select
            id="catalog-quality"
            name="quality"
            defaultValue={query.quality}
            className="h-9 rounded-lg border border-border-strong bg-bg px-2 text-sm text-fg"
          >
            {QUALITY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {QUALITY_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wide text-fg-muted uppercase">
              Specifications
            </h2>
            {filterCount > 0 ? (
              <Link href={path} className="text-xs font-medium text-accent hover:underline">
                Clear all
              </Link>
            ) : null}
          </div>
          <FilterPanel facets={facets} selection={filters} className="mt-1" />
        </div>
      </FilterSidebar>

      <div className="min-w-0">
        <div className="flex flex-wrap items-end gap-3">
          <p className="mr-auto text-sm text-fg-muted" aria-live="polite">
            <span className="font-semibold text-fg">{result.total}</span>{" "}
            {result.total === 1 ? "product" : "products"}
            {query.q ? ` matching "${query.q}"` : ""} <PendingIndicator />
          </p>
          <FiltersToggle activeCount={filterCount} />
          {/* Phones: sort, currency and Apply share one row. */}
          <div className="flex w-full items-end gap-2 sm:w-auto sm:gap-3">
            <label
              className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-fg-muted sm:flex-none"
              htmlFor="catalog-sort"
            >
              Sort by
              <select
                id="catalog-sort"
                name="sort"
                defaultValue={query.sort}
                className="h-9 w-full rounded-lg border border-border-strong bg-bg px-2 text-sm text-fg pointer-coarse:h-11 sm:max-w-64"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {SORT_LABELS[option]}
                  </option>
                ))}
                <optgroup label="By specification">
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label
              className="flex flex-col gap-1 text-xs font-medium text-fg-muted"
              htmlFor="catalog-currency"
            >
              Prices in
              <select
                id="catalog-currency"
                name="currency"
                defaultValue={currency}
                className="h-9 rounded-lg border border-border-strong bg-bg px-2 text-sm text-fg pointer-coarse:h-11"
              >
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonClass("secondary", "md")}>
              Apply
            </button>
          </div>
        </div>

        {active.length > 0 || query.manufacturer || query.quality !== "any" ? (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Active filters">
            {query.manufacturer ? (
              <li>
                <Link
                  href={hrefWith(
                    path,
                    withoutPage.filter(([key]) => key !== "manufacturer"),
                  )}
                  className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-xs font-medium text-accent hover:underline"
                  aria-label={`Remove filter manufacturer ${query.manufacturer}`}
                >
                  Manufacturer:{" "}
                  {manufacturers.find((m) => m.slug === query.manufacturer)?.name ??
                    query.manufacturer}
                  <XIcon className="size-3" />
                </Link>
              </li>
            ) : null}
            {query.quality !== "any" ? (
              <li>
                <Link
                  href={hrefWith(
                    path,
                    withoutPage.filter(([key]) => key !== "quality"),
                  )}
                  className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-xs font-medium text-accent hover:underline"
                  aria-label="Remove data quality filter"
                >
                  {QUALITY_LABELS[query.quality]}
                  <XIcon className="size-3" />
                </Link>
              </li>
            ) : null}
            {active.map((facet) => (
              <li key={facet.id}>
                <Link
                  href={hrefWith(
                    path,
                    withoutPage.filter(
                      ([key]) =>
                        !(
                          key === `f.${facet.id}` ||
                          key === `f.${facet.id}.min` ||
                          key === `f.${facet.id}.max`
                        ),
                    ),
                  )}
                  className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-xs font-medium text-accent hover:underline"
                  aria-label={`Remove filter ${chipLabel(facet)}`}
                >
                  {chipLabel(facet)}
                  <XIcon className="size-3" />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {result.items.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-border-strong p-10 text-center">
            <p className="font-medium">No products match these filters</p>
            <p className="mt-1 text-sm text-fg-muted">
              Products whose specification is unknown are excluded by specification filters. Try
              widening a range or removing a filter.
            </p>
            <Link
              href={path}
              className="mt-4 inline-block text-sm font-medium text-accent hover:underline"
            >
              Clear all filters
            </Link>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {result.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-3 p-4 transition-colors hover:bg-surface-2 xl:flex-row xl:items-center"
              >
                <div className="flex min-w-0 flex-1 gap-3">
                  <ProductImage src={item.imageUrl} alt="" size="sm" className="hidden sm:flex" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/products/${item.slug}`}
                        className="font-semibold hover:text-accent"
                      >
                        <span className="text-fg-muted">{item.manufacturer.name}</span> {item.name}
                      </Link>
                      {item.lifecycle !== "active" ? (
                        <Badge>{item.lifecycle.replace(/_/g, " ")}</Badge>
                      ) : null}
                      {item.verifiedShare === 0 ? (
                        <Badge tone="attention">Unverified data</Badge>
                      ) : null}
                    </div>
                    <div className="mt-1.5">
                      <SpecSummary category={item.category} specs={item.specs} />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 xl:justify-end">
                  <DataQualityMeter
                    completeness={item.completeness}
                    verifiedShare={item.verifiedShare}
                  />
                  <div className="w-28 text-right">
                    <OfferRangeTag offers={item.offers} fallback={item.price} />
                  </div>
                  <CompareButton
                    category={item.category}
                    item={{
                      slug: item.slug,
                      name: item.name,
                      manufacturer: item.manufacturer.name,
                    }}
                  />
                  <Link
                    href={`/builder?add=${item.category}:${item.id}`}
                    className={buttonClass("secondary", "sm")}
                  >
                    Add to build
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 ? (
          <nav aria-label="Pagination" className="mt-6 flex items-center justify-between text-sm">
            {query.page > 1 ? (
              <Link
                href={hrefWith(path, [...withoutPage, ["page", String(query.page - 1)]])}
                className={buttonClass("secondary", "sm")}
              >
                Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="text-fg-muted">
              Page {query.page} of {pages}
            </span>
            {query.page < pages ? (
              <Link
                href={hrefWith(path, [...withoutPage, ["page", String(query.page + 1)]])}
                className={buttonClass("secondary", "sm")}
              >
                Next
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </div>
    </CatalogForm>
  );
}

async function CategoryContent({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: SearchParams;
}) {
  const category = categoryBySlug((await params).category);
  if (!category) notFound();
  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-fg-muted">
        <Link href="/components" className="hover:text-fg">
          Components
        </Link>{" "}
        / <span className="text-fg">{category.pluralLabel}</span>
      </nav>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{category.pluralLabel}</h1>
      <p className="mt-1 text-fg-muted">{category.description}</p>
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-[480px] w-full rounded-xl" />}>
          <Listing category={category} searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

export default function CategoryPage({
  params,
  searchParams,
}: PageProps<"/components/[category]">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-[480px] w-full rounded-xl" />
          </div>
        }
      >
        <CategoryContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
