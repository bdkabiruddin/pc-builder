import { describe, expect, it } from "vitest";
import { build, reference } from "@tests/factories/components";
import { findingsFor, onlyFinding, statusOf } from "@tests/support/compat";

describe("cpu.socket", () => {
  it("is compatible when sockets match", () => {
    expect(statusOf(build(reference.cpu(), reference.board()), "cpu.socket")).toBe("compatible");
  });

  it("is incompatible when sockets differ, naming both", () => {
    const finding = onlyFinding(
      build(reference.cpu({ "cpu.socket": "LGA1851" }), reference.board()),
      "cpu.socket",
    );
    expect(finding.status).toBe("incompatible");
    expect(finding.explanation).toContain("LGA1851");
    expect(finding.explanation).toContain("AM5");
    expect(finding.resolution).toBeDefined();
    expect(finding.affected.map((ref) => ref.category).sort()).toEqual(["cpu", "motherboard"]);
  });

  it("is unknown when either socket is missing", () => {
    const finding = onlyFinding(
      build(reference.cpu({ "cpu.socket": undefined }), reference.board()),
      "cpu.socket",
    );
    expect(finding.status).toBe("unknown");
    expect(finding.missing.map((item) => item.attribute)).toEqual(["cpu.socket"]);
  });

  it("does not apply without both components", () => {
    expect(findingsFor(build(reference.cpu()), "cpu.socket")).toEqual([]);
  });
});

describe("cpu.board-support", () => {
  it("is compatible when the family is listed without a BIOS requirement", () => {
    const board = reference.board({ "motherboard.cpu_support": [{ family: "Ryzen 9000" }] });
    expect(statusOf(build(reference.cpu(), board), "cpu.board-support")).toBe("compatible");
  });

  it("is limited when a BIOS update is needed and flashback is available", () => {
    const finding = onlyFinding(build(reference.cpu(), reference.board()), "cpu.board-support");
    expect(finding.status).toBe("limited");
    expect(finding.title).toContain("1.2.0.0");
  });

  it("requires attention when a BIOS update is needed without flashback", () => {
    const board = reference.board({ "motherboard.bios_flashback": false });
    expect(statusOf(build(reference.cpu(), board), "cpu.board-support")).toBe("attention");
  });

  it("requires attention and lists missing data when flashback support is unknown", () => {
    const board = reference.board({ "motherboard.bios_flashback": undefined });
    const finding = onlyFinding(build(reference.cpu(), board), "cpu.board-support");
    expect(finding.status).toBe("attention");
    expect(finding.missing.map((item) => item.attribute)).toEqual(["motherboard.bios_flashback"]);
  });

  it("is incompatible when the family is not on the support list", () => {
    const board = reference.board({ "motherboard.cpu_support": [{ family: "Ryzen 7000" }] });
    expect(statusOf(build(reference.cpu(), board), "cpu.board-support")).toBe("incompatible");
  });

  it("matches family names case-insensitively", () => {
    const board = reference.board({ "motherboard.cpu_support": [{ family: "ryzen 9000" }] });
    expect(statusOf(build(reference.cpu(), board), "cpu.board-support")).toBe("compatible");
  });

  it("is unknown when the support list is missing", () => {
    const board = reference.board({ "motherboard.cpu_support": undefined });
    expect(statusOf(build(reference.cpu(), board), "cpu.board-support")).toBe("unknown");
  });

  it("defers to cpu.socket when sockets differ", () => {
    const cpu = reference.cpu({ "cpu.socket": "LGA1700" });
    expect(findingsFor(build(cpu, reference.board()), "cpu.board-support")).toEqual([]);
  });
});

describe("cpu.board-power-limit", () => {
  it("is skipped when the board publishes no limit", () => {
    expect(findingsFor(build(reference.cpu(), reference.board()), "cpu.board-power-limit")).toEqual(
      [],
    );
  });

  it("is incompatible when the CPU exceeds the published limit", () => {
    const board = reference.board({ "motherboard.max_cpu_tdp_w": 65 });
    expect(
      statusOf(build(reference.cpu({ "cpu.tdp_w": 120 }), board), "cpu.board-power-limit"),
    ).toBe("incompatible");
  });

  it("is compatible within the limit", () => {
    const board = reference.board({ "motherboard.max_cpu_tdp_w": 105 });
    expect(statusOf(build(reference.cpu(), board), "cpu.board-power-limit")).toBe("compatible");
  });
});

describe("cpu.board-support with unknown BIOS minimum", () => {
  const board = (flashback: boolean) =>
    reference.board({
      "motherboard.cpu_support": [{ family: "Ryzen 9000", biosRequirementUnknown: true }],
      "motherboard.bios_flashback": flashback,
    });

  it("is limited with flashback", () => {
    expect(statusOf(build(reference.cpu(), board(true)), "cpu.board-support")).toBe("limited");
  });

  it("requires attention without flashback", () => {
    const finding = onlyFinding(build(reference.cpu(), board(false)), "cpu.board-support");
    expect(finding.status).toBe("attention");
    expect(finding.explanation).toContain("not recorded");
  });
});
