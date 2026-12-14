import { describe, expect, it } from "vitest";
import { scoreListing } from "@/domain/pricing/matching";
import { pickBest } from "./pick-best";

describe("pickBest", () => {
  const subject = { manufacturer: "NZXT", name: "H9 Flow", category: "case" as const };
  const judge = (title: string) => ({ title, result: scoreListing(subject, title) });

  it("prefers the exact model over sibling pages that also match", () => {
    expect(pickBest([judge("H9 Flow RGB"), judge("H9 Flow"), judge("H9 Flow RGB+")])?.title).toBe(
      "H9 Flow",
    );
  });

  it("stays undecided when two pages match equally well", () => {
    expect(pickBest([judge("H9 Flow RGB"), judge("H9 Flow ARGB")])).toBeNull();
    expect(pickBest([judge("H9 Elite")])).toBeNull();
  });
});

describe("Wi-Fi spellings", () => {
  it("match WIFI in names", () => {
    const board = {
      manufacturer: "ASUS",
      name: "PRIME B550M-A WIFI",
      category: "motherboard" as const,
    };
    expect(
      scoreListing(board, "/bd/motherboards-components/motherboards/prime/prime-b550m-a-wi-fi/")
        .verdict,
    ).not.toBe("none");
    expect(scoreListing(board, "PRIME B550M-A (WI-FI)").verdict).toBe("strong");
  });
});

describe("candidateUrls", () => {
  it("puts the address with our exact part number first among many variants", async () => {
    const { buildUrlIndex, candidateUrls } = await import("./discovery");
    const urls = ["c36c", "c36w", "c36k", "c36bcb", "c36wc"].map(
      (suffix) =>
        `https://www.corsair.example/us/en/p/memory/cmh32gx5m2e6000${suffix}/vengeance-rgb-32gb-2x16gb-ddr5-dram-6000mts-cl36-memory-kit-cmh32gx5m2e6000${suffix}`,
    );
    urls.push(
      "https://www.corsair.example/us/en/p/ddr5-ram/cmh32gx5m2e6000c36/vengeance-rgb-32gb-2x16gb-ddr5-dram-6000mt-s-c36-memory-kit-black-cmh32gx5m2e6000c36",
    );
    const top = candidateUrls(buildUrlIndex(urls, { excludeUrlPatterns: [] }), {
      manufacturer: "Corsair",
      name: "Vengeance RGB DDR5-6000 32GB (2x16GB) CL36",
      modelNumber: "CMH32GX5M2E6000C36",
      category: "memory",
    });
    expect(top[0]?.url).toContain("/ddr5-ram/cmh32gx5m2e6000c36/");
    expect(top[0]?.result.verdict).toBe("strong");
  });
});
