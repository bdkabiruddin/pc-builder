import type { BuildSnapshot } from "../build/build";
import { estimatePower, POWER_MODEL, type PowerEstimate, type PowerModel } from "../power/power";
import { weakestConfidence } from "../shared/confidence";
import { planBuildExpansion } from "./expansion-planner";
import { type CompatibilityRule, componentRef, RuleContext } from "./rule";
import { DEFAULT_RULES } from "./rules";
import {
  COMPATIBILITY_STATUSES,
  type CompatibilityReport,
  type CompatibilityStatus,
  type Finding,
  type RuleRunSummary,
  type RuleSettings,
  SEVERITIES,
  type Verdict,
} from "./types";

/**
 * Engine version. Bump the minor version when rules are added or changed, the major version when
 * the report contract changes. Stored with every persisted evaluation.
 */
export const ENGINE_VERSION = "1.1.0";

export interface EvaluateOptions {
  readonly rules?: readonly CompatibilityRule[];
  readonly settings?: RuleSettings;
  readonly powerModel?: PowerModel;
}

const STATUS_ORDER: Readonly<Record<CompatibilityStatus, number>> = {
  incompatible: 0,
  unknown: 1,
  attention: 2,
  limited: 3,
  compatible: 4,
};

const SEVERITY_ORDER = Object.fromEntries(
  SEVERITIES.map((severity, index) => [severity, index]),
) as Record<(typeof SEVERITIES)[number], number>;

function toArray(result: Finding | readonly Finding[] | null): readonly Finding[] {
  if (result === null) return [];
  return Array.isArray(result) ? (result as readonly Finding[]) : [result as Finding];
}

function blocksVerdict(finding: Finding): boolean {
  return finding.severity === "critical" || finding.severity === "major";
}

export function deriveVerdict(findings: readonly Finding[], hasComponents: boolean): Verdict {
  if (!hasComponents) return "empty";
  if (findings.some((finding) => finding.status === "incompatible")) return "incompatible";
  if (findings.some((finding) => finding.status === "unknown" && blocksVerdict(finding)))
    return "unverified";
  if (findings.some((finding) => finding.status === "attention")) return "attention";
  if (findings.some((finding) => finding.status === "limited")) return "limited";
  return "compatible";
}

export function sortFindings(findings: readonly Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      a.ruleId.localeCompare(b.ruleId),
  );
}

export interface BuildCompatibilityResult {
  readonly report: CompatibilityReport;
  readonly power: PowerEstimate;
}

/**
 * Runs every enabled rule against the build. A rule that throws does not abort the evaluation:
 * it yields an "unknown" finding at the rule's severity and is listed in `errors`, so a bug can
 * never turn into a silent "compatible".
 */
export function evaluateCompatibility(
  build: BuildSnapshot,
  options: EvaluateOptions = {},
): BuildCompatibilityResult {
  const rules = options.rules ?? DEFAULT_RULES;
  const settings = options.settings ?? {};
  const power = estimatePower(build, options.powerModel ?? POWER_MODEL);
  const expansion = planBuildExpansion(build);

  const findings: Finding[] = [];
  const evaluated: RuleRunSummary[] = [];
  const notApplicable: string[] = [];
  const disabled: string[] = [];
  const errors: { ruleId: string; message: string }[] = [];

  for (const rule of rules) {
    const setting = settings[rule.id];
    if (setting?.enabled === false) {
      disabled.push(rule.id);
      continue;
    }
    const params = { ...rule.defaults, ...(setting?.params ?? {}) };
    const severity = setting?.severity ?? rule.severity;
    const ctx = new RuleContext(rule, build, params, severity, { power, expansion });
    try {
      const produced = toArray(rule.evaluate(ctx));
      if (produced.length === 0) {
        notApplicable.push(rule.id);
        continue;
      }
      evaluated.push({ id: rule.id, version: rule.version });
      findings.push(...produced);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push({ ruleId: rule.id, message });
      evaluated.push({ id: rule.id, version: rule.version });
      findings.push(
        ctx.outcome({
          status: "unknown",
          title: `${rule.title}: check failed`,
          explanation:
            "This check failed with an internal error and could not be completed. The issue has been reported.",
          affected: build.components.map(componentRef),
        }),
      );
    }
  }

  const sorted = sortFindings(findings);
  const counts = Object.fromEntries(COMPATIBILITY_STATUSES.map((status) => [status, 0])) as Record<
    CompatibilityStatus,
    number
  >;
  for (const finding of sorted) counts[finding.status] += 1;

  const report: CompatibilityReport = {
    engineVersion: ENGINE_VERSION,
    powerModelVersion: power.modelVersion,
    verdict: deriveVerdict(sorted, build.components.length > 0),
    confidence: weakestConfidence(
      sorted.filter((finding) => finding.status !== "unknown").map((finding) => finding.confidence),
      sorted.length > 0 ? "high" : "low",
    ),
    findings: sorted,
    counts,
    minorUnknowns: sorted.filter(
      (finding) => finding.status === "unknown" && !blocksVerdict(finding),
    ).length,
    rulesEvaluated: evaluated,
    rulesNotApplicable: notApplicable,
    rulesDisabled: disabled,
    errors,
  };
  return { report, power };
}
