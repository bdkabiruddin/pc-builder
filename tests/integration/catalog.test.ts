import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { DatabaseHandle } from "@/server/db/client";
import { auditLog, dataSources, products, specValues } from "@/server/db/schema";
import { upsertManufacturer, upsertProduct } from "@/server/catalog/product-service";
import { recordSpecValues } from "@/server/catalog/spec-service";
import {
  getProductBySlug,
  listProducts,
  ProductListQuery,
  toPrefixTsQuery,
} from "@/server/catalog/queries";
import { ValidationError } from "@/server/errors/app-error";
import { createTestDatabase } from "@tests/support/db";

let handle: DatabaseHandle;
let sourceId: string;
let productId: string;
let productSlug: string;

beforeAll(async () => {
  handle = await createTestDatabase();
  const [source] = await handle.db
    .insert(dataSources)
    .values({
      kind: "manufacturer",
      name: "Test datasheet",
      url: "https://example.com/datasheet.pdf",
    })
    .returning({ id: dataSources.id });
  sourceId = source!.id;
  await upsertManufacturer(handle.db, { slug: "acme", name: "Acme" });
  const created = await upsertProduct(
    handle.db,
    {
      category: "gpu",
      manufacturerSlug: "acme",
      name: "Acme RTX 9070 Turbo",
      modelNumber: "AC-9070",
    },
    "test",
  );
  productId = created.id;
  productSlug = created.slug;
});

afterAll(async () => {
  await handle.close();
});

describe("product service", () => {
  it("creates products with a slug and is idempotent by model number", async () => {
    expect(productSlug).toBe("acme-acme-rtx-9070-turbo");
    const again = await upsertProduct(
      handle.db,
      {
        category: "gpu",
        manufacturerSlug: "acme",
        name: "Acme RTX 9070 Turbo",
        modelNumber: "AC-9070",
      },
      "test",
    );
    expect(again).toEqual({ id: productId, slug: productSlug, created: false, changed: false });
  });

  it("refuses to move a product to another category", async () => {
    await expect(
      upsertProduct(
        handle.db,
        {
          category: "cpu",
          manufacturerSlug: "acme",
          name: "Acme RTX 9070 Turbo",
          modelNumber: "AC-9070",
        },
        "test",
      ),
    ).rejects.toThrow(/already exists in category/);
  });

  it("rejects unknown manufacturers", async () => {
    await expect(
      upsertProduct(
        handle.db,
        { category: "gpu", manufacturerSlug: "nope", name: "Xenon" },
        "test",
      ),
    ).rejects.toThrow(/not found/);
  });
});

