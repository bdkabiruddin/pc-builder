import { describe, expect, it } from "vitest";
import { addMoney, formatMoney, fromMajor, money, multiplyMoney } from "./money";
import { type PriceObservation, priceBuild, priceFreshness, selectPrice } from "./prices";

const now = new Date("2026-12-13T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

function obs(
  partial: Partial<PriceObservation> & Pick<PriceObservation, "price">,
): PriceObservation {
  return {
    productId: "p1",
    kind: "manual",
    regionCode: "BD",
    retailerName: "Retailer A",
    availability: "in_stock",
    observedAt: daysAgo(1),
    url: null,
    ...partial,
  };
}

describe("money", () => {
  it("converts and adds without floating point drift", () => {
    expect(fromMajor(449.99, "USD").amountMinor).toBe(44999);
    expect(addMoney(fromMajor(0.1, "USD"), fromMajor(0.2, "USD")).amountMinor).toBe(30);
    expect(multiplyMoney(money(1999, "USD"), 3).amountMinor).toBe(5997);
  });

  it("refuses mixed currencies and fractional minor units", () => {
    expect(() => addMoney(money(1, "USD"), money(1, "BDT"))).toThrow();
    expect(() => fromMajor(1.005, "USD")).toThrow();
    expect(() => money(1.5, "USD")).toThrow();
  });

  it("formats with the currency's conventions", () => {
    expect(formatMoney(money(44900, "USD"))).toBe("$449");
    expect(formatMoney(money(44999, "USD"))).toBe("$449.99");
    expect(formatMoney(money(5_250_000, "BDT"))).toBe("৳52,500");
    expect(formatMoney(money(12_340_000, "BDT"))).toBe("৳1,23,400");
  });
});

describe("priceFreshness", () => {
  it("classifies by kind-specific thresholds", () => {
    expect(priceFreshness({ kind: "live", observedAt: daysAgo(0.5) }, now)).toBe("fresh");
    expect(priceFreshness({ kind: "live", observedAt: daysAgo(2) }, now)).toBe("aging");
    expect(priceFreshness({ kind: "manual", observedAt: daysAgo(60) }, now)).toBe("stale");
    expect(priceFreshness({ kind: "msrp", observedAt: daysAgo(900) }, now)).toBe("reference");
  });
});

describe("selectPrice", () => {
  const options = { currency: "BDT" as const, regionCode: "BD", now };

  it("prefers fresh in-region offers and the lowest price among equals", () => {
    const chosen = selectPrice(
      [
        obs({ price: money(5_000_000, "BDT"), retailerName: "A" }),
        obs({ price: money(4_900_000, "BDT"), retailerName: "B" }),
        obs({ price: money(4_000_000, "BDT"), retailerName: "Stale", observedAt: daysAgo(90) }),
      ],
      options,
    );
    expect(chosen?.observation.retailerName).toBe("B");
    expect(chosen?.alternatives).toBe(2);
  });

  it("prefers in-stock offers over cheaper out-of-stock ones", () => {
    const chosen = selectPrice(
      [
        obs({ price: money(100, "BDT"), availability: "out_of_stock" }),
        obs({ price: money(200, "BDT") }),
      ],
      options,
    );
    expect(chosen?.observation.price.amountMinor).toBe(200);
  });

  it("falls back to MSRP as a labelled reference", () => {
    const chosen = selectPrice(
      [obs({ price: money(44900, "USD"), kind: "msrp", regionCode: null })],
      { ...options, currency: "USD" },
    );
    expect(chosen?.isReference).toBe(true);
  });

  it("ignores other currencies instead of converting silently", () => {
    expect(selectPrice([obs({ price: money(44900, "USD") })], options)).toBeNull();
  });
});

describe("priceBuild", () => {
  it("totals priced lines and reports unpriced items without counting them as zero", () => {
    const pricing = priceBuild(
      [
        { itemId: "a", productId: "p1", category: "cpu", quantity: 1 },
        { itemId: "b", productId: "p2", category: "memory", quantity: 2 },
        { itemId: "c", productId: "p3", category: "case", quantity: 1 },
      ],
      new Map([
        ["p1", [obs({ price: money(3_000_000, "BDT") })]],
        ["p2", [obs({ productId: "p2", price: money(1_000_000, "BDT") })]],
      ]),
      { currency: "BDT", regionCode: "BD", now },
    );
    expect(pricing.subtotal.amountMinor).toBe(5_000_000);
    expect(pricing.pricedCount).toBe(2);
    expect(pricing.itemCount).toBe(3);
    expect(pricing.unpricedItemIds).toEqual(["c"]);
    expect(pricing.isComplete).toBe(false);
  });
});
