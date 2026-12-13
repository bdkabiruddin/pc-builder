import { describe, expect, it } from "vitest";
import { money } from "./money";
import {
  priceBuildByStore,
  rankOffer,
  type RankedOffer,
  sortOffers,
  type StoreOffer,
  summarizeOffers,
} from "./store-pricing";

const now = new Date("2026-12-13T12:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

function offer(shop: string, amount: number | null, extra: Partial<StoreOffer> = {}): RankedOffer {
  return rankOffer(
    {
      retailerSlug: shop.toLowerCase().replace(/\s+/g, "-"),
      retailerName: shop,
      price: amount === null ? null : money(amount * 100, "BDT"),
      availability: "in_stock",
      kind: "scraped",
      url: `https://${shop}.example/p`,
      checkedAt: hoursAgo(2),
      ...extra,
    },
    now,
  );
}

describe("offers for one product", () => {
  it("ranks in stock first, then by price; no price and stale last", () => {
    const sorted = sortOffers([
      offer("Stale", 9000, { checkedAt: hoursAgo(24 * 5) }),
      offer("No price", null, { availability: "out_of_stock" }),
      offer("Out", 9500, { availability: "out_of_stock" }),
      offer("Dear", 14500),
      offer("Cheap", 13599),
      offer("Preorder", 12000, { availability: "preorder" }),
    ]);
    expect(sorted.map((entry) => entry.retailerName)).toEqual([
      "Cheap",
      "Dear",
      "Preorder",
      "Out",
      "No price",
      "Stale",
    ]);
  });

  it("summarizes the range over shops that can sell it now", () => {
    const summary = summarizeOffers([
      offer("A", 13599),
      offer("B", 14500),
      offer("C", 12000, { availability: "out_of_stock" }),
      offer("D", 9000, { checkedAt: hoursAgo(24 * 5) }),
      offer("E", null),
    ]);
    expect(summary).toEqual({
      low: money(1359900, "BDT"),
      high: money(1450000, "BDT"),
      pricedStores: 2,
      inStockStores: 2,
      listedStores: 5,
    });
    expect(summarizeOffers([]).low).toBeNull();
  });
});

describe("priceBuildByStore", () => {
  const items = [
    { itemId: "cpu", productId: "p-cpu", quantity: 1 },
    { itemId: "ram", productId: "p-ram", quantity: 2 },
    { itemId: "ssd", productId: "p-ssd", quantity: 1 },
  ];
  const offers = new Map([
    ["p-cpu", [offer("Alpha", 14000), offer("Beta", 13500)]],
    ["p-ram", [offer("Alpha", 3000), offer("Beta", 3200, { availability: "preorder" })]],
    ["p-ssd", [offer("Alpha", 8000), offer("Beta", null, { availability: "out_of_stock" })]],
  ]);

  it("totals each shop, ranking complete shops first, never guessing missing parts", () => {
    const result = priceBuildByStore(items, offers, { currency: "BDT" });
    expect(
      result.stores.map((store) => [
        store.retailerName,
        store.total.amountMinor,
        store.pricedItems,
      ]),
    ).toEqual([
      ["Alpha", (14000 + 2 * 3000 + 8000) * 100, 3],
      ["Beta", (13500 + 2 * 3200) * 100, 2],
    ]);
    expect(result.stores[0]?.complete).toBe(true);
    expect(result.stores[1]?.complete).toBe(false);
    expect(result.stores[1]?.inStockItems).toBe(1);
  });

  it("builds the cheapest mix across shops", () => {
    const result = priceBuildByStore(items, offers, { currency: "BDT" });
    expect(result.bestMix.total.amountMinor).toBe((13500 + 2 * 3000 + 8000) * 100);
    expect(result.bestMix.stores).toEqual(["Beta", "Alpha"]);
    expect(result.bestMix.complete).toBe(true);
  });

  it("can count in-stock offers only", () => {
    const result = priceBuildByStore(items, offers, { currency: "BDT", inStockOnly: true });
    const beta = result.stores.find((store) => store.retailerName === "Beta");
    expect(beta?.pricedItems).toBe(1); // the preorder memory no longer counts
    expect(result.bestMix.lines.find((line) => line.itemId === "ram")?.offer?.retailerName).toBe(
      "Alpha",
    );
  });

  it("handles an empty build and parts without any offer", () => {
    expect(priceBuildByStore([], offers, { currency: "BDT" }).stores).toEqual([]);
    const result = priceBuildByStore([{ itemId: "x", productId: "none", quantity: 1 }], offers, {
      currency: "BDT",
    });
    expect(result.bestMix).toMatchObject({ pricedItems: 0, complete: false, stores: [] });
  });
});
