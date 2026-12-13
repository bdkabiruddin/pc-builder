import type { z } from "zod";
import type { CategoryCode } from "../categories";

export const UNITS = [
  "mm",
  "W",
  "GB",
  "MB",
  "MT/s",
  "MHz",
  "GHz",
  "MB/s",
  "Hz",
  "in",
  "slots",
  "bits",
  "nm",
  "dB(A)",
  "CFM",
  "g",
  "L",
  "V",
  "years",
  "TBW",
  "RPM",
  "px",
  "DPI",
  "cores",
  "threads",
  "ports",
  "headers",
] as const;
export type Unit = (typeof UNITS)[number];

/**
 * How an attribute can be filtered in the catalog UI.
 *  enum    → single value equality (facet list)
 *  multi   → value is a list; filter by "contains"
 *  range   → numeric min/max
 *  boolean → yes/no
 *  none    → not filterable (structured or descriptive values)
 */
export type FilterKind = "enum" | "multi" | "range" | "boolean" | "none";

export interface AttributeInput<S extends z.ZodType = z.ZodType> {
  readonly label: string;
  readonly schema: S;
  readonly unit?: Unit;
  readonly filter: FilterKind;
  /**
   * True when a compatibility rule or the power model reads this attribute. Critical attributes
   * drive the product's data-completeness score.
   */
  readonly critical: boolean;
  readonly description?: string;
  /**
   * Which direction is objectively better when comparing products (e.g. more cache, lower CAS
   * latency). Omitted when "better" depends on the use case (power draw, size, clocks vs. cores).
   */
  readonly better?: "higher" | "lower";
}

export interface AttributeDefinition<S extends z.ZodType = z.ZodType> extends AttributeInput<S> {
  readonly key: string;
  readonly category: CategoryCode;
  /** Display order within the category (declaration order). */
  readonly order: number;
}

type Defined<P extends string, T extends Record<string, AttributeInput>> = {
  readonly [K in keyof T & string as `${P}.${K}`]: AttributeDefinition<T[K]["schema"]> & {
    readonly key: `${P}.${K}`;
  };
};

/**
 * Declares the attributes of one category under a key prefix:
 * `defineAttributes("cpu", "cpu", { socket: {...} })` yields the key `cpu.socket`.
 */
export function defineAttributes<P extends string, const T extends Record<string, AttributeInput>>(
  prefix: P,
  category: CategoryCode,
  inputs: T,
): Defined<P, T> {
  const result: Record<string, AttributeDefinition> = {};
  Object.entries(inputs).forEach(([name, input], index) => {
    const key = `${prefix}.${name}`;
    result[key] = { ...input, key, category, order: index };
  });
  return result as Defined<P, T>;
}
