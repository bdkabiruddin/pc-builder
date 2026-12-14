import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DataQualityMeter } from "@/components/catalog/data-quality";
import { ProductImage } from "@/components/catalog/product-image";
import { priceKindLabel } from "@/components/catalog/price-tag";
import { StockBadge } from "@/components/pricing/stock-badge";
import { ConfidenceBadge, sourceLabel, VerificationBadge } from "@/components/compat/provenance";
import { Badge } from "@/components/ui/badge";
import { CompareButton } from "@/components/compare/compare-button";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ExternalIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { getAttribute } from "@/domain/hardware/attributes";
import { CATEGORIES, type CategoryCode } from "@/domain/hardware/categories";
import { formatSpecValue } from "@/domain/hardware/format";
import { timeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/domain/pricing/money";
import { isInStock, rankOffer, sortOffers, summarizeOffers } from "@/domain/pricing/store-pricing";
import { pendingContributionCount } from "@/server/catalog/contribution-service";
import { getProductBySlug, listSimilarProducts } from "@/server/catalog/queries";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors/app-error";
import { loadCurrentPrices } from "@/server/pricing/queries";
import { loadStoreOffers } from "@/server/pricing/store-offers";
import { userRegion } from "@/server/pricing/user-region";

async function loadProduct(slug: string) {
  if (!/^[a-z0-9-]{1,128}$/.test(slug)) notFound();
  try {
    return await getProductBySlug(await getDb(), slug);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export async function generateMetadata({
  params,
}: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  await connection();
  try {
    const product = await getProductBySlug(await getDb(), slug);
    return { title: `${product.manufacturer.name} ${product.name}` };
  } catch {
    return { title: "Product" };
  }
}

/**
 * Shop prices in the visitor's country (D-022): range, then each shop's current offer, in stock
 * and cheapest first. Shops without a current price are listed too, so "out of stock at X" is
 * visible; a launch MSRP is shown only as a labelled reference.
 */
async function PricesCard({ productId }: { productId: string }) {
  await connection();
  const db = await getDb();
  const region = await userRegion();
  const now = new Date();
  const [stores, usd] = await Promise.all([
    loadStoreOffers(db, [productId], region),
    loadCurrentPrices(db, [productId], "USD"),
  ]);
  const offers = sortOffers((stores.get(productId) ?? []).map((offer) => rankOffer(offer, now)));
  const summary = summarizeOffers(offers);
  const msrp = (usd.get(productId) ?? []).find((offer) => offer.kind === "msrp") ?? null;
  const cheapest = offers.find((offer) => offer.purchasable && isInStock(offer.availability));
  const latestCheck = offers
    .filter((offer) => offer.kind === "scraped")
    .reduce<Date | null>(
      (latest, offer) => (!latest || offer.checkedAt > latest ? offer.checkedAt : latest),
      null,
    );

  return (
    <>
      <CardHeader
        title={`Prices in ${region.name}`}
        description={
          latestCheck
            ? `Read from each shop's page, last checked ${timeAgo(latestCheck, now)}. Confirm on the shop's page before buying.`
            : "Shop prices for the country chosen in the header."
        }
      />
      <div className="space-y-3 p-4">
        {summary.low && summary.high ? (
          <div>
            <p className="text-xl font-semibold tracking-tight tabular">
              {formatMoney(summary.low)}
              {summary.low.amountMinor === summary.high.amountMinor
                ? ""
                : ` – ${formatMoney(summary.high)}`}
            </p>
            <p className="text-sm text-fg-muted">
              {summary.pricedStores} {summary.pricedStores === 1 ? "shop" : "shops"} with a price ·{" "}
              <span className={summary.inStockStores > 0 ? "text-ok" : undefined}>
                {summary.inStockStores} in stock
              </span>
            </p>
          </div>
        ) : null}
        {offers.length > 0 ? (
          <ul
            className="divide-y divide-border rounded-lg border border-border"
            aria-label="Shop offers"
          >
            {offers.map((offer) => (
              <li
                key={offer.retailerSlug}
                className={cn(
                  "flex items-start justify-between gap-3 px-3 py-2.5",
                  !offer.purchasable && "bg-surface-2/60",
                )}
              >
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium">{offer.retailerName}</span>
                    {offer === cheapest && summary.pricedStores > 1 ? (
                      <Badge tone="ok">Lowest</Badge>
                    ) : null}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                    <StockBadge availability={offer.availability} />
                    <span>
                      {offer.kind === "scraped"
                        ? "checked"
                        : priceKindLabel(offer.kind).toLowerCase()}{" "}
                      {timeAgo(offer.checkedAt, now)}
                      {offer.freshness === "stale" ? " · may be out of date" : ""}
                    </span>
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {offer.price ? (
                    <span
                      className={cn(
                        "font-semibold tabular",
                        !offer.purchasable && "text-fg-muted line-through decoration-1",
                      )}
                    >
                      {formatMoney(offer.price)}
                    </span>
                  ) : (
                    <span className="text-sm text-fg-muted italic">No price shown</span>
                  )}
                  {offer.url ? (
                    <a
                      href={offer.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline pointer-coarse:min-h-9"
                    >
                      Visit shop <ExternalIcon className="size-3" />
                      <span className="sr-only">(opens {offer.retailerName} in a new tab)</span>
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-muted">
            No shop in {region.name} lists this product with us yet.{" "}
            <Link href="/shops" className="font-medium text-accent hover:underline">
              See shops in {region.name}
            </Link>
            .
          </p>
        )}
        {msrp ? (
          <div className="flex items-center justify-between gap-4 border-t border-border pt-3">
            <span className="text-sm text-fg-muted">Launch price (US, reference only)</span>
            <span className="text-sm font-medium tabular">{formatMoney(msrp.price)}</span>
          </div>
        ) : null}
      </div>
    </>
  );
}

async function SimilarProducts({
  product,
}: {
  product: {
    id: string;
    slug: string;
    category: CategoryCode;
    productLine: string | null;
    manufacturerSlug: string;
  };
}) {
  await connection();
  const similar = await listSimilarProducts(await getDb(), product, 5);
  if (similar.length === 0) return null;
  const category = CATEGORIES[product.category];
  return (
    <Card>
      <CardHeader
        title="Compare with"
        description={`Side-by-side with other ${category.pluralLabel.toLowerCase()}.`}
      />
      <ul className="divide-y divide-border">
        {similar.map((other) => (
          <li
            key={other.id}
            className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
          >
            <Link href={`/products/${other.slug}`} className="min-w-0 truncate hover:text-accent">
              <span className="text-fg-muted">{other.manufacturer.name}</span> {other.name}
            </Link>
            <Link
              href={`/compare?p=${encodeURIComponent(product.slug)}&p=${encodeURIComponent(other.slug)}`}
              className={buttonClass("secondary", "sm", "shrink-0")}
              aria-label={`Compare with ${other.name}`}
            >
              Compare
            </Link>
          </li>
        ))}
      </ul>
      <div className="border-t border-border px-4 py-2.5 text-xs text-fg-muted">
        Or pick up to four on the{" "}
        <Link
          href={`/components/${category.slug}`}
          className="font-medium text-accent hover:underline"
        >
          {category.pluralLabel} list
        </Link>
        .
      </div>
    </Card>
  );
}

async function ProductContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await connection();
  const product = await loadProduct(slug);
  const category = CATEGORIES[product.category];
  // Most values usually share one provenance; state it once and flag only the exceptions per row.
  const provenanceKey = (spec: (typeof product.provenance)[number]) =>
    `${spec.verification}|${spec.confidence}|${spec.sourceKind ?? ""}|${spec.sourceName ?? ""}`;
  const tally = new Map<string, number>();
  for (const spec of product.provenance)
    tally.set(provenanceKey(spec), (tally.get(provenanceKey(spec)) ?? 0) + 1);
  const dominantKey = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const dominant = product.provenance.find((spec) => provenanceKey(spec) === dominantKey);
  const pending = await pendingContributionCount(await getDb(), product.id);
  const suggestHref = `/products/${product.slug}/suggest`;
  const missingCritical = product.unknownAttributes.filter((key) => getAttribute(key).critical);
  const missingOther = product.unknownAttributes.filter((key) => !getAttribute(key).critical);

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-fg-muted">
        <Link href="/components" className="hover:text-fg">
          Components
        </Link>{" "}
        /{" "}
        <Link href={`/components/${category.slug}`} className="hover:text-fg">
          {category.pluralLabel}
        </Link>
      </nav>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {product.imageUrl ? (
            <figure className="shrink-0">
              <ProductImage
                src={product.imageUrl}
                alt={`${product.manufacturer.name} ${product.name}`}
                size="lg"
              />
              <figcaption className="mt-1 text-xs text-fg-muted">
                Image:{" "}
                {product.manufacturerUrl ? (
                  <a
                    href={product.manufacturerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-fg"
                  >
                    {product.manufacturer.name}
                  </a>
                ) : (
                  product.manufacturer.name
                )}
              </figcaption>
            </figure>
          ) : null}
          <div>
            <p className="text-sm font-medium text-fg-muted">{product.manufacturer.name}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{product.name}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <Badge>{category.label}</Badge>
              {product.productLine ? <Badge>{product.productLine}</Badge> : null}
              {product.lifecycle !== "active" ? (
                <Badge tone="attention">{product.lifecycle.replace(/_/g, " ")}</Badge>
              ) : null}
              {product.releaseDate ? <Badge>Released {product.releaseDate}</Badge> : null}
              {product.modelNumber ? (
                <Badge className="font-mono">{product.modelNumber}</Badge>
              ) : null}
            </div>
            {product.manufacturerUrl ? (
              <a
                href={product.manufacturerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline pointer-coarse:min-h-10"
              >
                Official product page <ExternalIcon className="size-3.5" />
                <span className="sr-only">
                  (opens {product.manufacturer.name}&apos;s site in a new tab)
                </span>
              </a>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CompareButton
            category={product.category}
            item={{
              slug: product.slug,
              name: product.name,
              manufacturer: product.manufacturer.name,
            }}
            className="h-9"
          />
          <ButtonLink href={`/builder?add=${product.category}:${product.id}`} variant="primary">
            Add to build
          </ButtonLink>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader
            title="Specifications"
            description="Values not listed are unknown. Rows with different provenance are marked individually."
          />
          {dominant ? (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-surface-2 px-4 py-2 text-xs text-fg-muted">
              <span>
                {tally.get(dominantKey ?? "") === product.provenance.length
                  ? "All values:"
                  : "Unless marked:"}
              </span>
              <VerificationBadge verification={dominant.verification} />
              <ConfidenceBadge confidence={dominant.confidence} />
              <span>
                {sourceLabel(dominant.sourceKind)}
                {dominant.sourceName ? ` · ${dominant.sourceName}` : ""}
              </span>
            </div>
          ) : null}
          {product.provenance.length === 0 ? (
            <p className="p-4 text-sm text-fg-muted">No specifications recorded yet.</p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">Specifications of {product.name}</caption>
              <tbody className="divide-y divide-border">
                {product.provenance.map((spec) => (
                  <tr key={spec.key} className="align-top">
                    <th scope="row" className="w-2/5 px-4 py-2 text-left font-normal text-fg-muted">
                      {spec.label}
                    </th>
                    <td className="px-4 py-2">
                      <div className="font-mono text-fg tabular">
                        {formatSpecValue(spec.key, spec.value)}
                      </div>
                      {provenanceKey(spec) !== dominantKey ||
                      spec.sourceUrl ||
                      spec.alternatives > 0 ? (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {provenanceKey(spec) !== dominantKey ? (
                            <>
                              <VerificationBadge verification={spec.verification} />
                              <ConfidenceBadge confidence={spec.confidence} />
                              <span className="text-xs text-fg-subtle">
                                {sourceLabel(spec.sourceKind)}
                                {spec.sourceName ? ` · ${spec.sourceName}` : ""}
                              </span>
                            </>
                          ) : null}
                          {spec.alternatives > 0 ? (
                            <span className="text-xs text-fg-subtle">
                              {spec.alternatives} other recorded value
                              {spec.alternatives === 1 ? "" : "s"}
                            </span>
                          ) : null}
                          {spec.sourceUrl ? (
                            <a
                              href={spec.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-xs text-accent hover:underline"
                            >
                              source <ExternalIcon className="size-3" />
                            </a>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm">
            <p className="text-fg-muted">
              See a wrong or missing value?{" "}
              {pending > 0 ? (
                <span className="text-fg-subtle">
                  {pending} suggestion{pending === 1 ? " is" : "s are"} waiting for review.
                </span>
              ) : null}
            </p>
            <Link
              href={suggestHref}
              className="font-medium text-accent hover:underline pointer-coarse:py-2"
            >
              Suggest a correction
            </Link>
          </div>
        </Card>

        <div className="space-y-6">
          <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
            <SimilarProducts
              product={{
                id: product.id,
                slug: product.slug,
                category: product.category,
                productLine: product.productLine,
                manufacturerSlug: product.manufacturer.slug,
              }}
            />
          </Suspense>
          <Card>
            <CardHeader title="Data quality" />
            <div className="space-y-3 p-4 text-sm">
              <DataQualityMeter
                completeness={product.completeness}
                verifiedShare={product.verifiedShare}
              />
              <p className="text-fg-muted">
                {Math.round(product.completeness * 100)}% of the specifications used by
                compatibility checks are known; {Math.round(product.verifiedShare * 100)}% of those
                are verified against official documentation.
              </p>
              {missingCritical.length > 0 ? (
                <div>
                  <p className="font-medium">Missing for compatibility checks</p>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {missingCritical.map((key) => (
                      <li key={key}>
                        <Link
                          href={`${suggestHref}?field=${encodeURIComponent(`spec:${key}`)}`}
                          className="rounded-md hover:opacity-80"
                          aria-label={`Add ${getAttribute(key).label} (suggest a value with a source)`}
                        >
                          <Badge tone="unknown">{getAttribute(key).label}</Badge>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-fg-subtle">
                    Checks that need these values report &ldquo;Unknown&rdquo; instead of guessing.
                    Know one? Select it to suggest the value with a source.
                  </p>
                </div>
              ) : null}
              {missingOther.length > 0 ? (
                <details className="text-fg-muted">
                  <summary className="cursor-pointer text-sm pointer-coarse:py-2">
                    {missingOther.length} other unknown specifications
                  </summary>
                  <p className="mt-1 text-xs">
                    {missingOther.map((key) => getAttribute(key).label).join(", ")}
                  </p>
                </details>
              ) : null}
            </div>
          </Card>
          <Card>
            <Suspense
              fallback={
                <>
                  <CardHeader title="Prices" />
                  <div className="p-4">
                    <Skeleton className="h-12 w-full" />
                  </div>
                </>
              }
            >
              <PricesCard productId={product.id} />
            </Suspense>
          </Card>
          {product.manufacturerUrl || product.documentationUrl ? (
            <Card className="space-y-2 p-4 text-sm">
              {product.manufacturerUrl ? (
                <a
                  href={product.manufacturerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-accent hover:underline"
                >
                  Official product page <ExternalIcon className="size-3.5" />
                </a>
              ) : null}
              {product.documentationUrl ? (
                <a
                  href={product.documentationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-accent hover:underline"
                >
                  Documentation <ExternalIcon className="size-3.5" />
                </a>
              ) : null}
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

export default function ProductPage({ params }: PageProps<"/products/[slug]">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        }
      >
        <ProductContent params={params} />
      </Suspense>
    </div>
  );
}
