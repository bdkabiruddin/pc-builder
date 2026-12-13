import { describe, expect, it } from "vitest";
import { build, component, item, reference } from "@tests/factories/components";
import { findingsFor, onlyFinding, statusOf } from "@tests/support/compat";

const sataSsd = () =>
  component("storage", "Test SATA SSD", {
    "storage.type": "sata-ssd",
    "storage.form_factor": "2.5in",
    "storage.interface": "sata",
    "storage.capacity_gb": 1000,
  });

describe("storage.m2-allocation", () => {
  it("places drives in the fastest slots first", () => {
    const finding = onlyFinding(
      build(reference.board(), reference.nvme({ "storage.pcie_gen": 5 })),
      "storage.m2-allocation",
    );
    expect(finding.status).toBe("compatible");
    expect(finding.explanation).toContain("M2_1 at PCIe 5.0 x4");
  });

  it("avoids slots that disable SATA ports needed by SATA drives", () => {
    const system = build(reference.board(), item(reference.nvme(), 2), item(sataSsd(), 4));
    const finding = onlyFinding(system, "storage.m2-allocation");
    expect(finding.explanation).not.toContain("M2_3");
    expect(statusOf(system, "storage.sata-ports")).toBe("compatible");
  });

  it("reports SATA ports lost to lane sharing when all M.2 slots are needed", () => {
    const system = build(reference.board(), item(reference.nvme(), 3), item(sataSsd(), 3));
    expect(onlyFinding(system, "storage.m2-allocation").explanation).toContain(
      "disables SATA ports 3, 4",
    );
    const sata = onlyFinding(system, "storage.sata-ports");
    expect(sata.status).toBe("incompatible");
    expect(sata.explanation).toContain("2 are disabled");
  });

  it("is incompatible when there are more M.2 drives than slots", () => {
    expect(
      statusOf(build(reference.board(), item(reference.nvme(), 4)), "storage.m2-allocation"),
    ).toBe("incompatible");
  });

  it("respects M.2 lengths", () => {
    const longDrive = reference.nvme({ "storage.m2_size": "22110" });
    const finding = onlyFinding(build(reference.board(), longDrive), "storage.m2-allocation");
    expect(finding.status).toBe("compatible");
    expect(finding.explanation).toContain("M2_3");
    const board = reference.board({
      "motherboard.m2_slots": [
        { label: "M2_1", sizes: ["2280"], pcieGen: 4, pcieLanes: 4, sata: false, disables: [] },
      ],
    });
    expect(statusOf(build(board, longDrive), "storage.m2-allocation")).toBe("incompatible");
  });

  it("puts M.2 SATA drives only in SATA-capable slots", () => {
    const m2Sata = reference.nvme({
      "storage.interface": "sata",
      "storage.type": "sata-ssd",
      "storage.pcie_gen": undefined,
    });
    expect(
      onlyFinding(build(reference.board(), m2Sata), "storage.m2-allocation").explanation,
    ).toContain("M2_3 (SATA mode)");
  });

  it("is limited when a drive runs below its interface generation", () => {
    const board = reference.board({
      "motherboard.m2_slots": [
        { label: "M2_1", sizes: ["2280"], pcieGen: 3, pcieLanes: 4, sata: false, disables: [] },
      ],
    });
    expect(statusOf(build(board, reference.nvme()), "storage.m2-allocation")).toBe("limited");
  });

  it("reports undocumented lane sharing as unknown rather than compatible", () => {
    const board = reference.board({
      "motherboard.m2_slots": [
        { label: "M2_1", sizes: ["2280"], pcieGen: 4, pcieLanes: 4, sata: false },
      ],
    });
    const finding = onlyFinding(build(board, reference.nvme()), "storage.m2-allocation");
    expect(finding.status).toBe("unknown");
    expect(finding.severity).toBe("minor");
    const withSata = findingsFor(
      build(board, reference.nvme(), sataSsd()),
      "storage.m2-allocation",
    );
    expect(withSata[0]?.severity).toBe("major");
  });

  it("is unknown without M.2 slot data", () => {
    expect(
      statusOf(
        build(reference.board({ "motherboard.m2_slots": undefined }), reference.nvme()),
        "storage.m2-allocation",
      ),
    ).toBe("unknown");
  });

  it("flags drives with incomplete details", () => {
    const findings = findingsFor(
      build(reference.board(), reference.nvme({ "storage.m2_size": undefined })),
      "storage.m2-allocation",
    );
    expect(
      findings.some(
        (finding) =>
          finding.status === "unknown" &&
          finding.missing.some((m) => m.attribute === "storage.m2_size"),
      ),
    ).toBe(true);
  });
});

describe("storage.drive-bays", () => {
  it("lets 2.5-inch drives use spare 3.5-inch bays", () => {
    const system = build(reference.pcCase(), item(sataSsd(), 4));
    expect(statusOf(system, "storage.drive-bays")).toBe("compatible");
  });

  it("flags too many drives", () => {
    expect(
      statusOf(build(reference.pcCase(), item(reference.hdd(), 3)), "storage.drive-bays"),
    ).toBe("attention");
  });

  it("is unknown without bay data", () => {
    expect(
      statusOf(
        build(reference.pcCase({ "case.drive_bays_35": undefined }), reference.hdd()),
        "storage.drive-bays",
      ),
    ).toBe("unknown");
  });
});
