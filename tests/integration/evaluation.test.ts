import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { DatabaseHandle } from "@/server/db/client";
import { products } from "@/server/db/schema";
import { importCatalog, validateImportFile } from "@/server/catalog/seed-import";
import { evaluateDraft } from "@/server/builds/evaluation-service";
import { NotFoundError, ValidationError } from "@/server/errors/app-error";
import { compatibilityRuleSettings } from "@/server/db/schema";
import { createTestDatabase } from "@tests/support/db";

let handle: DatabaseHandle;
const ids = new Map<string, string>();
const now = new Date("2026-12-13T00:00:00Z");

async function seed(db: DatabaseHandle["db"]) {
  const dir = path.join(process.cwd(), "data", "seed");
  const source = JSON.parse(await readFile(path.join(dir, "_source.json"), "utf8")) as unknown;
  for (const file of (await readdir(dir)).filter(
    (name) => name.endsWith(".json") && !name.startsWith("_"),
  )) {
    const content = JSON.parse(await readFile(path.join(dir, file), "utf8")) as Record<
      string,
      unknown
    >;
    await importCatalog(db, { ...content, source }, "test:seed");
  }
}

function idOf(name: string): string {
  const id = ids.get(name);
  if (!id) throw new Error(`seed product not found: ${name}`);
  return id;
}

beforeAll(async () => {
  handle = await createTestDatabase();
  await seed(handle.db);
  for (const row of await handle.db.select({ id: products.id, name: products.name }).from(products))
    ids.set(row.name, row.id);
});

afterAll(async () => {
  await handle.close();
});

describe("seed dataset", () => {
  it("imports every seed product with unverified provenance", async () => {
    expect(ids.size).toBeGreaterThanOrEqual(50);
    const [cpu] = await handle.db
      .select()
      .from(products)
      .where(eq(products.id, idOf("Ryzen 7 9800X3D")));
    expect(cpu?.specs["cpu.socket"]).toEqual({
      value: "AM5",
      confidence: "medium",
      verification: "unverified",
      sourceKind: "curated_seed",
    });
    expect(cpu?.verifiedShare).toBe(0);
  });

  it("rejects import files with invalid specifications before writing anything", () => {
    const file = {
      source: { kind: "import", name: "bad", verification: "unverified", confidence: "low" },
      products: [
        {
          category: "gpu",
          manufacturer: "x",
          name: "Bad GPU",
          specs: { "gpu.length_mm": "long", "cpu.socket": "AM5" },
        },
      ],
    };
    expect(() => validateImportFile(file)).toThrow(ValidationError);
    try {
      validateImportFile(file);
    } catch (error) {
      expect((error as ValidationError).issues).toHaveLength(2);
    }
  });
});

describe("evaluateDraft", () => {
  const defaults = { currency: "USD" as const, region: "US", now };

  it("evaluates a real seed build end to end", async () => {
    const result = await evaluateDraft(
      handle.db,
      {
        items: [
          { category: "cpu", productId: idOf("Ryzen 7 9800X3D") },
          { category: "motherboard", productId: idOf("MAG B650 TOMAHAWK WIFI") },
          {
            category: "memory",
            productId: idOf("Trident Z5 Neo RGB DDR5-6000 32GB (2x16GB) CL30"),
          },
          { category: "gpu", productId: idOf("GeForce RTX 4070 Founders Edition") },
          { category: "storage", productId: idOf("990 PRO 2TB") },
          { category: "case", productId: idOf("4000D AIRFLOW") },
          { category: "psu", productId: idOf("Pure Power 12 M 850W") },
          { category: "cpu_cooler", productId: idOf("Peerless Assassin 120 SE") },
        ],
      },
      defaults,
    );
    const status = (ruleId: string) =>
      result.compatibility.findings.find((finding) => finding.ruleId === ruleId)?.status;
    expect(status("cpu.socket")).toBe("compatible");
    expect(status("cpu.board-support")).toBe("limited");
    expect(status("gpu.case-length")).toBe("compatible");
    expect(status("cooler.case-height")).toBe("compatible");
    // Seed data deliberately lacks some specs: the verdict must not claim full compatibility.
    expect(result.compatibility.verdict).toBe("unverified");
    expect(result.completion.percent).toBe(100);
    expect(result.power.sustainedW).not.toBeNull();
    expect(result.pricing.pricedCount).toBe(2);
    expect(result.pricing.referencePricedCount).toBe(2);
    expect(result.pricing.isComplete).toBe(false);
    expect(result.priceCurrencies).toEqual([{ currency: "USD", products: 2 }]);
    expect(result.items[0]?.slug).toBe("amd-ryzen-7-9800x3d");
  });

  it("detects a real incompatibility between seed products", async () => {
    const result = await evaluateDraft(
      handle.db,
      {
        items: [
          { category: "cpu", productId: idOf("Core i5-14600K") },
          { category: "motherboard", productId: idOf("MAG B650 TOMAHAWK WIFI") },
        ],
      },
      defaults,
    );
    expect(result.compatibility.verdict).toBe("incompatible");
  });

  it("honours administrator rule settings", async () => {
    await handle.db
      .insert(compatibilityRuleSettings)
      .values({ ruleId: "cpu.socket", enabled: false, updatedBy: "test" });
    const result = await evaluateDraft(
      handle.db,
      {
        items: [
          { category: "cpu", productId: idOf("Core i5-14600K") },
          { category: "motherboard", productId: idOf("MAG B650 TOMAHAWK WIFI") },
        ],
      },
      defaults,
    );
    expect(result.compatibility.rulesDisabled).toContain("cpu.socket");
    await handle.db.delete(compatibilityRuleSettings);
  });

  it("rejects unknown products, wrong categories and malformed input", async () => {
    await expect(
      evaluateDraft(
        handle.db,
        { items: [{ category: "cpu", productId: "00000000-0000-4000-8000-000000000000" }] },
        defaults,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      evaluateDraft(
        handle.db,
        { items: [{ category: "gpu", productId: idOf("Core i5-14600K") }] },
        defaults,
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(evaluateDraft(handle.db, { items: "nope" }, defaults)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
