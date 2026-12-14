import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { type CSSProperties, Suspense } from "react";
import { DataQualityMeter } from "@/components/catalog/data-quality";
import { ProductImage } from "@/components/catalog/product-image";
import { OfferRangeTag } from "@/components/pricing/offer-range";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { XIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORIES } from "@/domain/hardware/categories";
import { CURRENCY_CODES, CurrencyCodeSchema } from "@/domain/pricing/money";
import { compareProductsBySlug } from "@/server/catalog/compare-service";
import { userRegion } from "@/server/pricing/user-region";
import { getDb } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Compare components",
  description: "Side-by-side specification comparison with provenance and differences highlighted.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function compareUrl(slugs: readonly string[], onlyDifferences: boolean, currency?: string): string {
  const params = new URLSearchParams();
  for (const slug of slugs) params.append("p", slug);
  if (onlyDifferences) params.set("diff", "1");
  if (currency) params.set("currency", currency);
  return `/compare?${params.toString()}`;
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border-strong p-10 text-center">
      <p className="font-medium">{message}</p>
      <p className="mt-1 text-sm text-fg-muted">
        Use <span className="font-medium text-fg">Compare</span> on catalog listings or product
        pages to pick 2–4 products from the same category.
      </p>
      <Link href="/components" className={buttonClass("primary", "md", "mt-4")}>
        Browse components
      </Link>
    </div>
  );
}

