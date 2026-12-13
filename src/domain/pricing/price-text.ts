/**
 * Reads a price as printed on a shop page: "13,999৳", "৳ 1,23,400", "Tk. 25,500.00", "BDT 25500",
 * Bengali digits ("১৩,৯৯৯"). Returns the amount in major units, or null when the text has no
 * price ("To be announced", "Call for price", "0").
 */
const BENGALI_DIGITS = "০১২৩৪৫৬৭৮৯";

export function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (digit) => String(BENGALI_DIGITS.indexOf(digit)));
}

export function parsePriceText(text: string | null | undefined): number | null {
  if (!text) return null;
  const normalized = normalizeDigits(text).replace(/ /g, " ");
  const match = /\d[\d,]*(?:\.\d+)?/.exec(normalized);
  if (!match) return null;
  const raw = match[0].replace(/,/g, "");
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

/** Structured-data prices: "13999.0000", "13999", 13999, "13,999.00". */
export function parseStructuredPrice(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value === "string") return parsePriceText(value);
  return null;
}
