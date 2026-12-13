import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseHandle } from "@/server/db/client";
import { products } from "@/server/db/schema";
import { compareProductsBySlug } from "@/server/catalog/compare-service";
import { listCandidates } from "@/server/builds/candidates-service";
import { NotFoundError, ValidationError } from "@/server/errors/app-error";
import { createTestDatabase } from "@tests/support/db";
import { importSeed } from "@tests/support/seed";

let handle: DatabaseHandle;
const ids = new Map<string, string>();
const slugs = new Map<string, string>();
const pricing = { currency: "USD" as const, region: "US", now: new Date("2026-12-13T00:00:00Z") };

beforeAll(async () => {
  handle = await createTestDatabase();
  await importSeed(handle.db);
  for (const row of await handle.db
    .select({ id: products.id, name: products.name, slug: products.slug })
    .from(products)) {
    ids.set(row.name, row.id);
    slugs.set(row.name, row.slug);
  }
});

afterAll(async () => {
  await handle.close();
});

const id = (name: string) =>
  ids.get(name) ??
  (() => {
    throw new Error(name);
  })();
const slug = (name: string) =>
  slugs.get(name) ??
  (() => {
    throw new Error(name);
  })();

describe("compareProductsBySlug", () => {
  it("compares products of one category with prices", async () => {
    const result = await compareProductsBySlug(
      handle.db,
      [slug("Ryzen 7 9800X3D"), slug("Ryzen 7 7800X3D")],
      pricing,
    );
    expect(result.products.map((product) => product.name)).toEqual([
      "Ryzen 7 9800X3D",
      "Ryzen 7 7800X3D",
    ]);
    const boost = result.comparison.rows.find((row) => row.key === "cpu.boost_clock_ghz");
    expect(boost?.differs).toBe(true);
    expect(boost?.best).toEqual([0]);
    expect(result.products[0]?.price?.kind).toBe("msrp");
  });

  it("rejects mixed categories, unknown slugs and single products", async () => {
    await expect(
      compareProductsBySlug(handle.db, [slug("Ryzen 7 9800X3D"), slug("4000D AIRFLOW")], pricing),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      compareProductsBySlug(handle.db, ["nope", slug("Ryzen 7 9800X3D")], pricing),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      compareProductsBySlug(handle.db, [slug("Ryzen 7 9800X3D")], pricing),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      compareProductsBySlug(handle.db, ["Robert'); DROP TABLE products;--"], pricing),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("listCandidates", () => {
  const amdBuild = () => [
    { category: "cpu" as const, productId: id("Ryzen 7 9800X3D") },
    { category: "motherboard" as const, productId: id("MAG B650 TOMAHAWK WIFI") },
  ];

  it("checks each candidate against the build and hides incompatible ones", async () => {
    const result = await listCandidates(
      handle.db,
      { items: amdBuild(), category: "memory", pageSize: 60 },
      pricing,
    );
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.some((item) => item.specs["memory.type"]?.value === "DDR4")).toBe(false);
    expect(result.hiddenIncompatible).toBeGreaterThan(0);
    expect(result.facets.some((facet) => facet.id === "memory.type")).toBe(true);
  });

  it("shows incompatible candidates with a reason when asked", async () => {
    const result = await listCandidates(
      handle.db,
      { items: amdBuild(), category: "memory", onlyCompatible: false, pageSize: 60 },
      pricing,
    );
    const ddr4 = result.items.find((item) => item.specs["memory.type"]?.value === "DDR4");
    expect(ddr4?.compatibility.status).toBe("incompatible");
    expect(ddr4?.compatibility.reason).toContain("DDR4");
    expect(result.hiddenIncompatible).toBe(0);
  });

  it("replaces single-item slots instead of adding a second part", async () => {
    // Candidates for the CPU slot are checked against the board, not against the current CPU.
    const result = await listCandidates(
      handle.db,
      { items: amdBuild(), category: "cpu", onlyCompatible: false, pageSize: 60 },
      pricing,
    );
    const intel = result.items.find((item) => item.name === "Core i5-14600K");
    const amd = result.items.find((item) => item.name === "Ryzen 5 9600X");
    expect(intel?.compatibility.status).toBe("incompatible");
    expect(amd?.compatibility.status).not.toBe("incompatible");
  });

  it("applies catalog filters and reports nothing to check for an empty build", async () => {
    const result = await listCandidates(
      handle.db,
      { items: [], category: "gpu", filters: [["f.gpu.chip_vendor", "AMD"]], pageSize: 60 },
      pricing,
    );
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.every((item) => item.specs["gpu.chip_vendor"]?.value === "AMD")).toBe(true);
    expect(result.items.every((item) => item.compatibility.status === null)).toBe(true);
  });

  it("validates replaceIndex against the category", async () => {
    await expect(
      listCandidates(handle.db, { items: amdBuild(), category: "gpu", replaceIndex: 0 }, pricing),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