async function ComparisonTable({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  await connection();
  const slugs = (Array.isArray(raw.p) ? raw.p : raw.p ? [raw.p] : []).filter(Boolean);
  const onlyDifferences = raw.diff === "1";
  if (slugs.length < 2) return <EmptyState message="Pick at least two products to compare." />;

  const region = await userRegion();
  const currencyParam = CurrencyCodeSchema.safeParse(raw.currency);
  const currency = currencyParam.success ? currencyParam.data : region.currency;
  const currencyArg = currency === region.currency ? undefined : currency;
  let result;
  try {
    result = await compareProductsBySlug(await getDb(), slugs, {
      currency,
      region: region.code,
    });
  } catch (error) {
    if (error instanceof AppError && error.status < 500)
      return <EmptyState message={error.message} />;
    throw error;
  }
  const { products, comparison } = result;
  const category = CATEGORIES[comparison.category];
  const rows = onlyDifferences ? comparison.rows.filter((row) => row.differs) : comparison.rows;
  // State the most common verification state once; flag only cells that differ from it.
  const tally = new Map<string, number>();
  for (const row of comparison.rows) {
    for (const cell of row.cells)
      if (cell) tally.set(cell.verification, (tally.get(cell.verification) ?? 0) + 1);
  }
  const dominant = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "verified";
  // Phones: each specification label sits on its own line above the values, so two or three
  // products fit side by side; wider screens keep a label column.
  const columns = { "--cols": products.length } as CSSProperties;
  const rowGrid =
    "grid grid-cols-[repeat(var(--cols),minmax(7rem,1fr))] sm:grid-cols-[minmax(9rem,14rem)_repeat(var(--cols),minmax(11rem,1fr))]";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted">
          Comparing {products.length} {category.pluralLabel.toLowerCase()} ·{" "}
          {comparison.differingRows} of {comparison.rows.length} specifications differ
        </p>
        <nav className="flex items-center gap-1 text-xs" aria-label="Price currency">
          <span className="text-fg-muted">Prices in</span>
          {CURRENCY_CODES.map((code) => (
            <Link
              key={code}
              href={compareUrl(slugs, onlyDifferences, code === region.currency ? undefined : code)}
              aria-current={code === currency ? "true" : undefined}
              className={cn(
                "rounded px-1.5 py-0.5 font-medium pointer-coarse:px-2.5 pointer-coarse:py-2",
                code === currency ? "bg-accent-soft text-accent" : "text-fg-muted hover:text-fg",
              )}
            >
              {code}
            </Link>
          ))}
        </nav>
        <div className="flex gap-2" role="group" aria-label="Rows to show">
          <Link
            href={compareUrl(slugs, false, currencyArg)}
            aria-current={!onlyDifferences ? "true" : undefined}
            className={buttonClass(onlyDifferences ? "ghost" : "secondary", "sm")}
          >
            All specifications
          </Link>
          <Link
            href={compareUrl(slugs, true, currencyArg)}
            aria-current={onlyDifferences ? "true" : undefined}
            className={buttonClass(onlyDifferences ? "secondary" : "ghost", "sm")}
          >
            Only differences
          </Link>
        </div>
      </div>

      {dominant !== "verified" ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-muted">
          <Badge tone="attention">{dominant}</Badge>
          {tally.size === 1 ? "Every value below is " : "Values are "}
          {dominant} unless marked otherwise. See each product page for sources.
        </p>
      ) : null}
      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-surface shadow-sm">
        <div
          role="table"
          aria-label={`Comparison of ${products.map((product) => product.name).join(", ")}`}
          className="min-w-max max-sm:min-w-[calc(var(--cols)*7rem)]"
          style={columns}
        >
          <div role="row" className={cn(rowGrid, "border-b border-border bg-surface-2")}>
            <div
              role="columnheader"
              className="col-span-full bg-surface-2 px-3 pt-3 text-xs font-semibold text-fg-muted uppercase sm:sticky sm:left-0 sm:col-span-1 sm:p-3"
            >
              {category.label}
            </div>
            {products.map((product, index) => (
              <div
                role="columnheader"
                key={product.id}
                className={cn(
                  "flex flex-col gap-2 border-l border-border p-3",
                  index === 0 && "max-sm:border-l-0",
                )}
              >
                <ProductImage src={product.imageUrl} alt="" size="md" className="max-sm:size-16" />
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/products/${product.slug}`}
                    className="text-sm font-semibold hover:text-accent"
                  >
                    <span className="block text-xs font-medium text-fg-muted">
                      {product.manufacturer.name}
                    </span>
                    {product.name}
                  </Link>
                  {products.length > 2 ? (
                    <Link
                      href={compareUrl(
                        slugs.filter((slug) => slug !== product.slug),
                        onlyDifferences,
                        currencyArg,
                      )}
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded text-fg-muted hover:bg-surface-3 hover:text-fg pointer-coarse:size-9"
                      aria-label={`Remove ${product.name} from comparison`}
                    >
                      <XIcon className="size-3.5" />
                    </Link>
                  ) : null}
                </div>
                <OfferRangeTag offers={product.offers} fallback={product.price} align="start" />
                <DataQualityMeter
                  completeness={product.completeness}
                  verifiedShare={product.verifiedShare}
                />
                <Link
                  href={`/builder?add=${product.category}:${product.id}`}
                  className={buttonClass("secondary", "sm", "self-start max-sm:self-stretch")}
                >
                  Add to build
                </Link>
              </div>
            ))}
          </div>
          {rows.length === 0 ? (
            <p className="p-6 text-sm text-fg-muted">
              These products share every known specification.
            </p>
          ) : (
            rows.map((row) => (
              <div
                role="row"
                key={row.key}
                className={cn(
                  rowGrid,
                  "border-b border-border last:border-0",
                  row.differs && "bg-attention-soft/20",
                )}
              >
                <div
                  role="rowheader"
                  className="col-span-full px-3 pt-2.5 text-xs font-medium text-fg-muted sm:sticky sm:left-0 sm:col-span-1 sm:bg-surface sm:p-3 sm:text-sm sm:font-normal"
                >
                  {row.label}
                  {row.better ? (
                    <span className="block text-[11px] text-fg-subtle">
                      {row.better === "higher" ? "Higher is better" : "Lower is better"}
                    </span>
                  ) : null}
                </div>
                {row.cells.map((cell, index) => (
                  <div
                    role="cell"
                    key={index}
                    className={cn(
                      "border-l border-border px-3 pt-1 pb-2.5 text-sm sm:p-3",
                      index === 0 && "max-sm:border-l-0",
                      row.best.includes(index) && "bg-ok-soft",
                    )}
                  >
                    {cell ? (
                      <>
                        <span className="font-mono text-fg tabular">{cell.display}</span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {row.best.includes(index) ? <Badge tone="ok">Best</Badge> : null}
                          {cell.verification !== dominant ? (
                            <Badge
                              tone={cell.verification === "disputed" ? "bad" : "attention"}
                              className="text-[11px]"
                            >
                              {cell.verification}
                            </Badge>
                          ) : null}
                        </span>
                      </>
                    ) : (
                      <span className="text-fg-subtle italic">unknown</span>
                    )}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-fg-muted">
        &ldquo;Best&rdquo; is only marked where a higher or lower value is objectively better (for
        example more VRAM or lower CAS latency), and never for unknown values. Unverified values are
        flagged.{" "}
        <Link
          href={`/components/${category.slug}`}
          className="font-medium text-accent hover:underline"
        >
          Add more {category.pluralLabel.toLowerCase()}
        </Link>
      </p>
    </>
  );
}

export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Compare components</h1>
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-[480px] w-full rounded-xl" />}>
          <ComparisonTable searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
