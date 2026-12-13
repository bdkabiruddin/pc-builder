import { describe, expect, it } from "vitest";
import { build, compatibleSystem, component, item, reference } from "@tests/factories/components";
import { estimatePower, POWER_MODEL } from "./power";

describe("estimatePower", () => {
  it("sums spec, derived and modeled lines and rounds the recommendation", () => {
    const estimate = estimatePower(compatibleSystem());
    // CPU 88 (spec) + GPU 220 (spec) + board 40 + 2×DDR5 12 + NVMe 7 + cooler fan 3 + 2 case fans 6 + USB 10
    expect(estimate.sustainedW).toBe(386);
    expect(estimate.recommendedPsuW).toBe(500);
    expect(estimate.gpuVendorRecommendationW).toBe(650);
    expect(estimate.modelVersion).toBe(POWER_MODEL.version);
    expect(estimate.lines.find((line) => line.category === "cpu")?.basis).toBe("spec");
    expect(estimate.lines.find((line) => line.category === "motherboard")?.basis).toBe("modeled");
  });

  it("derives AMD AM5 package power from TDP when max power is missing", () => {
    const estimate = estimatePower(
      build(reference.cpu({ "cpu.max_power_w": undefined, "cpu.tdp_w": 120 })),
    );
    const cpu = estimate.lines.find((line) => line.category === "cpu");
    expect(cpu?.basis).toBe("derived");
    expect(cpu?.totalWatts).toBe(162);
    expect(cpu?.confidence).toBe("medium");
  });

  it("does not guess Intel package power from TDP", () => {
    const estimate = estimatePower(
      build(
        reference.cpu({
          "cpu.vendor": "Intel",
          "cpu.socket": "LGA1700",
          "cpu.max_power_w": undefined,
        }),
      ),
    );
    expect(estimate.sustainedW).toBeNull();
    expect(estimate.recommendedPsuW).toBeNull();
    expect(estimate.unknownLines).toHaveLength(1);
    expect(estimate.knownW).toBe(10);
  });

  it("treats a missing GPU board power as unknown", () => {
    const estimate = estimatePower(
      build(reference.cpu(), reference.gpu({ "gpu.board_power_w": undefined })),
    );
    expect(estimate.sustainedW).toBeNull();
    expect(estimate.confidence).toBe("low");
  });

  it("multiplies quantities and fan packs", () => {
    const fans = component("case_fan", "3-pack", { "fan.size_mm": 120, "fan.pack_count": 3 });
    const estimate = estimatePower(build(item(reference.gpu(), 2), item(fans, 2)));
    expect(estimate.lines.find((line) => line.category === "gpu")?.totalWatts).toBe(440);
    expect(estimate.lines.find((line) => line.category === "case_fan")?.totalWatts).toBe(18);
  });

  it("adds the pump for liquid coolers and uses class values for drives", () => {
    const aio = component("cpu_cooler", "AIO", { "cooler.type": "liquid", "cooler.fan_count": 3 });
    const gen5 = reference.nvme({ "storage.pcie_gen": 5 });
    const estimate = estimatePower(build(aio, gen5, reference.hdd()));
    expect(estimate.lines.find((line) => line.category === "cpu_cooler")?.totalWatts).toBe(
      3 * POWER_MODEL.fanW + POWER_MODEL.pumpW,
    );
    expect(
      estimate.lines.filter((line) => line.category === "storage").map((line) => line.totalWatts),
    ).toEqual([POWER_MODEL.nvmeGen5W, POWER_MODEL.hddW]);
  });

  it("returns no lines for an empty build", () => {
    const estimate = estimatePower({ components: [] });
    expect(estimate.lines).toEqual([]);
    expect(estimate.sustainedW).toBe(0);
  });
});
