import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { STATUS_META } from "@/components/compat/status";
import { TONE_SURFACE } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BoltIcon, ChipIcon, DatabaseIcon, TagIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { COMPATIBILITY_STATUSES } from "@/domain/compatibility/types";
import { DEFAULT_RULES } from "@/domain/compatibility/rules";
import { listAttributes } from "@/domain/hardware/attributes";
import { CATEGORY_LIST } from "@/domain/hardware/categories";
import { countProductsByCategory } from "@/server/catalog/queries";
import { getDb } from "@/server/db";

async function CatalogStats() {
  await connection();
  const counts = await countProductsByCategory(await getDb());
  const products = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const stats = [
    { label: "Products in catalog", value: products },
    { label: "Compatibility rules", value: DEFAULT_RULES.length },
    { label: "Tracked specifications", value: listAttributes().length },
    { label: "Hardware categories", value: CATEGORY_LIST.length },
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="bg-surface px-4 py-4">
          <dt className="text-xs text-fg-muted">{stat.label}</dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular">{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const PILLARS = [
  {
    Icon: ChipIcon,
    title: "Explainable compatibility",
    body: `${DEFAULT_RULES.length} rules cover sockets, BIOS support, memory, clearances, PSU connectors and M.2 lane sharing. Every result names the parts, the specification values and the rule behind it.`,
  },
  {
    Icon: DatabaseIcon,
    title: "Specifications with provenance",
    body: "Each value records its source, confidence and verification state. Missing data stays unknown and is never assumed compatible.",
  },
  {
    Icon: BoltIcon,
    title: "Power you can audit",
    body: "Load estimates show which numbers came from specifications, which were derived with vendor formulas, and which are modeled.",
  },
  {
    Icon: TagIcon,
    title: "Honest pricing",
    body: "Live, feed, manual, MSRP and estimated prices are labelled separately. Totals say how many parts are priced and never count a missing price as zero. Bangladesh (BDT) is supported from day one.",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <section className="py-16 sm:py-24">
        <p className="font-mono text-xs tracking-widest text-accent uppercase">
          PC configuration platform
        </p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Build a PC you can trust, with every compatibility check explained.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-fg-muted text-pretty">
          Pick parts and see the result immediately: physical fit, power, memory, storage lanes and
          BIOS support. Each finding shows its evidence and how confident it is. If data is missing,
          you will see that too.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/builder" variant="primary" size="lg">
            Start a build
          </ButtonLink>
          <ButtonLink href="/components" size="lg">
            Browse components
          </ButtonLink>
        </div>
      </section>

      <Suspense fallback={<Skeleton className="h-[88px] w-full rounded-xl" />}>
        <CatalogStats />
      </Suspense>

      <section className="mt-16 grid gap-4 sm:grid-cols-2" aria-labelledby="pillars">
        <h2 id="pillars" className="sr-only">
          What makes this builder different
        </h2>
        {PILLARS.map((pillar) => (
          <Card key={pillar.title} className="p-5">
            <pillar.Icon className="size-5 text-accent" />
            <h3 className="mt-3 font-semibold">{pillar.title}</h3>
            <p className="mt-1.5 text-sm text-fg-muted">{pillar.body}</p>
          </Card>
        ))}
      </section>

      <section className="mt-16" aria-labelledby="statuses">
        <h2 id="statuses" className="text-lg font-semibold">
          Five outcomes, never a false &ldquo;compatible&rdquo;
        </h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {COMPATIBILITY_STATUSES.map((status) => {
            const meta = STATUS_META[status];
            return (
              <li key={status} className="rounded-xl border border-border bg-surface p-4">
                <span
                  className={`inline-flex size-8 items-center justify-center rounded-lg ${TONE_SURFACE[meta.tone]}`}
                >
                  <meta.Icon className="size-4" />
                </span>
                <p className="mt-3 text-sm font-semibold">{meta.label}</p>
                <p className="mt-1 text-xs text-fg-muted">{meta.description}</p>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-fg-muted">
          Read the full{" "}
          <Link href="/methodology" className="font-medium text-accent hover:underline">
            methodology
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
