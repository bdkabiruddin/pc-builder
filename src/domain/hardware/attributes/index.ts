import type { z } from "zod";
import type { CategoryCode } from "../categories";
import { CASE_ATTRIBUTES } from "./case";
import { COOLER_ATTRIBUTES, FAN_ATTRIBUTES } from "./cooling";
import { CPU_ATTRIBUTES } from "./cpu";
import type { AttributeDefinition } from "./define";
import { GPU_ATTRIBUTES } from "./gpu";
import { MEMORY_ATTRIBUTES } from "./memory";
import { MOTHERBOARD_ATTRIBUTES } from "./motherboard";
import {
  ACCESSORY_ATTRIBUTES,
  AUDIO_ATTRIBUTES,
  KEYBOARD_ATTRIBUTES,
  MONITOR_ATTRIBUTES,
  MOUSE_ATTRIBUTES,
  OS_ATTRIBUTES,
} from "./peripherals";
import { PSU_ATTRIBUTES } from "./psu";
import { STORAGE_ATTRIBUTES } from "./storage";

export type { AttributeDefinition, FilterKind, Unit } from "./define";
export { UNITS } from "./define";

/** The complete attribute registry. Keys are globally unique ("<prefix>.<name>"). */
export const ATTRIBUTES = {
  ...CPU_ATTRIBUTES,
  ...COOLER_ATTRIBUTES,
  ...MOTHERBOARD_ATTRIBUTES,
  ...MEMORY_ATTRIBUTES,
  ...GPU_ATTRIBUTES,
  ...STORAGE_ATTRIBUTES,
  ...CASE_ATTRIBUTES,
  ...PSU_ATTRIBUTES,
  ...FAN_ATTRIBUTES,
  ...OS_ATTRIBUTES,
  ...MONITOR_ATTRIBUTES,
  ...KEYBOARD_ATTRIBUTES,
  ...MOUSE_ATTRIBUTES,
  ...AUDIO_ATTRIBUTES,
  ...ACCESSORY_ATTRIBUTES,
} as const;

export type AttributeKey = keyof typeof ATTRIBUTES;
export type AttributeValue<K extends AttributeKey> = z.output<(typeof ATTRIBUTES)[K]["schema"]>;

const ATTRIBUTE_LIST: readonly AttributeDefinition[] = Object.values(ATTRIBUTES);

export function isAttributeKey(key: string): key is AttributeKey {
  return Object.prototype.hasOwnProperty.call(ATTRIBUTES, key);
}

export function getAttribute(key: AttributeKey): AttributeDefinition {
  return ATTRIBUTES[key];
}

export function listAttributes(): readonly AttributeDefinition[] {
  return ATTRIBUTE_LIST;
}

export function attributesForCategory(category: CategoryCode): readonly AttributeDefinition[] {
  return ATTRIBUTE_LIST.filter((attribute) => attribute.category === category).sort(
    (a, b) => a.order - b.order,
  );
}

export function criticalAttributesForCategory(
  category: CategoryCode,
): readonly AttributeDefinition[] {
  return attributesForCategory(category).filter((attribute) => attribute.critical);
}

export type AttributeParseResult =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string };

/**
 * Validates a raw value against an attribute's schema. Values are never coerced: a string "120"
 * for a numeric attribute is rejected so that bad imports surface instead of being "fixed".
 */
export function parseAttributeValue(key: string, raw: unknown): AttributeParseResult {
  if (!isAttributeKey(key)) return { ok: false, error: `Unknown attribute "${key}"` };
  const result = ATTRIBUTES[key].schema.safeParse(raw);
  if (result.success) return { ok: true, value: result.data };
  const issue = result.error.issues[0];
  const path = issue && issue.path.length > 0 ? ` at ${issue.path.join(".")}` : "";
  return { ok: false, error: `${key}${path}: ${issue?.message ?? "invalid value"}` };
}
