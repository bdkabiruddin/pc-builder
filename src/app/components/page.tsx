import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronRightIcon } from "@/components/ui/icons";
import { CATEGORY_LIST, type CategoryGroup } from "@/domain/hardware/categories";
import { countProductsByCategory } from "@/server/catalog/queries";
import { getDb } from "@/server/db";

export const metadata: Metadata = { title: "Hardware explorer" };

const GROUPS: { group: CategoryGroup; title: string }[] = [
  { group: "core", title: "Core components" },
  { group: "cooling", title: "Cooling" },
  { group: "software", title: "Software" },
  { group: "peripheral", title: "Peripherals" },
];

async function CategoryGrid() {
  await connection();
  const counts = await countProductsByCategory(await getDb());
  return (
    <div className="space-y-10">
      {GROUPS.map(({ group, title }) => (
        <section key={group} aria-labelledby={`group-${group}`}>
          <h2
            id={`group-${group}`}
            className="text-sm font-semibold tracking-wide text-fg-muted uppercase"
          >
            {title}
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORY_LIST.filter((category) => category.group === group).map((category) => (
              <li key={category.code}>
                <Link
                  href={`/components/${category.slug}`}
                  className="group flex h-full items-start justify-between gap-4 rounded-xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-border-strong hover:bg-surface-2"
                >
                  <span>
                    <span className="font-semibold">{category.pluralLabel}</span>
                    <span className="mt-1 block text-sm text-fg-muted">{category.description}</span>
                  </span>
                  <span className="flex items-center gap-1 text-sm text-fg-subtle">
                    <span className="font-mono tabular">{counts[category.code]}</span>
                    <ChevronRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function ComponentsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Hardware explorer</h1>
      <p className="mt-1 text-fg-muted">
        Browse the catalog by category. Every specification shows where it came from.
      </p>
      <div className="mt-8">
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
          <CategoryGrid />
        </Suspense>
      </div>
    </div>
  );
}
