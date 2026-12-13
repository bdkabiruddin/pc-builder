import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { CATEGORY_CODES, type CategoryCode } from "@/domain/hardware/categories";
import {
  computeFacets,
  type FacetResult,
  facetsForCategory,
  type FilterSelection,
  matchesFilters,
  parseFilterParams,
} from "@/domain/hardware/filters";
import type { SpecSheet } from "@/domain/hardware/spec-sheet";
import type { DatabaseHandle } from "@/server/db/client";
import { products } from "@/server/db/schema";
import { listFacets, listProducts, ProductListQuery } from "@/server/catalog/queries";
import { createTestDatabase } from "@tests/support/db";
import { importSeed } from "@tests/support/seed";

let handle: DatabaseHandle;
const byCategory = new Map<CategoryCode, { id: string; specs: SpecSheet }[]>();

beforeAll(async () => {
  handle = await createTestDatabase();
  await importSeed(handle.db);
  for (const category of CATEGORY_CODES) {
    const rows = await handle.db
      .select({ id: products.id, specs: products.specs })
      .from(products)
      .where(eq(products.categoryCode, category));
    byCategory.set(category, rows);
  }
});

afterAll(async () => {
  await handle.close();
});

async function sqlIds(
  category: CategoryCode,
  selection: FilterSelection,
  params: Record<string, string> = {},
) {
  const page = await listProducts(
    handle.db,
    ProductListQuery.parse({ category, pageSize: 100, ...params }),
    selection,
  );
  return page.items.map((item) => item.id).sort();
}

function memoryIds(category: CategoryCode, selection: FilterSelection) {
  const facets = facetsForCategory(category);
  return (byCategory.get(category) ?? [])
    .filter((product) => matchesFilters(facets, selection, product.specs))
    .map((product) => product.id)
    .sort();
}

/** One representative selection per facet, derived from the data itself. */
function sampleSelections(category: CategoryCode): FilterSelection[] {
  const facets = computeFacets(
    facetsForCategory(category),
    {},
    (byCategory.get(category) ?? []).map((p) => p.specs),
  );
  const selections: FilterSelection[] = [];
  for (const facet of facets) {
    if (facet.kind === "range" && facet.range) {
      const mid = (facet.range.min + facet.range.max) / 2;
      selections.push(parseFilterParams(category, [[`f.${facet.id}.max`, String(mid)]]));
      selections.push(
        parseFilterParams(category, [[`f.${facet.id}.min`, String(facet.range.min)]]),
      );
    } else if (facet.options.length > 0) {
      const first = facet.options[0]!.value;
      const last = facet.options[facet.options.length - 1]!.value;
      selections.push(
        parseFilterParams(category, [
          [`f.${facet.id}`, first],
          [`f.${facet.id}`, last],
        ]),
      );
    }
  }
  return selections;
}

function normalize(facets: readonly FacetResult[]) {
  return [...facets].sort((a, b) => a.id.localeCompare(b.id));
}

describe("SQL filters match the domain semantics", () => {
  for (const category of [
    "cpu",
    "gpu",
    "motherboard",
    "memory",
    "storage",
    "case",
    "psu",
    "cpu_cooler",
    "monitor",
  ] as const) {
    it(`filters ${category} identically in SQL and in memory`, async () => {
      const selections = sampleSelections(category);
      expect(selections.length).toBeGreaterThan(0);
      for (const selection of selections) {
        expect(await sqlIds(category, selection), JSON.stringify(selection)).toEqual(
          memoryIds(category, selection),
        );
      }
    });

    it(`computes ${category} facets identically in SQL and in memory`, async () => {
      const specs = (byCategory.get(category) ?? []).map((product) => product.specs);
      const combined = sampleSelections(category)
        .slice(0, 2)
        .reduce<FilterSelection>((all, next) => ({ ...all, ...next }), {});
      for (const selection of [{}, combined]) {
        const fromSql = await listFacets(
          handle.db,
          ProductListQuery.parse({ category }),
          selection,
        );
        const fromMemory = computeFacets(facetsForCategory(category), selection, specs);
        expect(normalize(fromSql)).toEqual(normalize(fromMemory));
      }
    });
  }
});

describe("listing options", () => {
  it("sorts by a numeric spec with unknown values last", async () => {
    const page = await listProducts(
      handle.db,
      ProductListQuery.parse({ category: "gpu", sort: "gpu.vram_gb.desc", pageSize: 100 }),
    );
    const values = page.items.map((item) => item.specs["gpu.vram_gb"]?.value as number | undefined);
    const known = values.filter((value): value is number => value !== undefined);
    expect(known).toEqual([...known].sort((a, b) => b - a));
    expect(values.slice(known.length).every((value) => value === undefined)).toBe(true);
  });

  it("ignores an invalid sort instead of failing", async () => {
    const page = await listProducts(
      handle.db,
      ProductListQuery.parse({ category: "gpu", sort: "drop table" }),
    );
    expect(page.total).toBeGreaterThan(0);
  });

  it("filters by data quality", async () => {
    const all = await listProducts(
      handle.db,
      ProductListQuery.parse({ category: "gpu", pageSize: 100 }),
    );
    const complete = await listProducts(
      handle.db,
      ProductListQuery.parse({ category: "gpu", quality: "complete", pageSize: 100 }),
    );
    const verified = await listProducts(
      handle.db,
      ProductListQuery.parse({ category: "gpu", quality: "verified" }),
    );
    expect(complete.items.every((item) => item.completeness >= 1)).toBe(true);
    expect(complete.total).toBeLessThan(all.total);
    // The seed dataset is entirely unverified.
    expect(verified.total).toBe(0);
  });

  it("treats filter values as data, never as SQL", async () => {
    const selection = parseFilterParams("gpu", [["f.gpu.chip_vendor", "NVIDIA' or '1'='1"]]);
    expect(await sqlIds("gpu", selection)).toEqual([]);
  });
});
