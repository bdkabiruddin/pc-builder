import { describe, expect, it } from "vitest";
import { build, reference } from "@tests/factories/components";
import { evaluateCompatibility } from "./engine";
import { statusForItem } from "./item-status";

describe("statusForItem", () => {
  it("returns the worst blocking status involving the item", () => {
    const cpu = reference.cpu({ "cpu.socket": "LGA1700" });
    const system = build(cpu, reference.board(), reference.memory());
    const { report } = evaluateCompatibility(system);
    const result = statusForItem(report.findings, system.components[0]!.itemId);
    expect(result.status).toBe("incompatible");
    expect(result.finding?.ruleId).toBe("cpu.socket");
    expect(result.issues).toBeGreaterThan(0);
  });

  it("can ignore findings about the item alone", () => {
    const cpu = reference.cpu({ "cpu.integrated_graphics": false });
    const system = build(cpu);
    const { report } = evaluateCompatibility(system);
    const itemId = system.components[0]!.itemId;
    expect(statusForItem(report.findings, itemId).status).toBe("incompatible");
    expect(statusForItem(report.findings, itemId, { interactionsOnly: true }).status).toBeNull();
  });

  it("does not flag items for minor unknowns", () => {
    const system = build(reference.cooler(), reference.memory({ "memory.height_mm": undefined }));
    const { report } = evaluateCompatibility(system);
    expect(statusForItem(report.findings, system.components[1]!.itemId).status).toBeNull();
  });
});
