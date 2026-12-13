import { describe, expect, it } from "vitest";
import { component, reference } from "@tests/factories/components";
import { compareComponents, ComparisonError } from "./compare";

describe("compareComponents", () => {
  it("marks differences and the best value for objective attributes", () => {
    const a = reference.gpu({ "gpu.vram_gb": 12, "gpu.board_power_w": 200 });
    const b = reference.gpu({ "gpu.vram_gb": 16, "gpu.board_power_w": 263 });
    const comparison = compareComponents([a, b]);
    const vram = comparison.rows.find((row) => row.key === "gpu.vram_gb")!;
    expect(vram.differs).toBe(true);
    expect(vram.best).toEqual([1]);
    // Board power has no objective "better" direction.
    expect(comparison.rows.find((row) => row.key === "gpu.board_power_w")!.best).toEqual([]);
    expect(comparison.rows.find((row) => row.key === "gpu.length_mm")!.differs).toBe(false);
  });

  it("treats unknown values as different and never as best", () => {
    const a = reference.gpu({ "gpu.vram_gb": 12 });
    const b = reference.gpu({ "gpu.vram_gb": undefined });
    const row = compareComponents([a, b]).rows.find((entry) => entry.key === "gpu.vram_gb")!;
    expect(row.cells[1]).toBeNull();
    expect(row.differs).toBe(true);
    expect(row.best).toEqual([]);
  });

  it("omits attributes unknown for every product and prefers lower CAS latency", () => {
    const a = reference.memory({ "memory.cas_latency": 30 });
    const b = reference.memory({ "memory.cas_latency": 36 });
    const comparison = compareComponents([a, b]);
    expect(comparison.rows.some((row) => row.key === "memory.timings")).toBe(false);
    expect(comparison.rows.find((row) => row.key === "memory.cas_latency")!.best).toEqual([0]);
  });

  it("rejects invalid selections", () => {
    expect(() => compareComponents([reference.gpu()])).toThrow(ComparisonError);
    expect(() => compareComponents([reference.gpu(), reference.cpu()])).toThrow(/same category/);
    const gpus = Array.from({ length: 5 }, (_, index) => component("gpu", `G${index}`, {}));
    expect(() => compareComponents(gpus)).toThrow(/at most 4/);
  });
});
