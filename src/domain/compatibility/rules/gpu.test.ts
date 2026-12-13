import { describe, expect, it } from "vitest";
import { build, item, reference } from "@tests/factories/components";
import { findingsFor, onlyFinding, statusOf, statusesOf } from "@tests/support/compat";

describe("gpu.case-length", () => {
  it("is compatible with comfortable clearance", () => {
    expect(statusOf(build(reference.gpu(), reference.pcCase()), "gpu.case-length")).toBe(
      "compatible",
    );
  });

  it("flags tight fits", () => {
    expect(
      statusOf(
        build(reference.gpu({ "gpu.length_mm": 355 }), reference.pcCase()),
        "gpu.case-length",
      ),
    ).toBe("attention");
  });

  it("rejects cards longer than the case allows", () => {
    const finding = onlyFinding(
      build(reference.gpu({ "gpu.length_mm": 370 }), reference.pcCase()),
      "gpu.case-length",
    );
    expect(finding.status).toBe("incompatible");
    expect(finding.explanation).toContain("10 mm short");
  });

  it("evaluates each card separately", () => {
    const system = build(
      reference.gpu(),
      reference.gpu({ "gpu.length_mm": 400 }),
      reference.pcCase(),
    );
    expect(statusesOf(system, "gpu.case-length").sort()).toEqual(["compatible", "incompatible"]);
  });
});

describe("gpu.case-slots", () => {
  it("rounds fractional slot widths up", () => {
    const system = build(
      reference.gpu({ "gpu.slot_width": 3.5 }),
      reference.pcCase({ "case.expansion_slots": 3 }),
    );
    expect(statusOf(system, "gpu.case-slots")).toBe("incompatible");
  });

  it("checks height only when the case publishes a limit", () => {
    const system = build(
      reference.gpu({ "gpu.height_mm": 140 }),
      reference.pcCase({ "case.gpu_max_height_mm": 130 }),
    );
    expect(statusesOf(system, "gpu.case-slots").sort()).toEqual(["compatible", "incompatible"]);
    expect(statusesOf(build(reference.gpu(), reference.pcCase()), "gpu.case-slots")).toEqual([
      "compatible",
    ]);
  });
});

describe("gpu.board-slot", () => {
  it("reports the full link in the primary slot", () => {
    const finding = onlyFinding(
      build(reference.cpu(), reference.board(), reference.gpu()),
      "gpu.board-slot",
    );
    expect(finding.status).toBe("compatible");
    expect(finding.title).toContain("PCIEX16_1");
  });

  it("is limited when the slot is older than the card", () => {
    const system = build(reference.cpu(), reference.board(), reference.gpu({ "gpu.pcie_gen": 5 }));
    expect(statusOf(system, "gpu.board-slot")).toBe("limited");
  });

  it("is limited by the CPU's PCIe generation for CPU-attached slots", () => {
    const board = reference.board({
      "motherboard.pcie_slots": [
        { label: "PCIEX16_1", physical: "x16", lanes: 16, gen: 5, source: "cpu" },
      ],
    });
    const system = build(
      reference.cpu({ "cpu.pcie_gen": 4 }),
      board,
      reference.gpu({ "gpu.pcie_gen": 5 }),
    );
    expect(onlyFinding(system, "gpu.board-slot").title).toContain("PCIe 4.0 x16");
  });

  it("places a second card in the next x16-length slot at its electrical width", () => {
    const findings = findingsFor(
      build(reference.board(), item(reference.gpu(), 2)),
      "gpu.board-slot",
    );
    expect(findings.map((finding) => finding.status).sort()).toEqual(["compatible", "limited"]);
    const second = findings.find((finding) => finding.status === "limited");
    expect(second?.title).toContain("PCIe 4.0 x4");
  });

  it("is incompatible when there are more cards than x16 slots", () => {
    const findings = findingsFor(
      build(reference.board(), item(reference.gpu(), 3)),
      "gpu.board-slot",
    );
    expect(findings.filter((finding) => finding.status === "incompatible")).toHaveLength(1);
  });

  it("is unknown without slot data", () => {
    const system = build(reference.board({ "motherboard.pcie_slots": undefined }), reference.gpu());
    expect(statusOf(system, "gpu.board-slot")).toBe("unknown");
  });

  it("detects a GPU slot disabled by M.2 lane sharing", () => {
    const board = reference.board({
      "motherboard.m2_slots": [
        {
          label: "M2_1",
          sizes: ["2280"],
          pcieGen: 4,
          pcieLanes: 4,
          sata: false,
          disables: ["pcie:PCIEX16_2"],
        },
      ],
    });
    const findings = findingsFor(
      build(board, item(reference.gpu(), 2), reference.nvme()),
      "gpu.board-slot",
    );
    // The planner prefers leaving the drive unplaced over disabling a GPU slot.
    expect(findings.every((finding) => finding.status !== "incompatible")).toBe(true);
    expect(
      statusOf(build(board, item(reference.gpu(), 2), reference.nvme()), "storage.m2-allocation"),
    ).toBe("incompatible");
  });

  it("reports reduced lanes when an M.2 slot borrows GPU lanes", () => {
    const board = reference.board({
      "motherboard.m2_slots": [
        {
          label: "M2_1",
          sizes: ["2280"],
          pcieGen: 5,
          pcieLanes: 4,
          sata: false,
          disables: [],
          reduces: [{ slot: "PCIEX16_1", lanes: 8 }],
        },
      ],
    });
    const finding = onlyFinding(build(board, reference.gpu(), reference.nvme()), "gpu.board-slot");
    expect(finding.status).toBe("limited");
    expect(finding.title).toContain("x8");
  });
});

describe("display.output", () => {
  it("is incompatible without a GPU or integrated graphics", () => {
    const system = build(reference.cpu({ "cpu.integrated_graphics": false }), reference.board());
    expect(statusOf(system, "display.output")).toBe("incompatible");
  });

  it("is compatible with integrated graphics and board outputs", () => {
    expect(statusOf(build(reference.cpu(), reference.board()), "display.output")).toBe(
      "compatible",
    );
  });

  it("is incompatible when the board has no outputs", () => {
    const system = build(reference.cpu(), reference.board({ "motherboard.display_outputs": [] }));
    expect(statusOf(system, "display.output")).toBe("incompatible");
  });

  it("does not apply when a GPU is present", () => {
    expect(
      findingsFor(
        build(reference.cpu({ "cpu.integrated_graphics": false }), reference.gpu()),
        "display.output",
      ),
    ).toEqual([]);
  });

  it("is unknown when integrated graphics is unknown", () => {
    expect(
      statusOf(build(reference.cpu({ "cpu.integrated_graphics": undefined })), "display.output"),
    ).toBe("unknown");
  });
});
