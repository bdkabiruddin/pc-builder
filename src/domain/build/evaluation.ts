import { evaluateCompatibility, type EvaluateOptions } from "../compatibility/engine";
import type { CompatibilityReport } from "../compatibility/types";
import type { PowerEstimate } from "../power/power";
import { type BuildCompletion, type BuildSnapshot, computeCompletion } from "./build";

export interface BuildEvaluation {
  readonly completion: BuildCompletion;
  readonly compatibility: CompatibilityReport;
  readonly power: PowerEstimate;
}

/** Full deterministic evaluation of a build: completion, compatibility and power. */
export function evaluateBuild(
  build: BuildSnapshot,
  options: EvaluateOptions = {},
): BuildEvaluation {
  const { report, power } = evaluateCompatibility(build, options);
  return { completion: computeCompletion(build), compatibility: report, power };
}