describe("spec service", () => {
  it("records values with provenance and maintains the projection", async () => {
    const result = await recordSpecValues(handle.db, {
      productId,
      actor: "test",
      mode: "select",
      writes: [
        {
          key: "gpu.length_mm",
          value: 304,
          confidence: "high",
          verification: "verified",
          sourceId,
        },
        {
          key: "gpu.board_power_w",
          value: 300,
          confidence: "high",
          verification: "unverified",
          sourceId,
        },
      ],
    });
    expect(result).toEqual({ inserted: 2, unchanged: 0, superseded: 0 });
    const [row] = await handle.db.select().from(products).where(eq(products.id, productId));
    expect(row?.specs["gpu.length_mm"]).toEqual({
      value: 304,
      confidence: "high",
      verification: "verified",
      sourceKind: "manufacturer",
    });
    expect(row?.completeness).toBeGreaterThan(0);
    expect(row?.verifiedShare).toBe(0.5);
  });

  it("is idempotent for identical values", async () => {
    const result = await recordSpecValues(handle.db, {
      productId,
      actor: "test",
      mode: "select",
      writes: [
        {
          key: "gpu.length_mm",
          value: 304,
          confidence: "high",
          verification: "verified",
          sourceId,
        },
      ],
    });
    expect(result).toEqual({ inserted: 0, unchanged: 1, superseded: 0 });
  });

  it("supersedes instead of overwriting, preserving history", async () => {
    await recordSpecValues(handle.db, {
      productId,
      actor: "test",
      mode: "select",
      writes: [
        {
          key: "gpu.length_mm",
          value: 305,
          confidence: "high",
          verification: "verified",
          sourceId,
        },
      ],
    });
    const history = await handle.db
      .select({ value: specValues.value, status: specValues.status })
      .from(specValues)
      .where(
        and(eq(specValues.productId, productId), eq(specValues.attributeKey, "gpu.length_mm")),
      );
    expect(history.map((row) => [row.value, row.status]).sort()).toEqual([
      [304, "superseded"],
      [305, "selected"],
    ]);
    const audits = await handle.db.select().from(auditLog).where(eq(auditLog.entityId, productId));
    expect(audits.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps candidate values out of the projection", async () => {
    await recordSpecValues(handle.db, {
      productId,
      actor: "community:someone",
      mode: "candidate",
      writes: [
        {
          key: "gpu.length_mm",
          value: 999,
          confidence: "low",
          verification: "unverified",
          sourceId,
        },
      ],
    });
    const [row] = await handle.db.select().from(products).where(eq(products.id, productId));
    expect(row?.specs["gpu.length_mm"]?.value).toBe(305);
  });

  it("rejects invalid values and attributes from other categories without writing anything", async () => {
    const attempt = recordSpecValues(handle.db, {
      productId,
      actor: "test",
      mode: "select",
      writes: [
        { key: "gpu.vram_gb", value: 16, confidence: "high", verification: "verified", sourceId },
        {
          key: "gpu.length_mm",
          value: "305mm",
          confidence: "high",
          verification: "verified",
          sourceId,
        },
        { key: "cpu.socket", value: "AM5", confidence: "high", verification: "verified", sourceId },
      ],
    });
    await expect(attempt).rejects.toBeInstanceOf(ValidationError);
    await attempt.catch((error: ValidationError) => expect(error.issues).toHaveLength(2));
    const [row] = await handle.db.select().from(products).where(eq(products.id, productId));
    expect(row?.specs["gpu.vram_gb"]).toBeUndefined();
  });

  it("round-trips string values that look like numbers exactly (JSONB regression)", async () => {
    const drive = await upsertProduct(
      handle.db,
      { category: "storage", manufacturerSlug: "acme", name: "Acme NVMe 1TB" },
      "test",
    );
    const write = {
      key: "storage.m2_size",
      value: "2280",
      confidence: "high" as const,
      verification: "verified" as const,
      sourceId,
    };
    await recordSpecValues(handle.db, {
      productId: drive.id,
      actor: "test",
      mode: "select",
      writes: [write],
    });
    const [row] = await handle.db.select().from(products).where(eq(products.id, drive.id));
    expect(row?.specs["storage.m2_size"]?.value).toBe("2280");
    const again = await recordSpecValues(handle.db, {
      productId: drive.id,
      actor: "test",
      mode: "select",
      writes: [write],
    });
    expect(again.unchanged).toBe(1);
  });

  it("enforces one selected value per attribute at the database level", async () => {
    await expect(
      handle.db.insert(specValues).values({
        productId,
        attributeKey: "gpu.length_mm",
        value: 1,
        status: "selected",
        confidence: "low",
        verification: "unverified",
        recordedBy: "raw-sql",
      }),
    ).rejects.toThrow();
  });
});

describe("catalog queries", () => {
  it("builds safe prefix queries", () => {
    expect(toPrefixTsQuery("RTX 9070")).toBe("rtx:* & 9070:*");
    expect(toPrefixTsQuery("a' | !b & (c)")).toBe("a:* & b:* & c:*");
    expect(toPrefixTsQuery("  ")).toBeNull();
  });

  it("finds products by letter/digit fragments such as model suffixes", async () => {
    const page = await listProducts(
      handle.db,
      ProductListQuery.parse({ q: "9070", category: "gpu" }),
    );
    expect(page.items.map((item) => item.slug)).toEqual([productSlug]);
  });

  it("finds products by partial name and filters by category", async () => {
    const page = await listProducts(
      handle.db,
      ProductListQuery.parse({ q: "rtx 907", category: "gpu" }),
    );
    expect(page.items.map((item) => item.slug)).toEqual([productSlug]);
    const none = await listProducts(
      handle.db,
      ProductListQuery.parse({ q: "rtx", category: "cpu" }),
    );
    expect(none.total).toBe(0);
  });

  it("returns product detail with provenance and unknown attributes", async () => {
    const detail = await getProductBySlug(handle.db, productSlug);
    const length = detail.provenance.find((item) => item.key === "gpu.length_mm");
    expect(length?.value).toBe(305);
    expect(length?.sourceName).toBe("Test datasheet");
    expect(length?.alternatives).toBe(2);
    expect(detail.unknownAttributes).toContain("gpu.vram_gb");
  });

  it("throws NotFound for unknown slugs", async () => {
    await expect(getProductBySlug(handle.db, "missing")).rejects.toThrow(/not found/);
  });
});
