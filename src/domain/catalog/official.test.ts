import { describe, expect, it } from "vitest";
import { categoryForPath, cleanOfficialName } from "./official";

const none = { nameAliases: [], stripTitlePatterns: [] };

describe("cleanOfficialName", () => {
  it("removes trademark signs, the brand, site names and category words", () => {
    expect(cleanOfficialName("AMD Ryzen™ 5 5600G Desktop Processor | AMD", "AMD", none)).toBe(
      "Ryzen 5 5600G",
    );
    expect(cleanOfficialName("Intel® Core™ i5-12400F Processor", "Intel", none)).toBe(
      "Core i5-12400F",
    );
    expect(cleanOfficialName("NV2 PCIe 4.0 NVMe SSD – Kingston Technology", "Kingston", none)).toBe(
      "NV2 PCIe 4.0 NVMe",
    );
    expect(
      cleanOfficialName("TUF GAMING B650-PLUS WIFI | Motherboards | ASUS Global", "ASUS", none),
    ).toBe("TUF GAMING B650-PLUS WIFI");
  });

  it("keeps a variant after '|' and drops site or category names", () => {
    expect(cleanOfficialName("PURE POWER 12 | 1000W", "be quiet!", none)).toBe(
      "PURE POWER 12 1000W",
    );
    expect(cleanOfficialName("Smart BX1 RGB 550W – Thermaltake Global", "Thermaltake", none)).toBe(
      "Smart BX1 RGB 550W",
    );
  });

  it("handles a brand before the separator", () => {
    expect(
      cleanOfficialName("NZXT | H9 Flow | Large Dual-Chamber ATX Airflow Case", "NZXT", none),
    ).toBe("H9 Flow");
  });

  it("applies the manufacturer's own aliases and patterns", () => {
    expect(
      cleanOfficialName("CORSAIR RM850x Fully Modular Low-Noise ATX Power Supply", "Corsair", {
        nameAliases: ["CORSAIR"],
        stripTitlePatterns: ["\\s+Fully Modular.*$"],
      }),
    ).toBe("RM850x");
  });
});

describe("familyName", () => {
  it("drops capacity, wattage, speed and latency but keeps the memory type", async () => {
    const { familyName } = await import("./official");
    expect(familyName("FOCUS GX-750")).toBe("FOCUS GX");
    expect(familyName("FOCUS GX-850 (ATX 3) 850W")).toBe("FOCUS GX");
    expect(familyName("FURY Beast DDR4-3200 16GB (2x8GB) CL16")).toBe("FURY Beast DDR4");
    expect(familyName("NV2 1TB")).toBe("NV2");
    expect(familyName("990 PRO 2TB")).toBe("990 PRO");
  });
});

describe("categoryForPath", () => {
  const config = {
    categories: [
      { category: "cpu" as const, pathPattern: "^/en/products/processors/desktops/" },
      { category: "gpu" as const, pathPattern: "^/en/products/graphics/desktops/" },
    ],
  };
  it("maps product paths to categories and ignores the rest", () => {
    expect(
      categoryForPath("/en/products/processors/desktops/ryzen/5000/amd-ryzen-5-5600g.html", config)
        ?.category,
    ).toBe("cpu");
    expect(categoryForPath("/en/products/processors/laptop/ryzen/x.html", config)).toBeNull();
  });
});
