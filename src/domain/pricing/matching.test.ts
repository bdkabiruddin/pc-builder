import { describe, expect, it } from "vitest";
import { containsModelNumber, scoreListing } from "./matching";

const cpu = { manufacturer: "AMD", name: "Ryzen 5 5600G", category: "cpu" as const };

describe("scoreListing", () => {
  it("accepts the shop's page for the same product", () => {
    for (const url of [
      "https://www.startech.com.bd/amd-ryzen-5-5600g-processor",
      "https://www.ryans.com/amd-ryzen-5-5600g-3.9ghz-4.4ghz-am4-socket-processor",
      "https://www.skyland.com.bd/amd-ryzen-5-5600g-processor",
    ]) {
      expect(scoreListing(cpu, url).verdict, url).toBe("strong");
    }
  });

  it("rejects other models, bundles and ready-made PCs", () => {
    expect(scoreListing(cpu, "/amd-ryzen-5-5600gt-processor").verdict).toBe("none");
    expect(scoreListing(cpu, "/amd-ryzen-5-5600-processor").verdict).toBe("none");
    expect(scoreListing(cpu, "/amd-ryzen-5-5600g-gaming-pc").verdict).toBe("none");
    expect(scoreListing(cpu, "/combo-ryzen-5-5600g-b550m").verdict).toBe("none");
  });

  it("sends possible variants and unclear extras to review", () => {
    expect(scoreListing(cpu, "/amd-ryzen-5-5600g-processor-chinese-edition").verdict).toBe("weak");
    expect(scoreListing(cpu, "/amd-ryzen-5-5600g-tray-processor").verdict).toBe("weak");
    const gpu = {
      manufacturer: "MSI",
      name: "GeForce RTX 4060 VENTUS 2X BLACK 8G",
      category: "gpu" as const,
    };
    expect(
      scoreListing(gpu, "/msi-geforce-rtx-4060-ventus-2x-black-8g-oc-graphics-card").verdict,
    ).toBe("weak");
    expect(
      scoreListing(gpu, "/msi-geforce-rtx-4060-ventus-2x-black-8gb-graphics-card").verdict,
    ).toBe("strong");
    expect(
      scoreListing(gpu, "/msi-geforce-rtx-4060-ti-ventus-2x-black-8g-graphics-card").verdict,
    ).toBe("weak");
  });

  it("treats details in parentheses, years and CAS latency as soft", () => {
    const psu = { manufacturer: "Corsair", name: "RM750e (2023) 750W", category: "psu" as const };
    const result = scoreListing(psu, "/corsair-rm750e-750w-80-plus-gold-modular-power-supply");
    expect(result.verdict).toBe("weak"); // matches, but the year is not stated: review
    expect(result.reasons.join(" ")).toContain("not stated: 2023");
    const memory = {
      manufacturer: "Corsair",
      name: "Vengeance LPX DDR4-3200 8GB (1x8GB) CL16",
      category: "memory" as const,
    };
    expect(scoreListing(memory, "/corsair-vengeance-lpx-8gb-ddr4-3200mhz-ram").verdict).toBe(
      "weak",
    );
    expect(scoreListing(memory, "/corsair-vengeance-lpx-16gb-ddr4-3200mhz-ram").verdict).toBe(
      "none",
    );
  });
});

describe("containsModelNumber", () => {
  it("finds the box part number regardless of separators", () => {
    expect(containsModelNumber("Model: 100-100000252BOX", "100-100000252BOX")).toBe(true);
    expect(containsModelNumber("sku 100100000252box", "100-100000252BOX")).toBe(true);
    expect(containsModelNumber("Model: 100-100000263BOX", "100-100000252BOX")).toBe(false);
    expect(containsModelNumber("anything", null)).toBe(false);
    expect(containsModelNumber("SNV2S/1000G", "SNV2S/1000G")).toBe(true);
  });

  it("never matches a longer part number that starts with ours", () => {
    const url =
      "/us/en/p/memory/cmh32gx5m2e6000c36c/vengeance-rgb-32gb-memory-kit-cmh32gx5m2e6000c36c";
    expect(containsModelNumber(url, "CMH32GX5M2E6000C36")).toBe(false);
    expect(containsModelNumber(`${url} CMH32GX5M2E6000C36W`, "CMH32GX5M2E6000C36")).toBe(false);
    expect(
      containsModelNumber(
        "/us/en/p/ddr5-ram/cmh32gx5m2e6000c36/vengeance-rgb",
        "CMH32GX5M2E6000C36",
      ),
    ).toBe(true);
  });
});

describe("scoreListing with real shop titles (2026-12-13 trial)", () => {
  const i3 = {
    manufacturer: "Intel",
    name: "Core i3-12100",
    category: "cpu" as const,
    contextWords: ["12th Gen Core", "Alder Lake", "Core i3", "LGA1700"],
  };

  it("accepts generation and codename words from the product's own data", () => {
    expect(scoreListing(i3, "Intel Core i3-12100 12th Gen Alder Lake Processor").verdict).toBe(
      "strong",
    );
    expect(scoreListing(i3, "Intel 12th Gen Core i3-12100 Alder Lake Processor").verdict).toBe(
      "strong",
    );
    const apu = { manufacturer: "AMD", name: "Ryzen 5 5600G", category: "cpu" as const };
    expect(scoreListing(apu, "AMD Ryzen 5 5600G Processor with Radeon Graphics").verdict).toBe(
      "strong",
    );
  });

  it("rejects bundles that add other parts", () => {
    for (const title of [
      "Intel Core i3-12100 12th Gen Alder Lake Processor and 8GB RAM 256GB SSD",
      "Intel Core i3-12100 12th Gen Alder Lake Processor and RX 550 4G and M.2 250GB SSD",
      "Intel Core i3-12100 Processor Colorful H610M-E Motherboard with 256GB ssd",
    ]) {
      expect(scoreListing(i3, title).verdict, title).toBe("none");
    }
    const memory = {
      manufacturer: "Kingston",
      name: "FURY Beast DDR4-3200 8GB (1x8GB) CL16",
      category: "memory" as const,
    };
    expect(
      scoreListing(memory, "Kingston FURY Beast 8GB DDR4 3200MHz SODIMM Laptop RAM").verdict,
    ).toBe("none");
    const ssd = { manufacturer: "Samsung", name: "980 1TB", category: "storage" as const };
    expect(scoreListing(ssd, "Samsung 980 1TB NVMe SSD with external enclosure").verdict).toBe(
      "none",
    );
  });
});
