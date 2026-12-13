import { capConfidence, type Confidence } from "../shared/confidence";
import type { CategoryCode } from "./categories";
import {
  type AttributeKey,
  type AttributeValue,
  criticalAttributesForCategory,
  getAttribute,
} from "./attributes";

export const SOURCE_KINDS = [
  "manufacturer",
  "retailer",
  "review",
  "community",
  "import",
  "curated_seed",
  "estimate",
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const VERIFICATION_STATES = ["verified", "unverified", "disputed"] as const;
export type Verification = (typeof VERIFICATION_STATES)[number];

/** A known specification value together with the evidence behind it. */
export interface SpecFact<T = unknown> {
  readonly value: T;
  readonly confidence: Confidence;
  readonly verification: Verification;
  readonly sourceKind: SourceKind;
}

/** Attribute key → fact. A missing key means the value is unknown. */
export type SpecSheet = { readonly [K in AttributeKey]?: SpecFact<AttributeValue<K>> };

export interface ComponentSnapshot {
  readonly id: string;
  readonly category: CategoryCode;
  readonly name: string;
  readonly manufacturer: string;
  readonly specs: SpecSheet;
}

export function getFact<K extends AttributeKey>(
  component: ComponentSnapshot,
  key: K,
): SpecFact<AttributeValue<K>> | undefined {
  return component.specs[key] as SpecFact<AttributeValue<K>> | undefined;
}

export function getValue<K extends AttributeKey>(
  component: ComponentSnapshot,
  key: K,
): AttributeValue<K> | undefined {
  return getFact(component, key)?.value;
}

/**
 * The confidence a consumer may place in a fact, after accounting for verification and source.
 * Unverified data is capped at medium; disputed, community and estimated data are capped at low.
 */
export function effectiveConfidence(fact: SpecFact): Confidence {
  let level = fact.confidence;
  if (fact.verification === "unverified") level = capConfidence(level, "medium");
  if (fact.verification === "disputed") level = capConfidence(level, "low");
  if (fact.sourceKind === "community" || fact.sourceKind === "estimate") {
    level = capConfidence(level, "low");
  }
  return level;
}

export interface CompletenessReport {
  /** 0–1 share of critical attributes that are known. */
  readonly score: number;
  readonly knownCritical: number;
  readonly totalCritical: number;
  readonly missingCritical: readonly AttributeKey[];
  /** Share of known critical attributes that are verified. */
  readonly verifiedShare: number;
}

/**
 * Some critical attributes only apply to certain variants (e.g. radiator size only for liquid
 * coolers, M.2 size only for M.2 drives). Returns false when the attribute is irrelevant for this
 * component and should not count against completeness.
 */
export function isAttributeApplicable(component: ComponentSnapshot, key: AttributeKey): boolean {
  switch (key) {
    case "cooler.height_mm":
    case "cooler.ram_clearance_mm":
      return getValue(component, "cooler.type") !== "liquid";
    case "cooler.radiator_mm":
    case "cooler.radiator_thickness_mm":
      return getValue(component, "cooler.type") !== "air";
    case "storage.m2_size":
      return (
        getValue(component, "storage.form_factor") === "m2" ||
        getValue(component, "storage.form_factor") === undefined
      );
    case "storage.pcie_gen":
    case "storage.pcie_lanes":
      return (
        getValue(component, "storage.interface") !== "sata" &&
        getValue(component, "storage.interface") !== "sas"
      );
    default:
      return true;
  }
}

export function computeCompleteness(component: ComponentSnapshot): CompletenessReport {
  const critical = criticalAttributesForCategory(component.category)
    .map((attribute) => attribute.key as AttributeKey)
    .filter((key) => isAttributeApplicable(component, key));
  const missing: AttributeKey[] = [];
  let verified = 0;
  for (const key of critical) {
    const fact = component.specs[key];
    if (!fact) missing.push(key);
    else if (fact.verification === "verified") verified += 1;
  }
  const known = critical.length - missing.length;
  return {
    score: critical.length === 0 ? 1 : known / critical.length,
    knownCritical: known,
    totalCritical: critical.length,
    missingCritical: missing,
    verifiedShare: known === 0 ? 0 : verified / known,
  };
}

/** Human label with unit for an attribute, e.g. "Length (mm)". */
export function attributeLabel(key: AttributeKey): string {
  return getAttribute(key).label;
}
