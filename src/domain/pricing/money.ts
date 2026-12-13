import { z } from "zod";
import { invariant } from "../shared/assert";

/**
 * Supported currencies (ISO 4217). `minorUnits` is the ISO exponent; amounts are always stored
 * as integers in minor units to avoid floating-point rounding.
 */
export const CURRENCIES = {
  USD: { name: "US Dollar", minorUnits: 2, locale: "en-US", display: "symbol" },
  // As Bangladeshi shops write it: ৳1,23,400 (lakh grouping, taka sign).
  BDT: { name: "Bangladeshi Taka", minorUnits: 2, locale: "en-IN", display: "narrowSymbol" },
  EUR: { name: "Euro", minorUnits: 2, locale: "de-DE", display: "symbol" },
  GBP: { name: "Pound Sterling", minorUnits: 2, locale: "en-GB", display: "symbol" },
  INR: { name: "Indian Rupee", minorUnits: 2, locale: "en-IN", display: "symbol" },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as CurrencyCode[];
export const CurrencyCodeSchema = z.enum(CURRENCY_CODES as [CurrencyCode, ...CurrencyCode[]]);

export interface Money {
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
}

export function money(amountMinor: number, currency: CurrencyCode): Money {
  invariant(
    Number.isSafeInteger(amountMinor),
    `Money amount must be a safe integer, got ${amountMinor}`,
  );
  return { amountMinor, currency };
}

/** Converts a major-unit decimal (e.g. 449.99) into minor units, rejecting excess precision. */
export function fromMajor(amount: number, currency: CurrencyCode): Money {
  const factor = 10 ** CURRENCIES[currency].minorUnits;
  const minor = Math.round(amount * factor);
  invariant(
    Math.abs(minor - amount * factor) < 1e-6,
    `${amount} has more precision than ${currency} allows`,
  );
  return money(minor, currency);
}

export function addMoney(a: Money, b: Money): Money {
  invariant(a.currency === b.currency, `Cannot add ${a.currency} to ${b.currency}`);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

export function multiplyMoney(value: Money, factor: number): Money {
  invariant(
    Number.isInteger(factor) && factor >= 0,
    "Money can only be multiplied by a non-negative integer",
  );
  return money(value.amountMinor * factor, value.currency);
}

export function toMajor(value: Money): number {
  return value.amountMinor / 10 ** CURRENCIES[value.currency].minorUnits;
}

export function formatMoney(
  value: Money,
  options: { locale?: string; compact?: boolean } = {},
): string {
  const meta = CURRENCIES[value.currency];
  const fractionDigits = value.amountMinor % 10 ** meta.minorUnits === 0 ? 0 : meta.minorUnits;
  return new Intl.NumberFormat(options.locale ?? meta.locale, {
    style: "currency",
    currency: value.currency,
    currencyDisplay: meta.display,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: meta.minorUnits,
    notation: options.compact ? "compact" : "standard",
  }).format(toMajor(value));
}
