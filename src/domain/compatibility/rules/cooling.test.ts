import { describe, expect, it } from "vitest";
import { build, component, reference } from "@tests/factories/components";
import { findingsFor, onlyFinding, statusOf } from "@tests/support/compat";

const aio = (overrides = {}) =>
  component("cpu_cooler", "Test 360 AIO", {
    "cooler.type": "liquid",
    "cooler.sockets": ["AM5", "LGA1700"],
    "cooler.radiator_mm": 360,
    "cooler.fan_count": 3,
    ...overrides,
  });

describe("cooler.socket", () => {
  it("accepts listed sockets", () => {
    expect(statusOf(build(reference.cooler(), reference.cpu()), "cooler.socket")).toBe(
      "compatible",
    );
  });
  it("flags a socket that shares mounting with a listed socket instead of rejecting it", () => {
    const finding = onlyFinding(
      build(
        reference.cooler({ "cooler.sockets": ["AM4", "LGA1700"] }),
        reference.cpu({ "cpu.socket": "LGA1851" }),
      ),
      "cooler.socket",
    );
    expect(finding.status).toBe("attention");
    expect(finding.title).toContain("LGA1700");
  });
  it("rejects unlisted sockets", () => {
    expect(
      statusOf(
        build(reference.cooler({ "cooler.sockets": ["LGA1700"] }), reference.cpu()),
        "cooler.socket",
      ),
    ).toBe("incompatible");
  });
});

describe("cooler.case-height", () => {
  it("is compatible with spare clearance", () => {
    expect(
      onlyFinding(build(reference.cooler(), reference.pcCase()), "cooler.case-height").title,
    ).toContain("10 mm spare");
  });
  it("flags tight fits", () => {
    expect(
      statusOf(
        build(reference.cooler({ "cooler.height_mm": 164 }), reference.pcCase()),
        "cooler.case-height",
      ),
    ).toBe("attention");
  });
  it("rejects coolers that are too tall", () => {
    expect(
      statusOf(
        build(reference.cooler({ "cooler.height_mm": 170 }), reference.pcCase()),
        "cooler.case-height",
      ),
    ).toBe("incompatible");
  });
  it("does not apply to liquid coolers", () => {
    expect(findingsFor(build(aio(), reference.pcCase()), "cooler.case-height")).toEqual([]);
  });
  it("is unknown when the cooler type is unknown", () => {
    expect(
      statusOf(
        build(reference.cooler({ "cooler.type": undefined }), reference.pcCase()),
        "cooler.case-height",
      ),
    ).toBe("unknown");
  });
});

describe("cooler.radiator-fit", () => {
  it("lists every position that fits", () => {
    const finding = onlyFinding(
      build(aio({ "cooler.radiator_mm": 240 }), reference.pcCase()),
      "cooler.radiator-fit",
    );
    expect(finding.status).toBe("compatible");
    expect(finding.title).toContain("front, top");
  });
  it("rejects radiators without a position", () => {
    expect(
      statusOf(
        build(aio({ "cooler.radiator_mm": 420 }), reference.pcCase()),
        "cooler.radiator-fit",
      ),
    ).toBe("incompatible");
  });
  it("is unknown when radiator support is missing", () => {
    expect(
      statusOf(
        build(aio(), reference.pcCase({ "case.radiator_support": undefined })),
        "cooler.radiator-fit",
      ),
    ).toBe("unknown");
  });
});

describe("cooler.ram-clearance", () => {
  it("flags memory taller than the clearance", () => {
    const system = build(
      reference.cooler({ "cooler.ram_clearance_mm": 32 }),
      reference.memory({ "memory.height_mm": 44 }),
    );
    expect(statusOf(system, "cooler.ram-clearance")).toBe("attention");
  });
  it("is unknown (minor) when memory height is missing", () => {
    const finding = onlyFinding(
      build(reference.cooler(), reference.memory({ "memory.height_mm": undefined })),
      "cooler.ram-clearance",
    );
    expect(finding.status).toBe("unknown");
    expect(finding.severity).toBe("minor");
  });
});

describe("cooler.thermal-capacity", () => {
  it("is limited when the vendor rating is below CPU max power", () => {
    const system = build(reference.cooler({ "cooler.rated_tdp_w": 65 }), reference.cpu());
    expect(statusOf(system, "cooler.thermal-capacity")).toBe("limited");
  });
  it("is skipped without a vendor rating", () => {
    expect(
      findingsFor(build(reference.cooler(), reference.cpu()), "cooler.thermal-capacity"),
    ).toEqual([]);
  });
});
