import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { ExternalIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { REGIONS, type Region, regionByCode } from "@/domain/pricing/regions";
import { cn } from "@/lib/cn";
import { getDb } from "@/server/db";
import {
  listRetailers,
  type RetailerKind,
  type RetailerSummary,
  retailerCountsByRegion,
} from "@/server/pricing/retailers";
import { userRegion } from "@/server/pricing/user-region";
import { timeAgo } from "@/lib/time-ago";

export const metadata: Metadata = {
  title: "Where to buy",
  description: "Shops and distributors that sell PC components, by country.",
};

const KIND_SECTIONS: { kind: RetailerKind; title: string; description: string }[] = [
  { kind: "retailer", title: "Shops", description: "Sell PC components to consumers." },
  {
    kind: "distributor",
    title: "Distributors",
    description: "Authorized importers for brands; many also sell directly or list partner shops.",
  },
  { kind: "marketplace", title: "Marketplaces", description: "Platforms with many sellers." },
];

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function ShopCard({ shop }: { shop: RetailerSummary }) {
  return (
    <li className="flex h-full flex-col gap-2 rounded-xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{shop.name}</h3>
        {shop.pricedProducts > 0 ? (
          <Badge tone="accent">
            {shop.pricedProducts} {shop.pricedProducts === 1 ? "price" : "prices"}
          </Badge>
        ) : null}
      </div>
      {shop.description ? <p className="text-sm text-fg-muted">{shop.description}</p> : null}
      {shop.locations ? (
        <p className="text-sm">
          <span className="text-fg-muted">Where: </span>
          {shop.locations}
        </p>
      ) : null}
      <TrackingStatus shop={shop} />
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-sm">
        {shop.websiteUrl ? (
          <a
            href={shop.websiteUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1 font-medium text-accent hover:underline pointer-coarse:min-h-10"
          >
            {hostOf(shop.websiteUrl)}
            <ExternalIcon className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : (
          <span className="text-fg-muted">No website on record</span>
        )}
      </div>
      <p className="text-xs text-fg-muted">
        {shop.verifiedOn ? (
          <>
            Checked {dateFormat.format(new Date(`${shop.verifiedOn}T00:00:00Z`))}
            {shop.sourceUrl ? (
              <>
                {" · "}
                <a
                  href={shop.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="underline hover:text-fg pointer-coarse:inline-block pointer-coarse:py-2"
                >
                  source
                </a>
              </>
            ) : null}
          </>
        ) : (
          "Not yet checked by us"
        )}
      </p>
    </li>
  );
}

function TrackingStatus({ shop }: { shop: RetailerSummary }) {
  const { tracking } = shop;
  if (tracking.blockedReason) {
    return (
      <p className="text-xs text-fg-muted">
        <Badge tone="attention">Paused</Badge> The shop limited automated visits; we try again
        later.
      </p>
    );
  }
  if (tracking.enabled) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
        <Badge tone="ok">Prices tracked</Badge>
        {tracking.trackedProducts > 0
          ? `${tracking.trackedProducts} products${tracking.lastRunAt ? ` · checked ${timeAgo(tracking.lastRunAt)}` : ""}`
          : "Linking products…"}
      </p>
    );
  }
  return (
    <p className="text-xs text-fg-muted" title={tracking.note ?? undefined}>
      <Badge>Prices not tracked</Badge>{" "}
      {tracking.note?.startsWith("Off: ") ? tracking.note.slice(5) : (tracking.note ?? "")}
    </p>
  );
}

async function ShopDirectory({
  searchParams,
}: {
  searchParams: PageProps<"/shops">["searchParams"];
}) {
  const query = await searchParams;
  await connection();
  const requested = regionByCode(
    typeof query.country === "string" ? query.country.toUpperCase() : null,
  );
  const chosen = await userRegion();
  const region: Region = requested ?? chosen;
  const db = await getDb();
  const [shops, counts] = await Promise.all([
    listRetailers(db, region.code),
    retailerCountsByRegion(db),
  ]);
  const priced = shops.filter((shop) => shop.pricedProducts > 0).length;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Where to buy in {region.name}</h1>
        <p className="max-w-3xl text-fg-muted">
          {shops.length} {shops.length === 1 ? "place" : "places"} selling PC components in{" "}
          {region.name}. Prices are shown in {region.currency}
          {priced > 0
            ? `; ${priced} of them have prices recorded with us.`
            : ". None of them has prices recorded with us yet."}{" "}
          Where a shop allows it, prices and stock are read from its public product pages every few
          hours, politely and{" "}
          <Link
            href="/methodology#price-collection"
            className="font-medium text-accent hover:underline"
          >
            as described here
          </Link>
          .
        </p>
        {requested && requested.code !== chosen.code ? (
          <p className="text-sm text-fg-muted">
            Your country is {chosen.name}. Change it in the header to see {region.name} prices
            across the site.
          </p>
        ) : null}
      </div>

      <nav aria-label="Countries" className="mt-6 flex flex-wrap gap-2">
        {REGIONS.map((option) => (
          <Link
            key={option.code}
            href={`/shops?country=${option.code}`}
            aria-current={option.code === region.code ? "page" : undefined}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              option.code === region.code
                ? "border-accent bg-accent-soft text-accent"
                : "border-border text-fg-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            {option.name}
            <span className="ml-1.5 font-mono text-xs tabular">{counts.get(option.code) ?? 0}</span>
          </Link>
        ))}
      </nav>

      {shops.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border p-6 text-center text-fg-muted">
          No shops recorded for {region.name} yet.
        </p>
      ) : (
        <div className="mt-8 space-y-10">
          {KIND_SECTIONS.map(({ kind, title, description }) => {
            const list = shops.filter((shop) => shop.kind === kind);
            if (list.length === 0) return null;
            return (
              <section key={kind} aria-labelledby={`kind-${kind}`}>
                <h2 id={`kind-${kind}`} className="text-lg font-semibold">
                  {title}{" "}
                  <span className="font-mono text-sm text-fg-muted tabular">{list.length}</span>
                </h2>
                <p className="text-sm text-fg-muted">{description}</p>
                <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((shop) => (
                    <ShopCard key={shop.slug} shop={shop} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <p className="mt-10 text-sm text-fg-muted">
        A shop missing or a detail wrong? Shops are kept in the catalog data with the page where
        each was confirmed. Listing here is not an endorsement.
      </p>
    </>
  );
}

export default function ShopsPage({ searchParams }: PageProps<"/shops">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-72" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        }
      >
        <ShopDirectory searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
