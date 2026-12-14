import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SuggestForm, type SuggestFieldChoice } from "@/components/catalog/suggest-form";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PRODUCT_FIELD_LABELS,
  REPORT_TOPIC_LABELS,
  REPORT_TOPICS,
  specFieldsForCategory,
} from "@/domain/catalog/contributions";
import { CATEGORIES } from "@/domain/hardware/categories";
import { formatSpecValue } from "@/domain/hardware/format";
import { getProductBySlug } from "@/server/catalog/queries";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors/app-error";

export const metadata: Metadata = {
  title: "Suggest a correction",
  robots: { index: false },
};

const PRODUCT_HINTS = {
  name: "Exactly as on the manufacturer's product page or the box, without the manufacturer's name.",
  modelNumber: "The part number printed on the box label, e.g. 100-100000252BOX.",
  manufacturerUrl: "The product's page on the manufacturer's own website.",
  releaseDate: "As YYYY-MM-DD.",
} as const;

async function SuggestContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const { field } = await searchParams;
  await connection();
  if (!/^[a-z0-9-]{1,128}$/.test(slug)) notFound();
  let product;
  try {
    product = await getProductBySlug(await getDb(), slug);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const shown = new Map(product.provenance.map((spec) => [spec.key as string, spec.value]));
  const specChoices: SuggestFieldChoice[] = specFieldsForCategory(product.category).map(
    (option) => {
      const value = shown.get(option.key);
      return {
        id: `spec:${option.key}`,
        group: value === undefined && option.critical ? "missing" : "spec",
        label: option.label,
        ...(option.unit ? { unit: option.unit } : {}),
        hint:
          option.input.kind === "structured"
            ? "Write it as shown on the source, e.g. “2 × M.2 2280 (PCIe 4.0 x4)”. A reviewer converts it."
            : option.input.kind === "text-list"
              ? "One per line."
              : option.description,
        current:
          value === undefined
            ? null
            : formatSpecValue(option.key as Parameters<typeof formatSpecValue>[0], value),
        input: option.input,
      };
    },
  );
  const productChoices: SuggestFieldChoice[] = (
    ["name", "modelNumber", "manufacturerUrl", "releaseDate"] as const
  ).map((key) => ({
    id: `product:${key}`,
    group: "product",
    label: PRODUCT_FIELD_LABELS[key],
    hint: PRODUCT_HINTS[key],
    current: product[key] ?? null,
    input:
      key === "manufacturerUrl"
        ? { kind: "url" }
        : key === "releaseDate"
          ? { kind: "date" }
          : { kind: "text", maxLength: key === "name" ? 120 : 80 },
  }));
  const reportChoices: SuggestFieldChoice[] = REPORT_TOPICS.map((topic) => ({
    id: `report:${topic}`,
    group: "report",
    label: REPORT_TOPIC_LABELS[topic],
    current: null,
    input: { kind: "report" },
  }));
  const category = CATEGORIES[product.category];

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-fg-muted">
        <Link href={`/components/${category.slug}`} className="hover:text-fg">
          {category.pluralLabel}
        </Link>{" "}
        /{" "}
        <Link href={`/products/${product.slug}`} className="hover:text-fg">
          {product.manufacturer.name} {product.name}
        </Link>
      </nav>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">Suggest a correction</h1>
      <p className="mt-2 text-fg-muted">
        For{" "}
        <span className="font-medium text-fg">
          {product.manufacturer.name} {product.name}
        </span>
        . Add a missing value or fix a wrong one, with a link to where it is published. A person
        checks your source before anything on the site changes.
      </p>
      <Card className="mt-6 p-5 sm:p-6">
        <SuggestForm
          productSlug={product.slug}
          productName={product.name}
          choices={[...specChoices, ...productChoices, ...reportChoices]}
          {...(typeof field === "string" ? { initialChoice: field } : {})}
        />
      </Card>
    </>
  );
}

export default function SuggestPage({
  params,
  searchParams,
}: PageProps<"/products/[slug]/suggest">) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        }
      >
        <SuggestContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
