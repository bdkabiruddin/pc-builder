import { describe, expect, it } from "vitest";
import { normalizeAvailability } from "./collection";
import { parsePriceText, parseStructuredPrice } from "./price-text";

describe("parsePriceText", () => {
  it("reads shop price formats", () => {
    expect(parsePriceText("13,999৳")).toBe(13999);
    expect(parsePriceText("৳ 1,23,400")).toBe(123400);
    expect(parsePriceText("Tk. 25,500.00")).toBe(25500);
    expect(parsePriceText("BDT 25500")).toBe(25500);
    expect(parsePriceText("১৩,৯৯৯৳")).toBe(13999);
  });

  it("returns null when there is no price", () => {
    for (const text of ["To be announced", "Call for price", "0", "৳0", "", null, undefined]) {
      expect(parsePriceText(text)).toBeNull();
    }
  });

  it("reads structured values", () => {
    expect(parseStructuredPrice("13999.0000")).toBe(13999);
    expect(parseStructuredPrice(14500)).toBe(14500);
    expect(parseStructuredPrice("0.00")).toBeNull();
    expect(parseStructuredPrice({})).toBeNull();
  });
});

describe("normalizeAvailability", () => {
  it("maps schema.org values and shop wording", () => {
    expect(normalizeAvailability("http://schema.org/InStock")).toBe("in_stock");
    expect(normalizeAvailability("https:\\/\\/schema.org\\/OutOfStock")).toBe("out_of_stock");
    expect(normalizeAvailability("PreOrder")).toBe("preorder");
    expect(normalizeAvailability("In Stock")).toBe("in_stock");
    expect(normalizeAvailability("Out Of Stock")).toBe("out_of_stock");
    expect(normalizeAvailability("Stock Out")).toBe("out_of_stock");
    expect(normalizeAvailability("Upcoming")).toBe("out_of_stock");
    expect(normalizeAvailability("Pre-Order")).toBe("preorder");
    expect(normalizeAvailability("Something else")).toBeNull();
  });
});
