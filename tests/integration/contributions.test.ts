import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { categoryCsv } from "@/domain/catalog/open-data";
import {
  acceptContribution,
  getContribution,
  listContributions,
  pendingContributionCount,
  rejectContribution,
  submitContribution,
} from "@/server/catalog/contribution-service";
import { buildOpenDataset } from "@/server/catalog/open-data";
import { importCatalog } from "@/server/catalog/seed-import";
import type { DatabaseHandle } from "@/server/db/client";
import { contributions, dataSources, products, specValues } from "@/server/db/schema";
import {
  ConflictError,
  NotFoundError,
  UnavailableError,
  ValidationError,
} from "@/server/errors/app-error";
import { createTestDatabase } from "@tests/support/db";

let handle: DatabaseHandle;
const options = { maxPending: 100 };
const official = "https://www.acme.example/products/speedy-1tb";
const forum = "https://forum.example/thread/42";

function seedFile(overrides: { name?: string; modelNumber?: string; capacity?: number } = {}) {
  return {
    source: {
      kind: "curated_seed",
      name: "Contributions test seed",
      verification: "unverified",
      confidence: "medium",
    },
    manufacturers: [{ slug: "acme", name: "Acme", websiteUrl: "https://www.acme.example" }],
    products: [
      {
        category: "storage",
        manufacturer: "acme",
        name: overrides.name ?? "Speedy 1TB",
        modelNumber: overrides.modelNumber ?? "AC-SP1T",
        specs: { "storage.capacity_gb": overrides.capacity ?? 1000, "storage.read_mbps": 3500 },
      },
      {
        category: "motherboard",
        manufacturer: "acme",
        name: "Board B650",
        modelNumber: "AC-B650",
        specs: { "motherboard.form_factor": "ATX" },
      },
    ],
  };
}

async function product(slug = "acme-speedy-1tb") {
  const [row] = await handle.db.select().from(products).where(eq(products.slug, slug));
  if (!row) throw new Error(`no product ${slug}`);
  return row;
}

async function selected(productId: string, key: string) {
  const [row] = await handle.db
    .select({
      value: specValues.value,
      verification: specValues.verification,
      confidence: specValues.confidence,
      sourceUrl: specValues.sourceUrl,
      note: specValues.note,
      sourceKind: dataSources.kind,
    })
    .from(specValues)
    .leftJoin(dataSources, eq(dataSources.id, specValues.sourceId))
    .where(
      and(
        eq(specValues.productId, productId),
        eq(specValues.attributeKey, key),
        eq(specValues.status, "selected"),
      ),
    );
  return row;
}

beforeAll(async () => {
  handle = await createTestDatabase();
});

beforeEach(async () => {
  await handle.db.delete(contributions);
  await handle.db.delete(specValues);
  await handle.db.delete(products);
  await importCatalog(handle.db, seedFile(), "test");
});

afterAll(async () => {
  await handle?.close();
});

