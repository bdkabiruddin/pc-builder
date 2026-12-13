import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DataQualityMeter } from "@/components/catalog/data-quality";
import { PriceTag } from "@/components/catalog/price-tag";
import { SpecSummary } from "@/components/catalog/spec-summary";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { SearchIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CATEGORY_LIST,
  categoryBySlug,
  type CategoryDefinition,
} from "@/domain/hardware/categories";
import { CURRENCY_CODES, CurrencyCodeSchema } from "@/domain/pricing/money";
import { listProductsWithPrices } from "@/server/catalog/listing-service";
import { listManufacturerFacets, ProductListQuery, SORT_OPTIONS } from "@/server/catalog/queries";
import { env } from "@/server/config/env";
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

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function Results({
  category,
  searchParams,
}: {
  category: CategoryDefinition;
  searchParams: SearchParams;
}) {
  const raw = await searchParams;
  await connection(); // prices depend on the current time: render per request
  const parsed = ProductListQuery.safeParse({
    category: category.code,
    q: first(raw.q) || undefined,
    manufacturer: first(raw.manufacturer) || undefined,
    sort: first(raw.sort) || undefined,
    page: first(raw.page) || undefined,
    pageSize: 24,
  });
  const query = parsed.success ? parsed.data : ProductListQuery.parse({ category: category.code });
  const config = env();
  const currencyParam = CurrencyCodeSchema.safeParse(first(raw.currency));
  const currency = currencyParam.success ? currencyParam.data : config.DEFAULT_CURRENCY;
  const db = await getDb();
  const [result, manufacturers] = await Promise.all([
    listProductsWithPrices(db, query, { currency, region: config.DEFAULT_REGION }),
    listManufacturerFacets(db, category.code),
  ]);
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const linkFor = (page: number) => {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    if (query.manufacturer) params.set("manufacturer", query.manufacturer);
    if (query.sort !== "relevance") params.set("sort", query.sort);
    if (currency !== config.DEFAULT_CURRENCY) params.set("currency", currency);
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();
    return `/components/${category.slug}${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-3 shadow-sm"
        role="search"
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-medium text-fg-muted">
          Search
          <span className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
            <input
              type="search"
              name="q"
              defaultValue={query.q ?? ""}
              placeholder={`Search ${category.pluralLabel.toLowerCase()}…`}
              className="h-9 w-full rounded-lg border border-border-strong bg-bg pr-3 pl-8 text-sm text-fg placeholder:text-fg-subtle"
            />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
          Manufacturer
          <select
            name="manufacturer"
            defaultValue={query.manufacturer ?? ""}
            className="h-9 rounded-lg border border-border-strong bg-bg px-2 text-sm text-fg"
          >
            <option value="">All</option>
            {manufacturers.map((manufacturer) => (
              <option key={manufacturer.slug} value={manufacturer.slug}>
                {manufacturer.name} ({manufacturer.productCount})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
          Sort
          <select
            name="sort"
            defaultValue={query.sort}
            className="h-9 rounded-lg border border-border-strong bg-bg px-2 text-sm text-fg"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {SORT_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-fg-muted">
          Prices in
          <select
            name="currency"
            defaultValue={currency}
            className="h-9 rounded-lg border border-border-strong bg-bg px-2 text-sm text-fg"
          >
            {CURRENCY_CODES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonClass("primary", "md")}>
          Apply
        </button>
      </form>

      <p className="mt-4 text-sm text-fg-muted" aria-live="polite">
        {result.total} {result.total === 1 ? "product" : "products"}
        {query.q ? ` matching "${query.q}"` : ""}
      </p>

      {result.items.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-border-strong p-10 text-center">
          <p className="font-medium">No products found</p>
          <p className="mt-1 text-sm text-fg-muted">
            Try a different search term or clear the filters.
          </p>
          <Link
            href={`/components/${category.slug}`}
            className="mt-4 inline-block text-sm font-medium text-accent hover:underline"
          >
            Clear filters
          </Link>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          {result.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 p-4 transition-colors hover:bg-surface-2 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/products/${item.slug}`} className="font-semibold hover:text-accent">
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
              <div className="flex items-center justify-between gap-6 sm:justify-end">
                <DataQualityMeter
                  completeness={item.completeness}
                  verifiedShare={item.verifiedShare}
                />
                <div className="w-28 text-right">
                  <PriceTag price={item.price} />
                </div>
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
            <Link href={linkFor(query.page - 1)} className={buttonClass("secondary", "sm")}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-fg-muted">
            Page {query.page} of {pages}
          </span>
          {query.page < pages ? (
            <Link href={linkFor(query.page + 1)} className={buttonClass("secondary", "sm")}>
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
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
          <Results category={category} searchParams={searchParams} />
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
