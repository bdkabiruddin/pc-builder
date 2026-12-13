import { describe, expect, it } from "vitest";
import { build, item, reference } from "@tests/factories/components";
import { findingsFor, onlyFinding, statusOf, statusesOf } from "@tests/support/compat";

describe("memory.type", () => {
  it("is compatible when board and CPU support the kit generation", () => {
    expect(
      statusOf(build(reference.cpu(), reference.board(), reference.memory()), "memory.type"),
    ).toBe("compatible");
  });

  it("is incompatible when the board takes a different generation", () => {
    const finding = onlyFinding(
      build(reference.board(), reference.memory({ "memory.type": "DDR4" })),
      "memory.type",
    );
    expect(finding.status).toBe("incompatible");
    expect(finding.explanation).toContain("only accepts DDR5");
  });

  it("is incompatible when the CPU memory controller lacks the generation", () => {
    const cpu = reference.cpu({ "cpu.memory_types": ["DDR4"] });
    expect(statusOf(build(cpu, reference.memory()), "memory.type")).toBe("incompatible");
  });

  it("is unknown when the board's memory type is missing", () => {
    const board = reference.board({ "motherboard.memory_type": undefined });
    expect(statusOf(build(board, reference.memory()), "memory.type")).toBe("unknown");
  });
});

describe("memory.form-factor", () => {
  it("rejects SO-DIMM kits on DIMM boards", () => {
    expect(
      statusOf(
        build(reference.board(), reference.memory({ "memory.form_factor": "SO-DIMM" })),
        "memory.form-factor",
      ),
    ).toBe("incompatible");
  });
});

describe("memory.slots", () => {
  it("counts modules across kits and quantities", () => {
    const system = build(reference.board(), item(reference.memory(), 2));
    expect(onlyFinding(system, "memory.slots").title).toBe("4 of 4 memory slots used");
  });

  it("is incompatible when modules exceed slots", () => {
    const system = build(
      reference.board({ "motherboard.memory_slots": 2 }),
      reference.memory({ "memory.module_count": 4 }),
    );
    expect(statusOf(system, "memory.slots")).toBe("incompatible");
  });
});

describe("memory.capacity", () => {
  it("is incompatible above the CPU maximum", () => {
    const system = build(
      reference.cpu({ "cpu.memory_max_gb": 128 }),
      reference.board(),
      reference.memory({ "memory.module_count": 4, "memory.module_capacity_gb": 48 }),
    );
    const finding = onlyFinding(system, "memory.capacity");
    expect(finding.status).toBe("incompatible");
    expect(finding.explanation).toContain("192 GB");
  });

  it("reports unknown when a limit is missing and nothing is exceeded", () => {
    const system = build(
      reference.cpu({ "cpu.memory_max_gb": undefined }),
      reference.board(),
      reference.memory(),
    );
    expect(statusOf(system, "memory.capacity")).toBe("unknown");
  });

  it("still reports a known violation when another limit is unknown", () => {
    const system = build(
      reference.cpu({ "cpu.memory_max_gb": undefined }),
      reference.board({ "motherboard.memory_max_gb": 16 }),
      reference.memory(),
    );
    expect(statusOf(system, "memory.capacity")).toBe("incompatible");
  });
});

describe("memory.speed", () => {
  it("is compatible at or below the CPU's rated speed", () => {
    expect(
      statusOf(
        build(reference.cpu(), reference.board(), reference.memory({ "memory.speed_mts": 5600 })),
        "memory.speed",
      ),
    ).toBe("compatible");
  });

  it("is limited above the CPU's rated speed (needs XMP/EXPO)", () => {
    expect(
      statusOf(build(reference.cpu(), reference.board(), reference.memory()), "memory.speed"),
    ).toBe("limited");
  });

  it("uses the 2-DIMMs-per-channel rating when four modules are installed", () => {
    const system = build(
      reference.cpu(),
      reference.board(),
      reference.memory({ "memory.module_count": 4, "memory.speed_mts": 5600 }),
    );
    const finding = onlyFinding(system, "memory.speed");
    expect(finding.status).toBe("limited");
    expect(finding.title).toContain("3600");
  });

  it("requires attention above the board's listed maximum", () => {
    const system = build(
      reference.cpu(),
      reference.board({ "motherboard.memory_max_speed_mts": 5200 }),
      reference.memory(),
    );
    expect(statusOf(system, "memory.speed")).toBe("attention");
  });

  it("is unknown when the CPU's rated speed is missing", () => {
    const system = build(
      reference.cpu({ "cpu.memory_max_speed_mts": undefined }),
      reference.memory({ "memory.speed_mts": 4800 }),
    );
    const finding = onlyFinding(system, "memory.speed");
    expect(finding.status).toBe("unknown");
    expect(finding.severity).toBe("minor");
  });
});