describe("suggesting a correction", () => {
  it("waits for review and changes nothing on the site", async () => {
    const result = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: official },
      options,
    );
    expect(result).toMatchObject({ duplicate: false, reference: `C-${result.number}` });
    const row = await product();
    expect(row.specs["storage.read_mbps"]?.value).toBe(3500);
    expect(await pendingContributionCount(handle.db, row.id)).toBe(1);

    const view = await getContribution(handle.db, result.number);
    expect(view).toMatchObject({
      status: "pending",
      currentValue: 3500,
      proposedValue: 3600,
      sourceIsOfficial: true,
      fieldLabel: "Sequential read",
    });
  });

  it("does not queue the same suggestion twice", async () => {
    const body = { kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: forum };
    const first = await submitContribution(handle.db, "acme-speedy-1tb", body, options);
    const second = await submitContribution(handle.db, "acme-speedy-1tb", body, options);
    expect(second).toEqual({ ...first, duplicate: true });
    expect(await listContributions(handle.db, { status: "pending" })).toHaveLength(1);
  });

  it("refuses invalid, pointless and automated suggestions", async () => {
    const submit = (body: unknown, slug = "acme-speedy-1tb") =>
      submitContribution(handle.db, slug, body, options);
    await expect(
      submit({ kind: "spec", field: "storage.read_mbps", value: 3500, sourceUrl: official }),
    ).rejects.toThrow(/already shows/);
    await expect(
      submit({ kind: "spec", field: "cpu.cores", value: 8, sourceUrl: official }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      submit({ kind: "spec", field: "storage.read_mbps", value: "fast", sourceUrl: official }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      submit({
        kind: "spec",
        field: "storage.read_mbps",
        value: 3600,
        sourceUrl: official,
        website: "https://spam.example",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      submit(
        { kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: official },
        "nope",
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await handle.db
      .update(products)
      .set({ recordStatus: "draft" })
      .where(eq(products.slug, "acme-speedy-1tb"));
    await expect(
      submit({ kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: official }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await listContributions(handle.db)).toHaveLength(0);
  });

  it("refuses new suggestions while the review queue is full", async () => {
    await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: forum },
      { maxPending: 1 },
    );
    await expect(
      submitContribution(
        handle.db,
        "acme-speedy-1tb",
        { kind: "spec", field: "storage.read_mbps", value: 3700, sourceUrl: forum },
        { maxPending: 1 },
      ),
    ).rejects.toBeInstanceOf(UnavailableError);
  });
});

describe("reviewing specifications", () => {
  it("records an accepted value from the manufacturer's site as verified, keeping history", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: official },
      options,
    );
    const view = await acceptContribution(handle.db, number, { actor: "reviewer:test" });
    expect(view).toMatchObject({
      status: "accepted",
      appliedValue: 3600,
      reviewedBy: "reviewer:test",
    });

    const row = await product();
    expect(row.specs["storage.read_mbps"]?.value).toBe(3600);
    expect(await selected(row.id, "storage.read_mbps")).toEqual({
      value: 3600,
      verification: "verified",
      confidence: "high",
      sourceUrl: official,
      note: `Contribution C-${number}`,
      sourceKind: "community",
    });
    const history = await handle.db
      .select({ status: specValues.status })
      .from(specValues)
      .where(
        and(eq(specValues.productId, row.id), eq(specValues.attributeKey, "storage.read_mbps")),
      );
    expect(history.map((entry) => entry.status).sort()).toEqual(["selected", "superseded"]);

    await expect(acceptContribution(handle.db, number, { actor: "x" })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("marks values from other sites unverified", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: forum },
      options,
    );
    await acceptContribution(handle.db, number, { actor: "reviewer:test" });
    expect(await selected((await product()).id, "storage.read_mbps")).toMatchObject({
      verification: "unverified",
      confidence: "medium",
    });
  });

  it("keeps an accepted value when the seed is imported again, unless the seed changes", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "spec", field: "storage.capacity_gb", value: 1024, sourceUrl: official },
      options,
    );
    await acceptContribution(handle.db, number, { actor: "reviewer:test" });
    await importCatalog(handle.db, seedFile(), "test");
    expect((await product()).specs["storage.capacity_gb"]?.value).toBe(1024);

    await importCatalog(handle.db, seedFile({ capacity: 2000 }), "test");
    expect((await product()).specs["storage.capacity_gb"]?.value).toBe(2000);
  });

  it("needs the catalog format for values sent as text", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-board-b650",
      {
        kind: "spec",
        field: "motherboard.m2_slots",
        text: "1 x M.2 2280 PCIe 4.0 x4",
        sourceUrl: "https://www.acme.example/b650/spec",
      },
      options,
    );
    await expect(acceptContribution(handle.db, number, { actor: "r" })).rejects.toThrow(
      /catalog format/,
    );
    const value = [{ label: "M2_1", sizes: ["2280"], pcieGen: 4, pcieLanes: 4, sata: false }];
    await expect(
      acceptContribution(handle.db, number, { actor: "r", value: [{ label: "M2_1" }] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await acceptContribution(handle.db, number, { actor: "r", value });
    expect((await product("acme-board-b650")).specs["motherboard.m2_slots"]?.value).toEqual(value);
  });

  it("rejects with a reason and never applies a rejected suggestion", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "spec", field: "storage.read_mbps", value: 9999, sourceUrl: forum },
      options,
    );
    await expect(
      rejectContribution(handle.db, number, { actor: "r", reason: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
    const view = await rejectContribution(handle.db, number, {
      actor: "r",
      reason: "the source shows 3500 MB/s",
    });
    expect(view).toMatchObject({ status: "rejected", reviewNote: "the source shows 3500 MB/s" });
    await expect(acceptContribution(handle.db, number, { actor: "r" })).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect((await product()).specs["storage.read_mbps"]?.value).toBe(3500);
  });
});

