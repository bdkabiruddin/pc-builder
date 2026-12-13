import { describe, expect, it } from "vitest";
import { build, component, reference } from "@tests/factories/components";
import { findingsFor, statusOf, statusesOf } from "@tests/support/compat";

const fans = (pack: number) =>
  component("case_fan", `Test ${pack}-pack fans`, { "fan.size_mm": 120, "fan.pack_count": pack });

describe("case.motherboard-form-factor", () => {
  it("rejects boards the case does not support", () => {
    const board = reference.board({ "motherboard.form_factor": "E-ATX" });
    expect(statusOf(build(board, reference.pcCase()), "case.motherboard-form-factor")).toBe(
      "incompatible",
    );
  });

  it("rejects rear-connector boards in standard cases", () => {
    const board = reference.board({ "motherboard.back_connect": true });
    expect(
      statusesOf(build(board, reference.pcCase()), "case.motherboard-form-factor").sort(),
    ).toEqual(["compatible", "incompatible"]);
  });

  it("accepts rear-connector boards in compatible cases", () => {
    const board = reference.board({ "motherboard.back_connect": true });
    const pc = reference.pcCase({ "case.back_connect_support": true });
    expect(statusesOf(build(board, pc), "case.motherboard-form-factor")).toEqual(["compatible"]);
  });
});

describe("case.front-io-headers", () => {
  it("is limited when the front USB-C port has no header", () => {
    const board = reference.board({ "motherboard.usb_c_header_count": 0 });
    expect(statusOf(build(board, reference.pcCase()), "case.front-io-headers")).toBe("limited");
  });

  it("is compatible when headers exist", () => {
    expect(statusOf(build(reference.board(), reference.pcCase()), "case.front-io-headers")).toBe(
      "compatible",
    );
  });

  it("reports unknown header data", () => {
    const board = reference.board({ "motherboard.usb_c_header_count": undefined });
    expect(statusesOf(build(board, reference.pcCase()), "case.front-io-headers")).toEqual([
      "unknown",
    ]);
  });
});

describe("fans", () => {
  it("counts fan packs against mounts", () => {
    expect(statusOf(build(reference.pcCase(), fans(3)), "fans.mounts")).toBe("compatible");
    expect(
      statusOf(build(reference.pcCase({ "case.fan_mounts": 4 }), fans(3)), "fans.mounts"),
    ).toBe("attention");
  });

  it("counts cooler fans and pump against headers", () => {
    const aio = component("cpu_cooler", "AIO", { "cooler.type": "liquid", "cooler.fan_count": 3 });
    expect(
      statusOf(build(reference.board({ "motherboard.fan_header_count": 3 }), aio), "fans.headers"),
    ).toBe("limited");
    expect(statusOf(build(reference.board(), aio), "fans.headers")).toBe("compatible");
  });

  it("does not apply without fans or coolers", () => {
    expect(findingsFor(build(reference.board()), "fans.headers")).toEqual([]);
  });
});