describe("memory.ecc-registered", () => {
  it("does not apply to plain unbuffered non-ECC kits", () => {
    expect(
      findingsFor(build(reference.board(), reference.memory()), "memory.ecc-registered"),
    ).toEqual([]);
  });

  it("rejects RDIMMs on boards without RDIMM support", () => {
    const kit = reference.memory({ "memory.registered": true, "memory.ecc": true });
    expect(statusOf(build(reference.board(), kit), "memory.ecc-registered")).toBe("incompatible");
  });

  it("accepts RDIMMs on boards that support them", () => {
    const kit = reference.memory({ "memory.registered": true, "memory.ecc": true });
    expect(
      statusOf(
        build(reference.board({ "motherboard.memory_registered": true }), kit),
        "memory.ecc-registered",
      ),
    ).toBe("compatible");
  });

  it("is limited when ECC UDIMMs run on a board without ECC", () => {
    const finding = onlyFinding(
      build(reference.cpu(), reference.board(), reference.memory({ "memory.ecc": true })),
      "memory.ecc-registered",
    );
    expect(finding.status).toBe("limited");
    expect(finding.explanation).toContain("Test B650 ATX");
  });

  it("is compatible when board and CPU both support ECC", () => {
    const system = build(
      reference.cpu(),
      reference.board({ "motherboard.memory_ecc": true }),
      reference.memory({ "memory.ecc": true }),
    );
    expect(statusOf(system, "memory.ecc-registered")).toBe("compatible");
  });
});

describe("memory.population", () => {
  it("flags a single module on a dual-channel CPU", () => {
    const system = build(reference.cpu(), reference.memory({ "memory.module_count": 1 }));
    expect(statusOf(system, "memory.population")).toBe("limited");
  });

  it("flags uneven population", () => {
    const system = build(reference.cpu(), reference.memory({ "memory.module_count": 3 }));
    expect(statusOf(system, "memory.population")).toBe("limited");
  });

  it("warns when kits are combined", () => {
    const system = build(reference.cpu(), item(reference.memory(), 2));
    expect(statusesOf(system, "memory.population")).toEqual(["attention"]);
  });
});

describe("memory.profile", () => {
  it("flags EXPO-only kits on Intel", () => {
    const system = build(
      reference.cpu({ "cpu.vendor": "Intel" }),
      reference.memory({ "memory.profile": "EXPO" }),
    );
    expect(statusOf(system, "memory.profile")).toBe("limited");
  });

  it("says nothing for matching profiles", () => {
    expect(findingsFor(build(reference.cpu(), reference.memory()), "memory.profile")).toEqual([]);
  });
});

describe("memory.speed with dual-generation CPUs", () => {
  const hybrid = (overrides = {}) =>
    reference.cpu({
      "cpu.vendor": "Intel",
      "cpu.memory_types": ["DDR4", "DDR5"],
      "cpu.memory_max_speed_mts": 5600,
      ...overrides,
    });
  const ddr4 = reference.memory({
    "memory.type": "DDR4",
    "memory.speed_mts": 3600,
    "memory.profile": "XMP",
  });

  it("uses the DDR4 rating for DDR4 kits", () => {
    expect(
      statusOf(build(hybrid({ "cpu.memory_max_speed_ddr4_mts": 3200 }), ddr4), "memory.speed"),
    ).toBe("limited");
  });

  it("is unknown when the DDR4 rating is missing rather than reusing the DDR5 rating", () => {
    expect(statusOf(build(hybrid(), ddr4), "memory.speed")).toBe("unknown");
  });
});
