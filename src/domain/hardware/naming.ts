/**
 * Product naming rule (D-019): a product's name is the manufacturer's official name as published
 * on its product page or box label, never a shop's listing title. The manufacturer is stored
 * separately, and the box-label part number goes in `modelNumber`. This validator rejects the
 * typical additions shops make to listing titles.
 */

export interface NameIssue {
  readonly code:
    | "LENGTH"
    | "WHITESPACE"
    | "PRICE_OR_CURRENCY"
    | "SHOP_PHRASE"
    | "EMOJI"
    | "MANUFACTURER_REPEATED"
    | "LISTING_SEPARATOR";
  readonly message: string;
}

const CURRENCY = /[৳$€£₹]|\b(?:tk|bdt|usd|inr|taka|rupees?)\b/i;
const SHOP_PHRASES =
  /\b(?:price|prices|best|cheap|cheapest|offer|offers|discount|sale|deal|deals|original|genuine|authentic|warranty|guarantee|emi|brand new|new arrival|in stock|free shipping|in bd|in bangladesh|bangladesh|for gaming pc|buy)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;

export function validateProductName(name: string, manufacturerName?: string): NameIssue[] {
  const issues: NameIssue[] = [];
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    issues.push({ code: "LENGTH", message: "Use the official product name (2–120 characters)." });
  }
  if (trimmed !== name || /\s{2,}/.test(name)) {
    issues.push({ code: "WHITESPACE", message: "Remove leading, trailing or repeated spaces." });
  }
  if (CURRENCY.test(trimmed)) {
    issues.push({
      code: "PRICE_OR_CURRENCY",
      message: "Prices and currencies belong to shop offers, not to the product name.",
    });
  }
  const phrase = SHOP_PHRASES.exec(trimmed);
  if (phrase) {
    issues.push({
      code: "SHOP_PHRASE",
      message: `"${phrase[0]}" looks like a shop listing phrase; use the manufacturer's product name.`,
    });
  }
  if (EMOJI.test(trimmed))
    issues.push({ code: "EMOJI", message: "Product names cannot contain emoji." });
  if (/[|]/.test(trimmed)) {
    issues.push({
      code: "LISTING_SEPARATOR",
      message: 'Listing separators such as "|" are not part of official names.',
    });
  }
  if (manufacturerName && trimmed.toLowerCase().startsWith(`${manufacturerName.toLowerCase()} `)) {
    issues.push({
      code: "MANUFACTURER_REPEATED",
      message: `Do not repeat the manufacturer ("${manufacturerName}") in the product name; it is stored separately.`,
    });
  }
  return issues;
}
