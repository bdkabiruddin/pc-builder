import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanOfficialName, ManufacturerSyncConfig } from "./official";

/** The real manufacturer settings, against titles seen on their sites (2026-12-13 trial). */
const file = JSON.parse(readFileSync("data/seed/manufacturers.json", "utf8")) as {
  manufacturers: { slug: string; name: string; catalogSync?: { config?: unknown } }[];
};
function config(slug: string) {
  const entry = file.manufacturers.find((maker) => maker.slug === slug)!;
  return { name: entry.name, config: ManufacturerSyncConfig.parse(entry.catalogSync!.config) };
}

describe("manufacturer name settings", () => {
  it("every enabled manufacturer's settings are valid", () => {
    for (const maker of file.manufacturers) {
      if (maker.catalogSync?.config)
        expect(
          () => ManufacturerSyncConfig.parse(maker.catalogSync!.config),
          maker.slug,
        ).not.toThrow();
    }
  });

  it("Corsair titles become box names", () => {
    const { name, config: corsair } = config("corsair");
    const cases: [string, string][] = [
      ["K55 CORE TKL RGB Gaming Keyboard", "K55 CORE TKL RGB"],
      ["K100 AIR WIRELESS RGB Ultra-Thin Mechanical Gaming Keyboard", "K100 AIR WIRELESS RGB"],
      ["K65 PLUS 75% RGB Mechanical Gaming Keyboard – Glacier Blue", "K65 PLUS 75% RGB"],
      ["CORSAIR ONE CSTM80 Mechanical Keyboard - Black/Walnut", "ONE CSTM80"],
      ["VANGUARD 96 Mechanical Gaming Keyboard, CORSAIR MLX Red Switches", "VANGUARD 96"],
      ["RM850x SHIFT 80 PLUS Gold Fully Modular ATX Power Supply", "RM850x SHIFT"],
      ["iCUE H150i ELITE CAPELLIX XT Liquid CPU Cooler", "iCUE H150i ELITE CAPELLIX XT"],
      ["MP600 CORE MINI 2TB PCIe 4.0 (Gen4) x4 NVMe M.2 SSD", "MP600 CORE MINI 2TB"],
      [
        "VENGEANCE LPX 16GB (2 x 8GB) DDR4 DRAM 3200MHz C16 Memory Kit — Black",
        "VENGEANCE LPX 16GB (2 x 8GB) DDR4 DRAM 3200MHz C16",
      ],
    ];
    for (const [title, expected] of cases)
      expect(cleanOfficialName(title, name, corsair), title).toBe(expected);
  });

  it("other manufacturers' titles", () => {
    const quiet = config("be-quiet");
    expect(cleanOfficialName("DARK POWER 14 | 1000W", quiet.name, quiet.config)).toBe(
      "DARK POWER 14 1000W",
    );
    const nzxt = config("nzxt");
    expect(
      cleanOfficialName(
        "NZXT | C1000 Gold ATX 3.1 | 1000W 80 PLUS Gold PSU",
        nzxt.name,
        nzxt.config,
      ),
    ).toBe("C1000 Gold ATX 3.1");
    expect(
      cleanOfficialName("NZXT | F120Q | 120mm Quiet Airflow PWM Case Fan", nzxt.name, nzxt.config),
    ).toBe("F120Q");
  });
});
