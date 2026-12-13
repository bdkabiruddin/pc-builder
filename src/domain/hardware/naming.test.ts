import { describe, expect, it } from "vitest";
import { validateProductName } from "./naming";

const codes = (name: string, manufacturer?: string) =>
  validateProductName(name, manufacturer).map((issue) => issue.code);

describe("validateProductName", () => {
  it("accepts official manufacturer names", () => {
    for (const name of [
      "Ryzen 7 9800X3D",
      "GeForce RTX 4070 Founders Edition",
      "ROG STRIX B650-A GAMING WIFI",
      "Trident Z5 Neo RGB DDR5-6000 32GB (2x16GB) CL30",
      "WD_BLACK SN850X 2TB",
      "MasterBox NR200P V2",
    ]) {
      expect(codes(name, "AMD"), name).toEqual([]);
    }
  });

  it("rejects shop listing titles", () => {
    expect(codes("Corsair Vengeance 32GB DDR5 RAM Best Price in BD", "Corsair")).toEqual(
      expect.arrayContaining(["SHOP_PHRASE", "MANUFACTURER_REPEATED"]),
    );
    expect(codes("RTX 4070 12GB ৳ 75,000")).toContain("PRICE_OR_CURRENCY");
    expect(codes("Ryzen 5 5600 (Original Box)")).toContain("SHOP_PHRASE");
    expect(codes("Ryzen 5 5600 3 Years Warranty")).toContain("SHOP_PHRASE");
    expect(codes("Ryzen 5 5600 | Star Tech")).toContain("LISTING_SEPARATOR");
    expect(codes("Ryzen 5 5600 🔥")).toContain("EMOJI");
    expect(codes(" Ryzen 5 5600")).toContain("WHITESPACE");
  });
});
