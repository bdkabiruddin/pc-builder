import { describe, expect, it } from "vitest";
import { build, component, item, reference } from "@tests/factories/components";
import { findingsFor, onlyFinding, statusOf, statusesOf } from "@tests/support/compat";

const windows = () =>
  component("os", "Test Windows 11", {
    "os.isa": "x86-64",
    "os.min_memory_gb": 4,
    "os.min_storage_gb": 64,
    "os.requires_tpm2": true,
  });

const monitor = (inputs: { type: "HDMI" | "DisplayPort" | "USB-C" | "VGA"; count: number }[]) =>
  component("monitor", "Test Monitor", { "monitor.inputs": inputs });

describe("os.requirements", () => {
  it("is compatible for a normal build and mentions unchecked TPM requirements", () => {
    const finding = onlyFinding(
      build(windows(), reference.cpu(), reference.memory(), reference.nvme()),
      "os.requirements",
    );
    expect(finding.status).toBe("compatible");
    expect(finding.explanation).toContain("TPM 2.0");
  });

  it("rejects too little storage", () => {
    const system = build(
      windows(),
      reference.cpu(),
      reference.memory(),
      reference.nvme({ "storage.capacity_gb": 32 }),
    );
    expect(statusOf(system, "os.requirements")).toBe("incompatible");
  });

  it("rejects a mismatched CPU architecture", () => {
    expect(
      statusOf(build(windows(), reference.cpu({ "cpu.isa": "arm64" })), "os.requirements"),
    ).toBe("incompatible");
  });
});

describe("monitor.connectivity", () => {
  it("connects through a shared connector type", () => {
    const finding = onlyFinding(
      build(reference.gpu(), monitor([{ type: "DisplayPort", count: 1 }])),
      "monitor.connectivity",
    );
    expect(finding.status).toBe("compatible");
    expect(finding.title).toContain("DisplayPort");
  });

  it("requires attention without a shared connector", () => {
    expect(
      statusOf(
        build(reference.gpu(), monitor([{ type: "VGA", count: 1 }])),
        "monitor.connectivity",
      ),
    ).toBe("attention");
  });

  it("uses motherboard outputs for integrated graphics", () => {
    expect(
      statusOf(
        build(reference.cpu(), reference.board(), monitor([{ type: "HDMI", count: 1 }])),
        "monitor.connectivity",
      ),
    ).toBe("compatible");
  });

  it("flags more monitors than outputs", () => {
    const system = build(
      reference.cpu(),
      reference.board(),
      item(monitor([{ type: "HDMI", count: 1 }]), 3),
    );
    expect(statusesOf(system, "monitor.connectivity")).toContain("attention");
  });

  it("does not apply without monitors", () => {
    expect(findingsFor(build(reference.gpu()), "monitor.connectivity")).toEqual([]);
  });
});
