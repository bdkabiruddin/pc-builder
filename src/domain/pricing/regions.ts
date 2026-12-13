import type { CurrencyCode } from "./money";

/**
 * Countries users can shop in. Each has a default currency; shops (retailers) and offers are tied
 * to one country. Adding a country = add it here (the reference-data sync inserts it) and add its
 * shops to the catalog data.
 */
export const REGIONS = [
  { code: "BD", name: "Bangladesh", currency: "BDT" },
  { code: "US", name: "United States", currency: "USD" },
  { code: "IN", name: "India", currency: "INR" },
  { code: "GB", name: "United Kingdom", currency: "GBP" },
  { code: "DE", name: "Germany", currency: "EUR" },
] as const satisfies readonly { code: string; name: string; currency: CurrencyCode }[];

export type RegionCode = (typeof REGIONS)[number]["code"];
export const REGION_CODES = REGIONS.map((region) => region.code) as [RegionCode, ...RegionCode[]];
export type Region = (typeof REGIONS)[number];

/** Cookie holding the user's selected country (read by server rendering and the API). */
export const REGION_COOKIE = "pcb_region";

export function isRegionCode(value: string | null | undefined): value is RegionCode {
  return REGIONS.some((region) => region.code === value);
}

export function regionByCode(code: string | null | undefined): Region | undefined {
  return REGIONS.find((region) => region.code === code);
}
