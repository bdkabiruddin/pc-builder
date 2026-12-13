import { describe, expect, it } from "vitest";
import { component, fact, reference } from "@tests/factories/components";
import {
  ATTRIBUTES,
  attributesForCategory,
  listAttributes,
  parseAttributeValue,
} from "./attributes";
import { CATEGORIES, CATEGORY_CODES, categoryBySlug } from "./categories";
import { formatSpecValue } from "./format";
import { computeCompleteness, effectiveConfidence } from "./spec-sheet";

describe("attribute registry", () => {
  it("prefixes every key consistently within its category", () => {
    const prefixes = new Map<string, Set<string>>();
    for (const attribute of listAttributes()) {
      const prefix = attribute.key.split(".")[0]!;
      if (!prefixes.has(attribute.category)) prefixes.set(attribute.category, new Set());
      prefixes.get(attribute.category)!.add(prefix);
    }
    for (const [category, set] of prefixes) expect(set.size, category).toBe(1);
  });

  it("defines attributes for every category", () => {
    for (const code of CATEGORY_CODES)
      expect(attributesForCategory(code).length, code).toBeGreaterThan(0);
  });

  it("has unique category slugs", () => {
    const slugs = CATEGORY_CODES.map((code) => CATEGORIES[code].slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(categoryBySlug("gpus")?.code).toBe("gpu");
  });

  it("validates without coercion", () => {
    expect(parseAttributeValue("gpu.length_mm", 300)).toEqual({ ok: true, value: 300 });
    expect(parseAttributeValue("gpu.length_mm", "300").ok).toBe(false);
    expect(parseAttributeValue("cpu.socket", "LGA 1700").ok).toBe(false);
    expect(parseAttributeValue("cpu.cores", 8.5).ok).toBe(false);
    expect(parseAttributeValue("nope.nothing", 1)).toEqual({
      ok: false,
      error: 'Unknown attribute "nope.nothing"',
    });
  });

  it("validates structured values with a useful path", () => {
    const result = parseAttributeValue("motherboard.m2_slots", [
      { label: "M2_1", sizes: ["2281"], sata: false },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("motherboard.m2_slots at 0.sizes.0");
    expect(
      parseAttributeValue("motherboard.m2_slots", [
        { label: "M2_1", sizes: ["2280"], sata: false, disables: ["sata:1", "bogus"] },
      ]).ok,
    ).toBe(false);
  });

  it("formats values for display", () => {
    expect(formatSpecValue("gpu.length_mm", 304)).toBe("304 mm");
    expect(formatSpecValue("cpu.integrated_graphics", true)).toBe("Yes");
    expect(formatSpecValue("cpu.boost_clock_ghz", 5.4)).toBe("5.4 GHz");
    expect(formatSpecValue("motherboard.eps_connectors", ["8", "4"])).toBe("8-pin + 4-pin");
    expect(formatSpecValue("case.radiator_support", { front: [240, 360], top: [] })).toBe(
      "front: 240/360 mm",
    );
    expect(
      formatSpecValue("gpu.outputs", [{ type: "DisplayPort", version: "1.4a", count: 3 }]),
    ).toBe("3× DisplayPort 1.4a");
    expect(Object.keys(ATTRIBUTES).length).toBeGreaterThan(150);
  });
});

describe("spec facts", () => {
  it("caps confidence by verification and source", () => {
    expect(effectiveConfidence(fact(1))).toBe("high");
    expect(effectiveConfidence(fact(1, { verification: "unverified" }))).toBe("medium");
    expect(effectiveConfidence(fact(1, { verification: "disputed" }))).toBe("low");
    expect(effectiveConfidence(fact(1, { sourceKind: "community" }))).toBe("low");
  });

  it("scores completeness over applicable critical attributes", () => {
    const full = computeCompleteness(reference.cooler({ "cooler.radiator_mm": undefined }));
    expect(full.missingCritical).toEqual([]);
    expect(full.score).toBe(1);
    const sparse = computeCompleteness(component("cpu", "Sparse", { "cpu.socket": "AM5" }));
    expect(sparse.score).toBeLessThan(0.2);
    expect(sparse.missingCritical).toContain("cpu.max_power_w");
    expect(sparse.verifiedShare).toBe(1);
  });
});
