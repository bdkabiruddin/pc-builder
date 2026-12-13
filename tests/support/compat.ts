import { expect } from "vitest";
import type { BuildSnapshot } from "@/domain/build/build";
import { evaluateCompatibility, type EvaluateOptions } from "@/domain/compatibility/engine";
import type { CompatibilityStatus, Finding } from "@/domain/compatibility/types";

export function findingsFor(
  build: BuildSnapshot,
  ruleId: string,
  options?: EvaluateOptions,
): Finding[] {
  return evaluateCompatibility(build, options).report.findings.filter(
    (finding) => finding.ruleId === ruleId,
  );
}

/** Asserts the rule produced exactly one finding and returns it. */
export function onlyFinding(
  build: BuildSnapshot,
  ruleId: string,
  options?: EvaluateOptions,
): Finding {
  const findings = findingsFor(build, ruleId, options);
  expect(findings, `expected exactly one finding for ${ruleId}`).toHaveLength(1);
  return findings[0]!;
}

export function statusOf(build: BuildSnapshot, ruleId: string): CompatibilityStatus {
  return onlyFinding(build, ruleId).status;
}

export function statusesOf(build: BuildSnapshot, ruleId: string): CompatibilityStatus[] {
  return findingsFor(build, ruleId).map((finding) => finding.status);
}
