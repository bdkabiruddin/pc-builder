import { describe, expect, it } from "vitest";
import { build, compatibleSystem, component, reference } from "@tests/factories/components";
import { findingsFor } from "@tests/support/compat";
import { evaluateCompatibility } from "./engine";
import { defineRule } from "./rule";

describe("evaluateCompatibility", () => {
  it("returns an empty verdict for an empty build", () => {
    const { report } = evaluateCompatibility({ components: [] });
    expect(report.verdict).toBe("empty");
    expect(report.findings).toHaveLength(0);
  });

  it("reports a fully specified matching system as compatible", () => {
    const { report } = evaluateCompatibility(compatibleSystem());
    const problems = report.findings.filter((finding) => finding.status !== "compatible");
    expect(problems).toEqual([]);
    expect(report.verdict).toBe("compatible");
    expect(report.errors).toEqual([]);
    expect(report.engineVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("never reports compatible when a critical specification is missing", () => {
    const system = build(
      reference.cpu(),
      reference.board({ "motherboard.cpu_support": [{ family: "Ryzen 9000" }] }),
      reference.memory({ "memory.speed_mts": 5600 }),
      reference.gpu({ "gpu.length_mm": undefined }),
      reference.cooler(),
      reference.nvme(),
      reference.pcCase(),
      reference.psu(),
    );
    const { report } = evaluateCompatibility(system);
    expect(report.verdict).toBe("unverified");
    const finding = report.findings.find((item) => item.ruleId === "gpu.case-length");
    expect(finding?.status).toBe("unknown");
    expect(finding?.missing.map((missing) => missing.attribute)).toEqual(["gpu.length_mm"]);
    expect(finding?.confidence).toBe("low");
  });

  it("orders findings worst-first", () => {
    const system = build(
      reference.cpu({ "cpu.socket": "LGA1700" }),
      reference.board(),
      reference.memory(),
    );
    const { report } = evaluateCompatibility(system);
    expect(report.findings[0]?.status).toBe("incompatible");
    expect(report.verdict).toBe("incompatible");
  });

  it("caps finding confidence at medium when evidence is unverified", () => {
    const cpu = component(
      "cpu",
      "Unverified CPU",
      { "cpu.socket": "AM5" },
      { verification: "unverified" },
    );
    const board = reference.board();
    const [finding] = findingsFor(build(cpu, board), "cpu.socket");
    expect(finding?.status).toBe("compatible");
    expect(finding?.confidence).toBe("medium");
    expect(finding?.evidence.find((item) => item.attribute === "cpu.socket")?.verification).toBe(
      "unverified",
    );
  });

  it("isolates a failing rule as an unknown finding and records the error", () => {
    const broken = defineRule({
      id: "test.broken",
      version: 1,
      group: "case",
      title: "Broken rule",
      description: "Always throws",
      severity: "critical",
      references: [],
      defaults: {},
      evaluate() {
        throw new Error("boom");
      },
    });
    const { report } = evaluateCompatibility(build(reference.cpu()), { rules: [broken] });
    expect(report.errors).toEqual([{ ruleId: "test.broken", message: "boom" }]);
    expect(report.findings[0]?.status).toBe("unknown");
    expect(report.verdict).toBe("unverified");
  });

  it("skips disabled rules and applies parameter overrides", () => {
    const system = build(reference.gpu({ "gpu.length_mm": 355 }), reference.pcCase());
    expect(findingsFor(system, "gpu.case-length")[0]?.status).toBe("attention");
    const relaxed = findingsFor(system, "gpu.case-length", {
      settings: { "gpu.case-length": { params: { tightMarginMm: 2 } } },
    });
    expect(relaxed[0]?.status).toBe("compatible");
    const { report } = evaluateCompatibility(system, {
      settings: { "gpu.case-length": { enabled: false } },
    });
    expect(report.rulesDisabled).toContain("gpu.case-length");
    expect(report.findings.some((finding) => finding.ruleId === "gpu.case-length")).toBe(false);
  });

  it("applies severity overrides from settings", () => {
    const system = build(reference.gpu({ "gpu.length_mm": undefined }), reference.pcCase());
    const { report } = evaluateCompatibility(system, {
      settings: { "gpu.case-length": { severity: "minor" } },
    });
    expect(report.findings.find((finding) => finding.ruleId === "gpu.case-length")?.severity).toBe(
      "minor",
    );
    expect(report.verdict).not.toBe("unverified");
    expect(report.minorUnknowns).toBeGreaterThan(0);
  });

  it("stamps rule versions on evaluated rules", () => {
    const { report } = evaluateCompatibility(compatibleSystem());
    expect(report.rulesEvaluated.find((rule) => rule.id === "cpu.socket")).toEqual({
      id: "cpu.socket",
      version: 1,
    });
    expect(report.rulesNotApplicable).toContain("display.output");
  });
});
