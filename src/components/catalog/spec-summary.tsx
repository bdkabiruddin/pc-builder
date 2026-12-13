import type { AttributeKey } from "@/domain/hardware/attributes";
import { getAttribute } from "@/domain/hardware/attributes";
import type { CategoryCode } from "@/domain/hardware/categories";
import { formatSpecValue } from "@/domain/hardware/format";
import type { SpecSheet } from "@/domain/hardware/spec-sheet";
import { SUMMARY_ATTRIBUTES } from "@/domain/hardware/summary";

/** Inline list of the category's key specifications; unknown values are shown as such. */
export function SpecSummary({
  category,
  specs,
  limit = 5,
}: {
  category: CategoryCode;
  specs: SpecSheet;
  limit?: number;
}) {
  const keys = SUMMARY_ATTRIBUTES[category].slice(0, limit);
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {keys.map((key: AttributeKey) => {
        const fact = specs[key];
        return (
          <div key={key} className="flex gap-1">
            <dt className="text-fg-subtle">{getAttribute(key).label}</dt>
            <dd className={fact ? "font-mono text-fg tabular" : "text-fg-subtle italic"}>
              {fact ? formatSpecValue(key, fact.value) : "unknown"}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
