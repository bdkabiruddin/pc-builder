import { describe, expect, it } from "vitest";
import { CURRENCY_CODES } from "./money";
import { isRegionCode, REGION_CODES, REGIONS, regionByCode } from "./regions";

describe("regions", () => {
  it("each country has a supported currency and a unique code", () => {
    expect(new Set(REGION_CODES).size).toBe(REGIONS.length);
    for (const region of REGIONS) expect(CURRENCY_CODES).toContain(region.currency);
  });

  it("recognises only listed codes", () => {
    expect(isRegionCode("BD")).toBe(true);
    expect(isRegionCode("bd")).toBe(false);
    expect(isRegionCode("ZZ")).toBe(false);
    expect(isRegionCode(undefined)).toBe(false);
    expect(regionByCode("BD")).toMatchObject({ name: "Bangladesh", currency: "BDT" });
    expect(regionByCode(null)).toBeUndefined();
  });
});
