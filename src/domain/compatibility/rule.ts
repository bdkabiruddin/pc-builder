import { type BuildComponent, type BuildSnapshot, componentOf, componentsOf } from "../build/build";
import { type AttributeKey, type AttributeValue, getAttribute } from "../hardware/attributes";
import type { CategoryCode } from "../hardware/categories";
import { formatSpecValue } from "../hardware/format";
import { effectiveConfidence, getFact } from "../hardware/spec-sheet";
import type { PowerEstimate } from "../power/power";
import { weakestConfidence } from "../shared/confidence";
import type { ExpansionPlan } from "./expansion-planner";
import type {
  ComponentRef,
  Evidence,
  Finding,
  MissingSpec,
  RuleGroup,
  RuleOutcomeInput,
  RuleParams,
  RuleReference,
  Severity,
} from "./types";

/** A typed request to read one attribute of one component. */
export type SpecRequest = readonly [BuildComponent, AttributeKey];

type ValuesOf<M extends Record<string, SpecRequest>> = {
  [P in keyof M]: AttributeValue<M[P][1]>;
};

export type ReadResult<M extends Record<string, SpecRequest>> =
  | { readonly known: true; readonly values: ValuesOf<M>; readonly evidence: Evidence[] }
  | {
      readonly known: false;
      readonly values: Partial<ValuesOf<M>>;
      readonly evidence: Evidence[];
      readonly missing: MissingSpec[];
    };

export function componentRef(component: BuildComponent): ComponentRef {
  return {
    itemId: component.itemId,
    productId: component.product.id,
    category: component.product.category,
    name: component.product.name,
  };
}

export function evidenceFor(component: BuildComponent, key: AttributeKey): Evidence | undefined {
  const fact = getFact(component.product, key);
  if (!fact) return undefined;
  return {
    itemId: component.itemId,
    productId: component.product.id,
    componentName: component.product.name,
    attribute: key,
    label: getAttribute(key).label,
    value: fact.value,
    display: formatSpecValue(key, fact.value),
    confidence: effectiveConfidence(fact),
    verification: fact.verification,
    sourceKind: fact.sourceKind,
  };
}

export function missingSpec(component: BuildComponent, key: AttributeKey): MissingSpec {
  return {
    itemId: component.itemId,
    productId: component.product.id,
    componentName: component.product.name,
    attribute: key,
    label: getAttribute(key).label,
  };
}

/** Everything a rule may use while evaluating. */
export class RuleContext<P extends RuleParams = RuleParams> {
  constructor(
    readonly rule: CompatibilityRule<P>,
    readonly build: BuildSnapshot,
    readonly params: P,
    readonly severity: Severity,
    private readonly inputs: { readonly power: PowerEstimate; readonly expansion: ExpansionPlan },
  ) {}

  get power(): PowerEstimate {
    return this.inputs.power;
  }

  get expansion(): ExpansionPlan {
    return this.inputs.expansion;
  }

  one(category: CategoryCode): BuildComponent | undefined {
    return componentOf(this.build, category);
  }

  all(category: CategoryCode): readonly BuildComponent[] {
    return componentsOf(this.build, category);
  }

  /**
   * Reads several attributes at once. If any is missing, `known` is false and `missing` lists
   * every missing attribute so the finding can tell the user exactly what data is absent.
   */
  read<const M extends Record<string, SpecRequest>>(requests: M): ReadResult<M> {
    const values: Record<string, unknown> = {};
    const evidence: Evidence[] = [];
    const missing: MissingSpec[] = [];
    for (const [name, [component, key]] of Object.entries(requests)) {
      const item = evidenceFor(component, key);
      if (item) {
        values[name] = item.value;
        evidence.push(item);
      } else {
        missing.push(missingSpec(component, key));
      }
    }
    if (missing.length > 0) {
      return { known: false, values: values as Partial<ValuesOf<M>>, evidence, missing };
    }
    return { known: true, values: values as ValuesOf<M>, evidence };
  }

  /** Reads an optional-constraint attribute (absence means "no published constraint"). */
  optional<K extends AttributeKey>(
    component: BuildComponent,
    key: K,
  ): { value: AttributeValue<K>; evidence: Evidence } | undefined {
    const evidence = evidenceFor(component, key);
    if (!evidence) return undefined;
    return { value: evidence.value as AttributeValue<K>, evidence };
  }

  outcome(input: RuleOutcomeInput): Finding {
    const evidence = input.evidence ?? [];
    const missing = input.missing ?? [];
    const confidence =
      input.status === "unknown"
        ? "low"
        : weakestConfidence(
            evidence.map((item) => item.confidence),
            evidence.length > 0 ? "high" : "medium",
          );
    return {
      ruleId: this.rule.id,
      ruleVersion: this.rule.version,
      group: this.rule.group,
      status: input.status,
      severity: input.severity ?? this.severity,
      title: input.title,
      explanation: input.explanation,
      resolution: input.resolution,
      affected: dedupeRefs(input.affected),
      evidence,
      missing,
      confidence,
      references: this.rule.references,
    };
  }

  /** Standard "could not verify" outcome for missing data. */
  unknown(
    title: string,
    affected: readonly BuildComponent[],
    result: { readonly missing: readonly MissingSpec[]; readonly evidence: readonly Evidence[] },
    explanation?: string,
  ): Finding {
    const labels = result.missing.map((item) => `${item.label} of ${item.componentName}`);
    return this.outcome({
      status: "unknown",
      title,
      explanation:
        explanation ??
        `This check could not be completed because the following specification${labels.length === 1 ? " is" : "s are"} missing: ${labels.join("; ")}.`,
      resolution:
        "Verify the missing specifications in the manufacturer's documentation before buying.",
      affected: affected.map(componentRef),
      evidence: result.evidence,
      missing: result.missing,
    });
  }
}

function dedupeRefs(refs: readonly ComponentRef[]): ComponentRef[] {
  const seen = new Set<string>();
  return refs.filter((ref) => {
    if (seen.has(ref.itemId)) return false;
    seen.add(ref.itemId);
    return true;
  });
}

export type RuleResult = Finding | readonly Finding[] | null;

export interface CompatibilityRule<P extends RuleParams = RuleParams> {
  /** Stable identifier, e.g. "cpu.socket". Never reuse an id for different semantics. */
  readonly id: string;
  /** Increment whenever the rule's logic or messages change meaningfully. */
  readonly version: number;
  readonly group: RuleGroup;
  readonly title: string;
  readonly description: string;
  /** Importance of the check; used when the result is unknown or failing. */
  readonly severity: Severity;
  readonly references: readonly RuleReference[];
  /** Tunable numeric parameters with their defaults. */
  readonly defaults: P;
  /** Returns null when the rule does not apply to this build (e.g. components absent). */
  evaluate(ctx: RuleContext<P>): RuleResult;
}

export function defineRule<P extends RuleParams = Record<string, never>>(
  rule: CompatibilityRule<P>,
): CompatibilityRule<P> {
  return rule;
}
