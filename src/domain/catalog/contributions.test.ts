import { describe, expect, it } from "vitest";
import { getAttribute } from "../hardware/attributes";
import type { CategoryCode } from "../hardware/categories";
import {
  checkContribution,
  ContributionInput,
  contributionReference,
  isOfficialSource,
  specFieldsForCategory,
  valueInputFor,
} from "./contributions";

const cpu: { category: CategoryCode; manufacturerName: string } = {
  category: "cpu",
  manufacturerName: "AMD",
};
const source = "https://www.amd.com/en/products/processors/desktops/ryzen.html";

function check(raw: unknown, product = cpu) {
  return checkContribution(ContributionInput.parse(raw), product);
}

describe("valueInputFor", () => {
  it.each([
    ["cpu.socket", "enum"],
    ["cpu.cores", "number"],
    ["cpu.integrated_graphics", "boolean"],
    ["cpu.memory_types", "enum-list"],
    ["cpu.codename", "text"],
    ["cooler.radiator_mm", "enum"],
    ["motherboard.m2_slots", "structured"],
    ["case.radiator_support", "structured"],
  ] as const)("%s is entered as %s", (key, kind) => {
    expect(valueInputFor(getAttribute(key)).kind).toBe(kind);
  });

  it("knows integers from decimals and lists numeric options", () => {
    expect(valueInputFor(getAttribute("cpu.cores"))).toEqual({ kind: "number", integer: true });
    expect(valueInputFor(getAttribute("cpu.base_clock_ghz"))).toEqual({
      kind: "number",
      integer: false,
    });
    const radiator = valueInputFor(getAttribute("cooler.radiator_mm"));
    expect(radiator.kind === "enum" && radiator.options).toContain(240);
  });

  it("offers only the category's own specifications", () => {
    const fields = specFieldsForCategory("cpu");
    expect(fields.length).toBeGreaterThan(10);
    expect(fields.every((field) => field.key.startsWith("cpu."))).toBe(true);
    expect(fields.find((field) => field.key === "cpu.tdp_w")?.unit).toBe("W");
  });
});

describe("checkContribution", () => {
  it("accepts a typed value with a source", () => {
    const result = check({ kind: "spec", field: "cpu.cores", value: 8, sourceUrl: source });
    expect(result).toEqual({
      ok: true,
      contribution: {
        kind: "spec",
        field: "cpu.cores",
        value: 8,
        text: null,
        sourceUrl: source,
        note: null,
      },
    });
  });

  it("rejects values of the wrong type or outside the vocabulary", () => {
    expect(check({ kind: "spec", field: "cpu.cores", value: "eight", sourceUrl: source }).ok).toBe(
      false,
    );
    expect(
      check({ kind: "spec", field: "cpu.socket", value: "LGA 1700", sourceUrl: source }).ok,
    ).toBe(false);
    expect(check({ kind: "spec", field: "cpu.cores", value: -2, sourceUrl: source }).ok).toBe(
      false,
    );
  });

  it("rejects a specification of another category or an unknown key", () => {
    const result = check({ kind: "spec", field: "gpu.vram_gb", value: 8, sourceUrl: source });
    expect(result.ok).toBe(false);
    expect(check({ kind: "spec", field: "cpu.magic", value: 1, sourceUrl: source }).ok).toBe(false);
  });

  it("requires a source link for values", () => {
    expect(
      ContributionInput.safeParse({ kind: "spec", field: "cpu.cores", value: 8 }).success,
    ).toBe(false);
    for (const sourceUrl of ["javascript:alert(1)", "ftp://amd.com/x", "not a link"])
      expect(
        ContributionInput.safeParse({ kind: "spec", field: "cpu.cores", value: 8, sourceUrl })
          .success,
      ).toBe(false);
  });

  it("takes structured values as text for the reviewer", () => {
    const board = { category: "motherboard" as const, manufacturerName: "ASUS" };
    const missing = check(
      { kind: "spec", field: "motherboard.m2_slots", value: [1], sourceUrl: source },
      board,
    );
    expect(missing.ok).toBe(false);
    const result = check(
      {
        kind: "spec",
        field: "motherboard.m2_slots",
        text: "2 x M.2 (PCIe 4.0 x4), 1 x M.2 (PCIe 3.0 x4)",
        sourceUrl: source,
      },
      board,
    );
    expect(result.ok && result.contribution.value).toBeNull();
    expect(result.ok && result.contribution.text).toContain("PCIe 4.0");
  });

  it("checks product names against the official naming rule", () => {
    const bad = check({
      kind: "product",
      field: "name",
      value: "Ryzen 5 5600G Best Price in BD",
      sourceUrl: source,
    });
    expect(bad.ok).toBe(false);
    const repeated = check({
      kind: "product",
      field: "name",
      value: "AMD Ryzen 5 5600G",
      sourceUrl: source,
    });
    expect(repeated.ok).toBe(false);
    const good = check({
      kind: "product",
      field: "name",
      value: "Ryzen 5 5600G",
      sourceUrl: source,
    });
    expect(good.ok).toBe(true);
  });

  it("validates part numbers, official links and dates", () => {
    expect(
      check({ kind: "product", field: "modelNumber", value: "100-100000252BOX", sourceUrl: source })
        .ok,
    ).toBe(true);
    expect(
      check({ kind: "product", field: "modelNumber", value: "<b>x</b>", sourceUrl: source }).ok,
    ).toBe(false);
    expect(
      check({ kind: "product", field: "releaseDate", value: "April 2021", sourceUrl: source }).ok,
    ).toBe(false);
    expect(
      check({ kind: "product", field: "manufacturerUrl", value: "javascript:x", sourceUrl: source })
        .ok,
    ).toBe(false);
  });

  it("cleans text and keeps reports without a source", () => {
    const result = check({
      kind: "report",
      field: "shop-price",
      text: "  Star Tech shows\u0000 a different   price today  ",
    });
    expect(result).toEqual({
      ok: true,
      contribution: {
        kind: "report",
        field: "shop-price",
        value: null,
        text: "Star Tech shows a different price today",
        sourceUrl: null,
        note: null,
      },
    });
    expect(
      ContributionInput.safeParse({ kind: "report", field: "other", text: "bad" }).success,
    ).toBe(false);
  });
});

describe("isOfficialSource", () => {
  const amd = ["https://www.amd.com", null];
  it("accepts the manufacturer's site and its subdomains", () => {
    expect(isOfficialSource("https://www.amd.com/en/products/cpu/x", amd)).toBe(true);
    expect(isOfficialSource("https://rog.asus.com/motherboards/x", ["https://www.asus.com"])).toBe(
      true,
    );
    expect(isOfficialSource("https://msi.com/x", ["https://us.msi.com/"])).toBe(true);
  });

  it("rejects other sites and look-alikes", () => {
    expect(isOfficialSource("https://www.startech.com.bd/amd-ryzen", amd)).toBe(false);
    expect(isOfficialSource("https://amd.com.evil.example/x", amd)).toBe(false);
    expect(isOfficialSource("https://notamd.com/x", amd)).toBe(false);
    expect(isOfficialSource("https://com.bd/x", ["https://www.asus.com.bd"])).toBe(false);
    expect(isOfficialSource(null, amd)).toBe(false);
  });
});

it("formats public references", () => {
  expect(contributionReference(42)).toBe("C-42");
});