describe("reviewing product details", () => {
  it("corrects a name, keeps the address, and survives re-imports of the old name", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "product", field: "name", value: "Speedy Pro 1TB", sourceUrl: official },
      options,
    );
    await acceptContribution(handle.db, number, { actor: "r" });
    let row = await product();
    expect(row.name).toBe("Speedy Pro 1TB");
    expect(row.searchText).toContain("pro");
    expect(row.corrections.name).toMatchObject({ from: "Speedy 1TB", to: "Speedy Pro 1TB" });

    await importCatalog(handle.db, seedFile(), "test");
    row = await product();
    expect(row.name).toBe("Speedy Pro 1TB");

    await importCatalog(handle.db, seedFile({ name: "Speedy Max 1TB" }), "test");
    const [renamed] = await handle.db
      .select()
      .from(products)
      .where(eq(products.modelNumber, "AC-SP1T"));
    expect(renamed?.name).toBe("Speedy Max 1TB");
    expect(renamed?.corrections.name).toBeUndefined();
  });

  it("finds the corrected product when the seed still has the old part number", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "product", field: "modelNumber", value: "AC-SP1T-B", sourceUrl: official },
      options,
    );
    await acceptContribution(handle.db, number, { actor: "r" });
    await importCatalog(handle.db, seedFile(), "test");
    const rows = await handle.db
      .select({ modelNumber: products.modelNumber })
      .from(products)
      .where(eq(products.categoryCode, "storage"));
    expect(rows).toEqual([{ modelNumber: "AC-SP1T-B" }]);
  });

  it("refuses a part number another product already has", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "product", field: "modelNumber", value: "AC-B650", sourceUrl: official },
      options,
    );
    await expect(acceptContribution(handle.db, number, { actor: "r" })).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect((await getContribution(handle.db, number)).status).toBe("pending");
  });

  it("closes a report as fixed without changing data", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "report", field: "photo", text: "The photo shows the 2TB model with a heatsink." },
      options,
    );
    const view = await acceptContribution(handle.db, number, { actor: "r", note: "photo removed" });
    expect(view).toMatchObject({
      status: "accepted",
      appliedValue: null,
      reviewNote: "photo removed",
    });
  });
});

describe("open dataset", () => {
  it("publishes published products with each value's provenance", async () => {
    const { number } = await submitContribution(
      handle.db,
      "acme-speedy-1tb",
      { kind: "spec", field: "storage.read_mbps", value: 3600, sourceUrl: official },
      options,
    );
    await acceptContribution(handle.db, number, { actor: "r" });
    await handle.db
      .update(products)
      .set({ recordStatus: "draft" })
      .where(eq(products.slug, "acme-board-b650"));

    const dataset = await buildOpenDataset(handle.db, new Date("2026-12-14T00:00:00Z"));
    expect(dataset.license.id).toBe("CC-BY-SA-4.0");
    expect(dataset.products.map((item) => item.slug)).toEqual(["acme-speedy-1tb"]);
    const speedy = dataset.products[0]!;
    expect(speedy).toMatchObject({ manufacturer: "acme", modelNumber: "AC-SP1T" });
    expect(speedy.specs["storage.read_mbps"]).toEqual({
      value: 3600,
      verification: "verified",
      confidence: "high",
      source: { kind: "community", name: "Community contributions (reviewed)" },
      sourceUrl: official,
    });
    expect(speedy.specs["storage.capacity_gb"]?.source.kind).toBe("curated_seed");
    expect(dataset.counts).toMatchObject({ products: 1, manufacturers: 1 });

    const csv = categoryCsv(dataset, "storage").split("\r\n");
    expect(csv[0]).toMatch(/^slug,manufacturer,name,part_number,official_page,storage\.type,/);
    expect(csv[1]).toMatch(/^acme-speedy-1tb,acme,Speedy 1TB,AC-SP1T,,/);
  });

  it("writes CSV that spreadsheets cannot run as formulas", () => {
    const csv = categoryCsv(
      {
        attributes: [{ key: "x.a", category: "x", label: "A", unit: null, critical: false }],
        products: [
          {
            slug: "s",
            category: "x",
            manufacturer: "m",
            name: '=HYPERLINK("evil")',
            modelNumber: "a,b",
            officialUrl: null,
            specs: { "x.a": { value: ["DDR4", "DDR5"] } },
          },
        ],
      } as never,
      "x",
    );
    expect(csv.split("\r\n")[1]).toBe(`s,m,"'=HYPERLINK(""evil"")","a,b",,DDR4; DDR5`);
  });
});

describe("source links in data files", () => {
  it("records a link per value, and adding one later is kept as a change", async () => {
    const file = seedFile();
    const withLinks = {
      ...file,
      products: file.products.map((item, index) =>
        index === 0
          ? {
              ...item,
              specSources: { "storage.read_mbps": "https://www.acme.example/speedy/spec" },
            }
          : item,
      ),
    };
    const report = await importCatalog(handle.db, withLinks, "test");
    expect(report.specsSuperseded).toBe(1);
    const row = await product();
    expect((await selected(row.id, "storage.read_mbps"))?.sourceUrl).toBe(
      "https://www.acme.example/speedy/spec",
    );
    const again = await importCatalog(handle.db, withLinks, "test");
    expect(again.specsInserted).toBe(0);
  });

  it("refuses a link for a value the file does not have", async () => {
    const file = seedFile();
    const broken = {
      ...file,
      products: file.products.map((item) => ({
        ...item,
        specSources: { "storage.rpm": "https://www.acme.example/x" },
      })),
    };
    await expect(importCatalog(handle.db, broken, "test")).rejects.toBeInstanceOf(ValidationError);
  });
});
