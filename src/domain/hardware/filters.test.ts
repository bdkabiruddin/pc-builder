import { describe, expect, it } from "vitest";
import { component, reference } from "@tests/factories/components";
import {
  computeFacets,
  facetById,
  facetsForCategory,
  facetValue,
  filterSelectionToParams,
  matchesFilters,
  parseFilterParams,
  parseSpecSort,
  specSortOptions,
} from "./filters";

const p = (pairs: [string, string][]) => pairs;

describe("facet definitions", () => {
  it("derives facets from the registry plus derived counts", () => {
    const ids = facetsForCategory("motherboard").map((facet) => facet.id);
    expect(ids).toContain("motherboard.socket");
    expect(ids).toContain("motherboard.m2_slot_count");
    expect(ids).not.toContain("motherboard.cpu_support");
    expect(facetById("gpu", "gpu.length_mm")?.kind).toBe("range");
    expect(facetById("cpu_cooler", "cooler.sockets")?.kind).toBe("multi");
  });
});

describe("parseFilterParams", () => {
  it("parses values, ranges and booleans and ignores junk", () => {
    const selection = parseFilterParams(
      "cpu",
      p([
        ["f.cpu.socket", "AM5"],
        ["f.cpu.socket", "AM4"],
        ["f.cpu.socket", ""],
        ["f.cpu.cores.min", "8"],
        ["f.cpu.cores.max", "abc"],
        ["f.cpu.integrated_graphics", "true"],
        ["f.cpu.not_a_facet", "x"],
        ["f.gpu.length_mm.min", "200"],
        ["q", "ryzen"],
      ]),
    );
    expect(selection).toEqual({
      "cpu.socket": { kind: "values", values: ["AM4", "AM5"] },
      "cpu.cores": { kind: "range", min: 8 },
      "cpu.integrated_graphics": { kind: "boolean", value: true },
    });
  });

  it("treats yes+no as no constraint and round-trips through params", () => {
    expect(
      parseFilterParams(
        "cpu",
        p([
          ["f.cpu.unlocked", "true"],
          ["f.cpu.unlocked", "false"],
        ]),
      ),
    ).toEqual({});
    const selection = parseFilterParams(
      "gpu",
      p([
        ["f.gpu.length_mm.max", "300"],
        ["f.gpu.chip_vendor", "AMD"],
      ]),
    );
    expect(parseFilterParams("gpu", filterSelectionToParams(selection))).toEqual(selection);
  });
});

describe("matching", () => {
  const facets = facetsForCategory("gpu");
  const short = reference.gpu({ "gpu.length_mm": 240 });
  const long = reference.gpu({ "gpu.length_mm": 330 });
  const unknown = reference.gpu({ "gpu.length_mm": undefined });

  it("applies ranges inclusively and never matches unknown values", () => {
    const selection = parseFilterParams("gpu", p([["f.gpu.length_mm.max", "300"]]));
    expect(matchesFilters(facets, selection, short.specs)).toBe(true);
    expect(matchesFilters(facets, selection, long.specs)).toBe(false);
    expect(matchesFilters(facets, selection, unknown.specs)).toBe(false);
    expect(
      matchesFilters(
        facets,
        parseFilterParams("gpu", p([["f.gpu.length_mm.min", "240"]])),
        short.specs,
      ),
    ).toBe(true);
  });

  it("matches multi-valued attributes when any selected value is present", () => {
    const coolerFacets = facetsForCategory("cpu_cooler");
    const selection = parseFilterParams(
      "cpu_cooler",
      p([
        ["f.cooler.sockets", "LGA1851"],
        ["f.cooler.sockets", "AM5"],
      ]),
    );
    expect(matchesFilters(coolerFacets, selection, reference.cooler().specs)).toBe(true);
    expect(
      matchesFilters(
        coolerFacets,
        selection,
        reference.cooler({ "cooler.sockets": ["LGA1700"] }).specs,
      ),
    ).toBe(false);
  });

  it("matches numeric enum values by their string form", () => {
    const selection = parseFilterParams("memory", p([["f.memory.module_count", "2"]]));
    expect(matchesFilters(facetsForCategory("memory"), selection, reference.memory().specs)).toBe(
      true,
    );
  });

  it("computes derived counts", () => {
    const board = reference.board();
    expect(facetValue(facetById("motherboard", "motherboard.m2_slot_count")!, board.specs)).toBe(3);
    expect(facetValue(facetById("motherboard", "motherboard.x16_slot_count")!, board.specs)).toBe(
      2,
    );
    expect(
      facetValue(
        facetById("motherboard", "motherboard.m2_slot_count")!,
        reference.board({ "motherboard.m2_slots": undefined }).specs,
      ),
    ).toBeUndefined();
  });
});

describe("computeFacets", () => {
  const products = [
    component("gpu", "A", { "gpu.chip_vendor": "NVIDIA", "gpu.length_mm": 240, "gpu.vram_gb": 12 }),
    component("gpu", "B", { "gpu.chip_vendor": "NVIDIA", "gpu.length_mm": 304, "gpu.vram_gb": 24 }),
    component("gpu", "C", { "gpu.chip_vendor": "AMD", "gpu.length_mm": 267 }),
    component("gpu", "D", { "gpu.chip_vendor": "Intel" }),
  ].map((product) => product.specs);

  it("counts options with every other filter applied and reports unknowns", () => {
    const selection = parseFilterParams(
      "gpu",
      p([
        ["f.gpu.chip_vendor", "NVIDIA"],
        ["f.gpu.length_mm.max", "280"],
      ]),
    );
    const facets = computeFacets(facetsForCategory("gpu"), selection, products);
    const vendor = facets.find((facet) => facet.id === "gpu.chip_vendor")!;
    // Vendor counts ignore the vendor filter itself but apply the length filter (A and C fit).
    expect(vendor.options.map((option) => [option.value, option.count, option.selected])).toEqual([
      ["AMD", 1, false],
      ["NVIDIA", 1, true],
    ]);
    const length = facets.find((facet) => facet.id === "gpu.length_mm")!;
    expect(length.range).toEqual({ min: 240, max: 304 });
    expect(length.knownCount).toBe(2);
    expect(length.unknownCount).toBe(0);
    expect(length.selectedRange).toEqual({ max: 280 });
    const vram = facets.find((facet) => facet.id === "gpu.vram_gb")!;
    expect(vram.knownCount).toBe(1);
    expect(vram.unknownCount).toBe(0);
  });

  it("keeps selected options visible even when no product matches", () => {
    const selection = parseFilterParams("gpu", p([["f.gpu.chip_vendor", "Matrox"]]));
    const vendor = computeFacets(facetsForCategory("gpu"), selection, products).find(
      (facet) => facet.id === "gpu.chip_vendor",
    )!;
    expect(vendor.options.find((option) => option.value === "Matrox")).toMatchObject({
      count: 0,
      selected: true,
    });
  });
});

describe("spec sorting", () => {
  it("offers numeric non-derived facets in both directions", () => {
    expect(specSortOptions("gpu").map((option) => option.value)).toContain("gpu.vram_gb.desc");
    expect(parseSpecSort("gpu", "gpu.vram_gb.asc")?.direction).toBe("asc");
    expect(parseSpecSort("gpu", "gpu.output_count.desc")).toBeUndefined();
    expect(parseSpecSort("gpu", "cpu.cores.desc")).toBeUndefined();
  });
});
