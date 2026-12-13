import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FindingsPanel } from "@/components/builder/findings-panel";
import { PriceByStore } from "@/components/pricing/price-by-store";
import { ShareActions } from "@/components/builder/share-actions";
import { PriceTag } from "@/components/catalog/price-tag";
import { VERDICT_META, VerdictBadge } from "@/components/compat/status";
import { Card, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORIES } from "@/domain/hardware/categories";
import { CURRENCY_CODES, CurrencyCodeSchema, formatMoney } from "@/domain/pricing/money";
import type { DraftEvaluationJson, PriceTag as PriceTagData } from "@/lib/contracts";
import { encodeDraft } from "@/lib/share-link";
import { cn } from "@/lib/cn";
import { evaluateDraft } from "@/server/builds/evaluation-service";
import { getSavedBuild } from "@/server/builds/saved-builds-service";
import { userRegion } from "@/server/pricing/user-region";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors/app-error";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Shared builds are unlisted: reachable by link, not indexed.
export const metadata: Metadata = {
  title: "Shared build",
  robots: { index: false, follow: false },
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function SharedBuild({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: SearchParams;
}) {
  const { slug } = await params;
  const query = await searchParams;
  await connection();
  const revisionParam = Number(first(query.rev));
  const revision = Number.isInteger(revisionParam) && revisionParam > 0 ? revisionParam : undefined;
  const region = await userRegion();
  const currencyParam = CurrencyCodeSchema.safeParse(first(query.currency));
  const currency = currencyParam.success ? currencyParam.data : region.currency;

  const db = await getDb();
  let build;
  try {
    build = await getSavedBuild(db, slug, revision);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  // Re-evaluated on every view with current data: findings can change as specs are verified.
  const evaluation = JSON.parse(
    JSON.stringify(
      await evaluateDraft(db, { items: build.items, currency }, { currency, region: region.code }),
    ),
  ) as DraftEvaluationJson;
  const verdict = evaluation.compatibility.verdict;
  const pricing = evaluation.pricing;
  const linkFor = (params: { rev?: number; currency?: string }) => {
    const search = new URLSearchParams();
    const rev =
      params.rev ?? (revision && revision !== build.latestRevision ? revision : undefined);
    if (rev && rev !== build.latestRevision) search.set("rev", String(rev));
    const cur = params.currency ?? (currency !== region.currency ? currency : undefined);
    if (cur && cur !== region.currency) search.set("currency", cur);
    const qs = search.toString();
    return `/b/${build.slug}${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-fg-muted">Shared build</p>
          <h1 className="text-2xl font-semibold tracking-tight">{build.title}</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Revision {build.revision}
            {build.latestRevision > 1 ? ` of ${build.latestRevision}` : ""} · saved{" "}
            {build.savedAt.slice(0, 10)}
            {build.revision !== build.latestRevision ? (
              <>
                {" · "}
                <Link
                  href={linkFor({ rev: build.latestRevision })}
                  className="font-medium text-accent hover:underline"
                >
                  view latest
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <ShareActions
          slug={build.slug}
          title={build.title}
          copyHref={`/builder?b=${encodeDraft(build.items)}`}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader
              title="Parts"
              description={`${evaluation.items.length} part${evaluation.items.length === 1 ? "" : "s"}`}
            />
            <ul className="divide-y divide-border">
              {evaluation.items.map((item) => {
                const line = pricing.lines.find((entry) => entry.itemId === item.itemId);
                const selected = line?.selected;
                const tag: PriceTagData | null = selected
                  ? {
                      price: selected.observation.price,
                      kind: selected.observation.kind,
                      freshness: selected.freshness,
                      availability: selected.observation.availability,
                      retailerName: selected.observation.retailerName,
                      observedAt: selected.observation.observedAt,
                      url: selected.observation.url,
                    }
                  : null;
                return (
                  <li key={item.itemId} className="flex items-center gap-4 px-4 py-3">
                    <span className="w-32 shrink-0 text-xs font-medium tracking-wide text-fg-muted uppercase">
                      {CATEGORIES[item.category].label}
                    </span>
                    <Link
                      href={`/products/${item.slug}`}
                      className="min-w-0 flex-1 text-sm hover:text-accent"
                    >
                      <span className="text-fg-muted">{item.manufacturer}</span> {item.name}
                      {item.quantity > 1 ? (
                        <span className="ml-1 font-mono text-fg-muted">× {item.quantity}</span>
                      ) : null}
                    </Link>
                    <div className="w-28 text-right">
                      <PriceTag price={tag} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {build.revisions.length > 1 ? (
            <Card>
              <CardHeader title="History" description="Every save is kept as a revision." />
              <ul className="divide-y divide-border text-sm">
                {build.revisions.map((entry) => (
                  <li
                    key={entry.number}
                    className="flex items-center justify-between gap-3 px-4 py-2"
                  >
                    <Link
                      href={linkFor({ rev: entry.number })}
                      aria-current={entry.number === build.revision ? "page" : undefined}
                      className={cn(
                        "hover:text-accent",
                        entry.number === build.revision && "font-semibold",
                      )}
                    >
                      Revision {entry.number}: {entry.title}
                    </Link>
                    <span className="font-mono text-xs text-fg-subtle tabular">
                      {entry.itemCount} parts · {entry.createdAt.slice(0, 10)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-4" aria-label="Build summary">
          <Card className="overflow-hidden" role="region" aria-label="Build status">
            <div className="space-y-2 p-4">
              <VerdictBadge verdict={verdict} />
              <p className="text-sm text-fg-muted">{VERDICT_META[verdict].summary}</p>
            </div>
            <div className="space-y-2 border-t border-border p-4">
              <div className="flex justify-between text-sm">
                <span className="font-medium">Completion</span>
                <span className="font-mono tabular">{evaluation.completion.percent}%</span>
              </div>
              <Progress
                value={evaluation.completion.percent}
                label="Build completion"
                tone={evaluation.completion.isComplete ? "ok" : "accent"}
              />
            </div>
            <div className="space-y-1 border-t border-border p-4 text-sm">
              <div className="flex justify-between">
                <span className="font-medium">Estimated load</span>
                <span className="font-mono tabular">
                  {evaluation.power.sustainedW !== null
                    ? `${evaluation.power.sustainedW} W`
                    : `≥ ${evaluation.power.knownW} W`}
                </span>
              </div>
              {evaluation.power.recommendedPsuW !== null ? (
                <p className="text-xs text-fg-muted">
                  Recommended PSU: {evaluation.power.recommendedPsuW} W
                </p>
              ) : null}
            </div>
            <div className="space-y-1 border-t border-border p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">Price</span>
                <nav aria-label="Price currency" className="flex gap-1 text-xs">
                  {CURRENCY_CODES.map((code) => (
                    <Link
                      key={code}
                      href={linkFor({ currency: code })}
                      aria-current={code === currency ? "true" : undefined}
                      className={cn(
                        "rounded px-1 font-medium pointer-coarse:px-2.5 pointer-coarse:py-2",
                        code === currency
                          ? "bg-accent-soft text-accent"
                          : "text-fg-muted hover:text-fg",
                      )}
                    >
                      {code}
                    </Link>
                  ))}
                </nav>
              </div>
              <p className="text-2xl font-semibold tabular">
                {pricing.pricedCount > 0 ? formatMoney(pricing.subtotal) : "—"}
              </p>
              <p className="text-xs text-fg-muted">
                {pricing.pricedCount} of {pricing.itemCount} parts priced in {pricing.currency}.
                {pricing.referencePricedCount > 0
                  ? ` ${pricing.referencePricedCount} from launch MSRP (reference).`
                  : ""}
              </p>
            </div>
          </Card>
          <PriceByStore evaluation={evaluation} countryName={region.name} />
          <Card>
            <CardHeader
              title="Compatibility findings"
              description="Checked again with current data on every view."
            />
            <div className="p-4">
              <FindingsPanel evaluation={evaluation} />
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}

export default function SharedBuildPage({ params, searchParams }: PageProps<"/b/[slug]">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-10 w-80" />
            <Skeleton className="h-[480px] w-full rounded-xl" />
          </div>
        }
      >
        <SharedBuild params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
