import { describe, expect, it } from "vitest";
import { build, compatibleSystem, item, reference } from "@tests/factories/components";
import { onlyFinding, statusOf } from "@tests/support/compat";

describe("psu.capacity", () => {
  it("is compatible with headroom", () => {
    expect(statusOf(compatibleSystem(), "psu.capacity")).toBe("compatible");
  });

  it("requires attention below the recommended capacity", () => {
    const system = build(
      reference.cpu(),
      reference.gpu({ "gpu.board_power_w": 320 }),
      reference.psu({ "psu.wattage_w": 500 }),
    );
    expect(statusOf(system, "psu.capacity")).toBe("attention");
  });

  it("is incompatible below the sustained load", () => {
    const system = build(
      reference.cpu(),
      item(reference.gpu({ "gpu.board_power_w": 450 }), 2),
      reference.psu({ "psu.wattage_w": 750 }),
    );
    expect(statusOf(system, "psu.capacity")).toBe("incompatible");
  });

  it("is unknown when a component's power is unknown", () => {
    const system = build(
      reference.cpu({ "cpu.max_power_w": undefined, "cpu.vendor": "Intel" }),
      reference.psu(),
    );
    const finding = onlyFinding(system, "psu.capacity");
    expect(finding.status).toBe("unknown");
    expect(finding.explanation).toContain("Test Ryzen 7 9700X");
  });
});

describe("psu.gpu-recommendation", () => {
  it("flags PSUs below the vendor recommendation", () => {
    expect(
      statusOf(
        build(reference.gpu({ "gpu.recommended_psu_w": 1000 }), reference.psu()),
        "psu.gpu-recommendation",
      ),
    ).toBe("attention");
  });
});

describe("psu.gpu-connectors", () => {
  const highPowerGpu = (overrides = {}) =>
    reference.gpu({
      "gpu.pcie_8pin_count": 0,
      "gpu.12v_2x6_count": 1,
      "gpu.board_power_w": 450,
      "gpu.power_adapter_included": true,
      ...overrides,
    });

  it("is compatible with enough 8-pin connectors", () => {
    expect(statusOf(build(reference.gpu(), reference.psu()), "psu.gpu-connectors")).toBe(
      "compatible",
    );
  });

  it("is incompatible with too few 8-pin connectors", () => {
    expect(
      statusOf(
        build(
          reference.gpu({ "gpu.pcie_8pin_count": 3 }),
          reference.psu({ "psu.pcie_8pin_count": 2 }),
        ),
        "psu.gpu-connectors",
      ),
    ).toBe("incompatible");
  });

  it("counts 6-pin inputs against 6+2 connectors", () => {
    const gpu = reference.gpu({ "gpu.pcie_8pin_count": 1, "gpu.pcie_6pin_count": 1 });
    expect(
      statusOf(build(gpu, reference.psu({ "psu.pcie_8pin_count": 2 })), "psu.gpu-connectors"),
    ).toBe("compatible");
  });

  it("is compatible with a native 12V-2x6 connector", () => {
    expect(
      onlyFinding(build(highPowerGpu(), reference.psu()), "psu.gpu-connectors").title,
    ).toContain("Native");
  });

  it("is limited when the included adapter is needed and enough 8-pins exist", () => {
    const finding = onlyFinding(
      build(highPowerGpu(), reference.psu({ "psu.12v_2x6_count": 0, "psu.pcie_8pin_count": 4 })),
      "psu.gpu-connectors",
    );
    expect(finding.status).toBe("limited");
    expect(finding.explanation).toContain("3 PCIe 8-pin");
  });

  it("is incompatible when even the adapter cannot be fed", () => {
    expect(
      statusOf(
        build(highPowerGpu(), reference.psu({ "psu.12v_2x6_count": 0, "psu.pcie_8pin_count": 2 })),
        "psu.gpu-connectors",
      ),
    ).toBe("incompatible");
  });

  it("requires attention when adapter availability is unknown", () => {
    const gpu = highPowerGpu({ "gpu.power_adapter_included": undefined });
    expect(
      statusOf(build(gpu, reference.psu({ "psu.12v_2x6_count": 0 })), "psu.gpu-connectors"),
    ).toBe("attention");
  });

  it("is unknown when connector counts are missing", () => {
    expect(
      statusOf(
        build(reference.gpu(), reference.psu({ "psu.pcie_8pin_count": undefined })),
        "psu.gpu-connectors",
      ),
    ).toBe("unknown");
  });
});

describe("psu.cpu-connectors", () => {
  it("is limited when only some EPS inputs can be connected", () => {
    expect(
      statusOf(
        build(reference.board(), reference.psu({ "psu.eps_8pin_count": 1 })),
        "psu.cpu-connectors",
      ),
    ).toBe("limited");
  });
  it("is incompatible without any EPS connector", () => {
    expect(
      statusOf(
        build(reference.board(), reference.psu({ "psu.eps_8pin_count": 0 })),
        "psu.cpu-connectors",
      ),
    ).toBe("incompatible");
  });
  it("is compatible when all inputs are covered", () => {
    expect(statusOf(build(reference.board(), reference.psu()), "psu.cpu-connectors")).toBe(
      "compatible",
    );
  });
});

describe("psu.sata-connectors", () => {
  it("counts SATA drives", () => {
    const system = build(item(reference.hdd(), 3), reference.psu({ "psu.sata_count": 2 }));
    expect(statusOf(system, "psu.sata-connectors")).toBe("attention");
  });
});

describe("psu.case-fit", () => {
  it("rejects unsupported form factors", () => {
    expect(
      statusOf(
        build(reference.psu(), reference.pcCase({ "case.psu_form_factors": ["SFX"] })),
        "psu.case-fit",
      ),
    ).toBe("incompatible");
  });
  it("rejects PSUs that are too long", () => {
    expect(
      statusOf(build(reference.psu({ "psu.length_mm": 210 }), reference.pcCase()), "psu.case-fit"),
    ).toBe("incompatible");
  });
  it("is compatible when both fit", () => {
    expect(statusOf(build(reference.psu(), reference.pcCase()), "psu.case-fit")).toBe("compatible");
  });
});
