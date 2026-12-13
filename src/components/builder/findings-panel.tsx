"use client";

import { STATUS_META, StatusBadge } from "@/components/compat/status";
import { sourceLabel, VerificationBadge } from "@/components/compat/provenance";
import { Badge, TONE_TEXT } from "@/components/ui/badge";
import type { CompatibilityStatus } from "@/domain/compatibility/types";
import type { DraftEvaluationJson } from "@/lib/contracts";

type Finding = DraftEvaluationJson["compatibility"]["findings"][number];

const GROUPS: {
  key: string;
  title: string;
  filter: (finding: Finding) => boolean;
  open: boolean;
  hint?: string;
}[] = [
  {
    key: "incompatible",
    title: "Incompatible",
    filter: (f) => f.status === "incompatible",
    open: true,
  },
  {
    key: "unknown-major",
    title: "Could not be verified",
    filter: (f) => f.status === "unknown" && (f.severity === "critical" || f.severity === "major"),
    open: true,
    hint: "These checks need specifications we don't have yet. Confirm them in the manufacturer's documentation before buying.",
  },
  {
    key: "attention",
    title: "Requires attention",
    filter: (f) => f.status === "attention",
    open: true,
  },
  {
    key: "limited",
    title: "Compatible with limitations",
    filter: (f) => f.status === "limited",
    open: true,
  },
  {
    key: "unknown-minor",
    title: "Minor checks without data",
    filter: (f) => f.status === "unknown" && f.severity !== "critical" && f.severity !== "major",
    open: false,
  },
  {
    key: "compatible",
    title: "Passed checks",
    filter: (f) => f.status === "compatible",
    open: false,
  },
];

function FindingItem({ finding }: { finding: Finding }) {
  // For missing-data findings the list of missing specifications says it all; the generic
  // explanation and advice would only repeat it.
  const compactUnknown = finding.status === "unknown" && finding.missing.length > 0;
  return (
    <li className="rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium">{finding.title}</p>
        <StatusBadge status={finding.status as CompatibilityStatus} short />
      </div>
      {compactUnknown ? null : (
        <p className="mt-1.5 text-sm text-fg-muted">{finding.explanation}</p>
      )}
      {finding.resolution && !compactUnknown ? (
        <p className="mt-2 text-sm">
          <span className="font-medium">What to do: </span>
          <span className="text-fg-muted">{finding.resolution}</span>
        </p>
      ) : null}
      {finding.missing.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs text-fg-muted">Missing specifications:</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {finding.missing.map((missing) => (
              <li key={`${missing.itemId}-${missing.attribute}`}>
                <Badge tone="unknown" className="whitespace-normal">
                  {missing.label} · {missing.componentName}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <details className="mt-2 text-xs text-fg-muted">
        <summary className="cursor-pointer select-none hover:text-fg pointer-coarse:py-2">
          Evidence · {finding.confidence} confidence · rule {finding.ruleId} v{finding.ruleVersion}
        </summary>
        {finding.evidence.length > 0 ? (
          <table className="mt-2 w-full">
            <caption className="sr-only">Specifications used by this check</caption>
            <tbody>
              {finding.evidence.map((item) => (
                <tr key={`${item.itemId}-${item.attribute}`} className="align-top">
                  <td className="py-1 pr-2">
                    <span className="text-fg">{item.componentName}</span>
                    <span className="block text-fg-subtle">{item.label}</span>
                  </td>
                  <td className="py-1 pr-2 font-mono text-fg tabular">{item.display}</td>
                  <td className="py-1">
                    <span className="flex flex-col items-start gap-1">
                      <VerificationBadge verification={item.verification} />
                      <span className="text-fg-subtle">{sourceLabel(item.sourceKind)}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-2">
            This check used computed values (see the power estimate) rather than individual
            specifications.
          </p>
        )}
        {finding.references.length > 0 ? (
          <p className="mt-2">
            Reference:{" "}
            {finding.references
              .map((reference) => `${reference.title} (${reference.publisher})`)
              .join("; ")}
          </p>
        ) : null}
      </details>
    </li>
  );
}

export function FindingsPanel({ evaluation }: { evaluation: DraftEvaluationJson }) {
  const findings = evaluation.compatibility.findings;
  if (findings.length === 0) {
    return (
      <p className="text-sm text-fg-muted">
        Add at least two related parts (for example a CPU and a motherboard) to run compatibility
        checks.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {GROUPS.map((group) => {
        const items = findings.filter(group.filter);
        if (items.length === 0) return null;
        const statusKey = (
          group.key.startsWith("unknown") ? "unknown" : group.key
        ) as CompatibilityStatus;
        const meta = STATUS_META[statusKey];
        return (
          <details key={group.key} open={group.open} className="group">
            <summary className="flex cursor-pointer items-center gap-2 py-1 text-sm font-semibold select-none pointer-coarse:py-2.5">
              <meta.Icon className={`size-4 ${TONE_TEXT[meta.tone]}`} />
              {group.title}
              <span className="font-mono text-xs font-normal text-fg-subtle">{items.length}</span>
            </summary>
            {group.hint ? <p className="mt-1 text-xs text-fg-muted">{group.hint}</p> : null}
            <ul className="mt-2 space-y-2">
              {items.map((finding, index) => (
                <FindingItem key={`${finding.ruleId}-${index}`} finding={finding} />
              ))}
            </ul>
          </details>
        );
      })}
      {evaluation.compatibility.errors.length > 0 ? (
        <p className="text-xs text-bad">
          {evaluation.compatibility.errors.length} check(s) failed internally and are reported as
          unknown.
        </p>
      ) : null}
    </div>
  );
}
