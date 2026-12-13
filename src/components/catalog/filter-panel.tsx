"use client";

import type { FacetResult, FilterSelection } from "@/domain/hardware/filters";
import { SUMMARY_ATTRIBUTES } from "@/domain/hardware/summary";
import { cn } from "@/lib/cn";

/**
 * Facet filter controls. Inputs are uncontrolled and named exactly like the URL parameters
 * (`f.<facet>`, `f.<facet>.min`, `f.<facet>.max`), so the same markup works inside a plain GET
 * form (catalog, also without JavaScript) and inside the builder's picker.
 * `selection` provides the initial state; remount (change `key`) to reset.
 */

const VISIBLE_OPTIONS = 6;
/** Facets expanded by default: the category's key specifications (plus any active filter). */
const KEY_FACETS = new Set<string>(Object.values(SUMMARY_ATTRIBUTES).flat());

/** Deterministic element id, so focus can be restored after the form is re-created. */
export function filterInputId(facetId: string, suffix: string): string {
  return `f-${facetId}-${suffix}`.replace(/[^A-Za-z0-9_-]/g, "_");
}
const OPEN_FACETS = 2;

function count(value: number) {
  return <span className="ml-auto font-mono text-xs text-fg-subtle tabular">{value}</span>;
}

function OptionList({ facet, selection }: { facet: FacetResult; selection: FilterSelection }) {
  const selected = selection[facet.id];
  const chosen = new Set(selected?.kind === "values" ? selected.values : []);
  const options = facet.options;
  const visible = options.filter(
    (option, index) => index < VISIBLE_OPTIONS || chosen.has(option.value),
  );
  const hidden = options.filter(
    (option, index) => index >= VISIBLE_OPTIONS && !chosen.has(option.value),
  );
  const render = (option: (typeof options)[number]) => (
    <label
      key={option.value}
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-surface-2 pointer-coarse:py-2.5",
        option.count === 0 && !chosen.has(option.value) && "text-fg-subtle",
      )}
    >
      <input
        id={filterInputId(facet.id, option.value)}
        type="checkbox"
        name={`f.${facet.id}`}
        value={option.value}
        defaultChecked={chosen.has(option.value)}
        className="size-4 accent-[var(--accent)] pointer-coarse:size-5"
      />
      <span className="min-w-0 truncate">{option.label}</span>
      {count(option.count)}
    </label>
  );
  return (
    <div className="space-y-0.5">
      {visible.map(render)}
      {hidden.length > 0 ? (
        <details>
          <summary className="cursor-pointer px-1.5 py-1 text-xs font-medium text-accent select-none hover:underline pointer-coarse:py-2.5 pointer-coarse:text-sm">
            Show {hidden.length} more
          </summary>
          <div className="mt-0.5 space-y-0.5">{hidden.map(render)}</div>
        </details>
      ) : null}
    </div>
  );
}

function BooleanOptions({ facet, selection }: { facet: FacetResult; selection: FilterSelection }) {
  const selected = selection[facet.id];
  const current = selected?.kind === "boolean" ? String(selected.value) : "";
  const countFor = (value: string) =>
    facet.options.find((option) => option.value === value)?.count ?? 0;
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={facet.label}>
      {[
        { value: "", label: "Any" },
        { value: "true", label: `Yes (${countFor("true")})` },
        { value: "false", label: `No (${countFor("false")})` },
      ].map((option) => (
        <label
          key={option.value}
          className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 py-1 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft pointer-coarse:px-3 pointer-coarse:py-2"
        >
          <input
            id={filterInputId(facet.id, option.value || "any")}
            type="radio"
            name={`f.${facet.id}`}
            value={option.value}
            defaultChecked={current === option.value}
            className="size-3.5 accent-[var(--accent)]"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

function RangeInputs({ facet, selection }: { facet: FacetResult; selection: FilterSelection }) {
  const selected = selection[facet.id];
  const range = selected?.kind === "range" ? selected : undefined;
  const unit = facet.unit ? ` ${facet.unit}` : "";
  const input = (bound: "min" | "max") => (
    <label
      className="flex flex-1 flex-col gap-0.5 text-xs text-fg-muted"
      htmlFor={filterInputId(facet.id, bound)}
    >
      {bound === "min" ? "Min" : "Max"}
      <input
        id={filterInputId(facet.id, bound)}
        type="number"
        inputMode="decimal"
        step="any"
        name={`f.${facet.id}.${bound}`}
        defaultValue={range?.[bound] ?? ""}
        placeholder={facet.range ? String(bound === "min" ? facet.range.min : facet.range.max) : ""}
        className="h-8 w-full rounded-md border border-border-strong bg-bg px-2 text-sm text-fg tabular placeholder:text-fg-subtle"
      />
    </label>
  );
  return (
    <div>
      <div className="flex gap-2">
        {input("min")}
        {input("max")}
      </div>
      {facet.range ? (
        <p className="mt-1 text-xs text-fg-subtle">
          Range in results: {facet.range.min}–{facet.range.max}
          {unit}
        </p>
      ) : null}
    </div>
  );
}

export function FilterPanel({
  facets,
  selection,
  className,
}: {
  facets: readonly FacetResult[];
  selection: FilterSelection;
  className?: string;
}) {
  // Facets without any known value (and not in use) cannot narrow anything down.
  const shown = facets.filter((facet) => facet.knownCount > 0 || facet.active);
  if (shown.length === 0) {
    return (
      <p className={cn("text-sm text-fg-muted", className)}>
        No specification filters for these results.
      </p>
    );
  }
  return (
    <div className={cn("divide-y divide-border", className)}>
      {shown.map((facet, index) => (
        <details
          key={facet.id}
          open={facet.active || KEY_FACETS.has(facet.id) || index < OPEN_FACETS}
          className="group py-2"
        >
          <summary className="flex cursor-pointer items-center gap-2 py-1 text-sm font-medium select-none pointer-coarse:py-2.5">
            <span className="min-w-0 flex-1 truncate">
              {facet.label}
              {facet.unit && facet.kind === "range" ? (
                <span className="font-normal text-fg-subtle"> ({facet.unit})</span>
              ) : null}
            </span>
            {facet.active ? (
              <span
                className="size-2 rounded-full bg-accent"
                aria-label="Filter active"
                role="img"
              />
            ) : null}
          </summary>
          <div className="pt-1.5">
            {facet.kind === "range" ? (
              <RangeInputs facet={facet} selection={selection} />
            ) : facet.kind === "boolean" ? (
              <BooleanOptions facet={facet} selection={selection} />
            ) : (
              <OptionList facet={facet} selection={selection} />
            )}
            {facet.unknownCount > 0 ? (
              <p
                className="mt-1 text-xs text-fg-subtle"
                title="Products whose value for this specification is not in our data"
              >
                {facet.unknownCount} without data{facet.active ? " (excluded)" : ""}
              </p>
            ) : null}
          </div>
        </details>
      ))}
    </div>
  );
}

/** Non-empty name/value pairs of a form, in document order. */
export function formParams(form: HTMLFormElement): [string, string][] {
  const params: [string, string][] = [];
  for (const [key, value] of new FormData(form)) {
    if (typeof value === "string" && value.trim() !== "") params.push([key, value.trim()]);
  }
  return params;
}
