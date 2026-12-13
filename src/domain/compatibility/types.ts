import type { BuildSnapshot } from "../build/build";
import type { CategoryCode } from "../hardware/categories";
import type { AttributeKey } from "../hardware/attributes";
import type { SourceKind, Verification } from "../hardware/spec-sheet";
import type { PowerEstimate } from "../power/power";
import type { Confidence } from "../shared/confidence";
import type { ExpansionPlan } from "./expansion-planner";

/**
 * Outcome of a single check, ordered from best to worst for display purposes.
 *  compatible   – works as intended, based on known data
 *  limited      – works, with a documented limitation (e.g. runs at a lower speed)
 *  attention    – likely works but the user must act or verify (adapter, BIOS update, tight fit)
 *  unknown      – required data is missing; the check could not be completed
 *  incompatible – will not work
 */
export const COMPATIBILITY_STATUSES = [
  "compatible",
  "limited",
  "attention",
  "unknown",
  "incompatible",
] as const;
export type CompatibilityStatus = (typeof COMPATIBILITY_STATUSES)[number];

/** How much a check matters: drives the overall verdict when the result is unknown. */
export const SEVERITIES = ["critical", "major", "minor", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const RULE_GROUPS = [
  "cpu-motherboard",
  "memory",
  "gpu",
  "cooling",
  "power",
  "storage",
  "case",
  "display",
  "software",
] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number];

export interface ComponentRef {
  readonly itemId: string;
  readonly productId: string;
  readonly category: CategoryCode;
  readonly name: string;
}

export interface Evidence {
  readonly itemId: string;
  readonly productId: string;
  readonly componentName: string;
  readonly attribute: AttributeKey;
  readonly label: string;
  readonly value: unknown;
  readonly display: string;
  readonly confidence: Confidence;
  readonly verification: Verification;
  readonly sourceKind: SourceKind;
}

export interface MissingSpec {
  readonly itemId: string;
  readonly productId: string;
  readonly componentName: string;
  readonly attribute: AttributeKey;
  readonly label: string;
}

export interface RuleReference {
  readonly title: string;
  readonly publisher: string;
  readonly url?: string;
}

export interface Finding {
  readonly ruleId: string;
  readonly ruleVersion: number;
  readonly group: RuleGroup;
  readonly status: CompatibilityStatus;
  readonly severity: Severity;
  readonly title: string;
  readonly explanation: string;
  readonly resolution?: string;
  readonly affected: readonly ComponentRef[];
  readonly evidence: readonly Evidence[];
  readonly missing: readonly MissingSpec[];
  readonly confidence: Confidence;
  readonly references: readonly RuleReference[];
}

/** Numeric, admin-tunable parameters of a rule (thresholds, margins). */
export type RuleParams = Readonly<Record<string, number>>;

/** Per-rule overrides managed by administrators. */
export interface RuleSetting {
  readonly enabled?: boolean;
  readonly severity?: Severity;
  readonly params?: Readonly<Record<string, number>>;
}
export type RuleSettings = Readonly<Record<string, RuleSetting>>;

export interface RuleOutcomeInput {
  readonly status: CompatibilityStatus;
  readonly title: string;
  readonly explanation: string;
  readonly resolution?: string;
  readonly affected: readonly ComponentRef[];
  readonly evidence?: readonly Evidence[];
  readonly missing?: readonly MissingSpec[];
  /** Overrides the rule's default severity for this outcome. */
  readonly severity?: Severity;
}

export interface EvaluationInputs {
  readonly build: BuildSnapshot;
  readonly power: PowerEstimate;
  readonly expansion: ExpansionPlan;
}

export type Verdict =
  "empty" | "compatible" | "limited" | "attention" | "unverified" | "incompatible";

export interface RuleRunSummary {
  readonly id: string;
  readonly version: number;
}

export interface CompatibilityReport {
  readonly engineVersion: string;
  readonly powerModelVersion: string;
  readonly verdict: Verdict;
  readonly confidence: Confidence;
  readonly findings: readonly Finding[];
  readonly counts: Readonly<Record<CompatibilityStatus, number>>;
  /** Unknown findings on minor/info checks: do not block the verdict but are disclosed. */
  readonly minorUnknowns: number;
  readonly rulesEvaluated: readonly RuleRunSummary[];
  readonly rulesNotApplicable: readonly string[];
  readonly rulesDisabled: readonly string[];
  readonly errors: readonly { readonly ruleId: string; readonly message: string }[];
}
