import { attributesForCategory, type AttributeKey, getAttribute, type Unit } from "./attributes";
import type { CategoryCode } from "./categories";
import type { SpecSheet } from "./spec-sheet";

/**
 * Catalog facets and filters.
 *
 * Facets are derived from the attribute registry (`filter` kind) plus a few derived counts over
 * structured attributes. Selections travel as URL query parameters so that the catalog (a plain
 * GET form), the builder's picker and the API all share one format:
 *
 *   f.<facetId>=<value>        enum / multi (repeat for several values: OR within a facet)
 *   f.<facetId>=true|false     boolean
 *   f.<facetId>.min=<number>   range lower bound (inclusive)
 *   f.<facetId>.max=<number>   range upper bound (inclusive)
 *
 * Different facets combine with AND. A product whose value is unknown never matches an active
 * filter for that facet: unknown is not "probably fine".
 */

export type FacetKind = "enum" | "multi" | "range" | "boolean";

export interface FacetDerivation {
  readonly type: "count";
  /** Count only array elements whose `field` equals `equals`. */
  readonly where?: { readonly field: string; readonly equals: string };
}

export interface FacetDefinition {
  readonly id: string;
  readonly label: string;
  readonly unit?: Unit;
  readonly kind: FacetKind;
  /** Attribute holding the data (for derived facets: the structured attribute). */
  readonly source: AttributeKey;
  readonly derive?: FacetDerivation;
  readonly better?: "higher" | "lower";
  readonly description?: string;
}

export const FILTER_PARAM_PREFIX = "f.";
const MAX_VALUES_PER_FACET = 50;
const MAX_VALUE_LENGTH = 100;

const DERIVED_FACETS: readonly (FacetDefinition & { readonly category: CategoryCode })[] = [
  {
    category: "motherboard",
    id: "motherboard.m2_slot_count",
    label: "M.2 slots",
    kind: "range",
    source: "motherboard.m2_slots",
    derive: { type: "count" },
    better: "higher",
  },
  {
    category: "motherboard",
    id: "motherboard.x16_slot_count",
    label: "x16-length PCIe slots",
    kind: "range",
    source: "motherboard.pcie_slots",
    derive: { type: "count", where: { field: "physical", equals: "x16" } },
    better: "higher",
  },
  {
    category: "gpu",
    id: "gpu.output_count",
    label: "Display outputs",
    kind: "range",
    source: "gpu.outputs",
    derive: { type: "count" },
    better: "higher",
  },
];

const cache = new Map<CategoryCode, readonly FacetDefinition[]>();

export function facetsForCategory(category: CategoryCode): readonly FacetDefinition[] {
  const cached = cache.get(category);
  if (cached) return cached;
  const fromRegistry: FacetDefinition[] = attributesForCategory(category)
    .filter((attribute) => attribute.filter !== "none")
    .map((attribute) => ({
      id: attribute.key,
      label: attribute.label,
      unit: attribute.unit,
      kind: attribute.filter as FacetKind,
      source: attribute.key as AttributeKey,
      better: attribute.better,
      description: attribute.description,
    }));
  const derived = DERIVED_FACETS.filter((facet) => facet.category === category).map(
    ({ category: _category, ...facet }) => facet,
  );
  const result = [...fromRegistry, ...derived];
  cache.set(category, result);
  return result;
}

export function facetById(category: CategoryCode, id: string): FacetDefinition | undefined {
  return facetsForCategory(category).find((facet) => facet.id === id);
}

export type FacetSelection =
  | { readonly kind: "values"; readonly values: readonly string[] }
  | { readonly kind: "range"; readonly min?: number; readonly max?: number }
  | { readonly kind: "boolean"; readonly value: boolean };

export type FilterSelection = Readonly<Record<string, FacetSelection>>;

function parseNumber(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Parses filter parameters for a category. Unknown facets, malformed numbers and empty values
 * are ignored (filters are user input and must never cause an error page).
 */
export function parseFilterParams(
  category: CategoryCode,
  entries: Iterable<readonly [string, string]>,
): FilterSelection {
  const values = new Map<string, Set<string>>();
  const ranges = new Map<string, { min?: number; max?: number }>();
  const booleans = new Map<string, Set<string>>();

  for (const [rawKey, rawValue] of entries) {
    if (!rawKey.startsWith(FILTER_PARAM_PREFIX)) continue;
    const key = rawKey.slice(FILTER_PARAM_PREFIX.length);
    const value = rawValue.trim();
    if (value === "" || value.length > MAX_VALUE_LENGTH) continue;

    const bound = key.endsWith(".min") ? "min" : key.endsWith(".max") ? "max" : null;
    if (bound) {
      const facet = facetById(category, key.slice(0, -4));
      const number = parseNumber(value);
      if (facet?.kind !== "range" || number === undefined) continue;
      const range = ranges.get(facet.id) ?? {};
      range[bound] = number;
      ranges.set(facet.id, range);
      continue;
    }

    const facet = facetById(category, key);
    if (!facet) continue;
    if (facet.kind === "boolean") {
      if (value !== "true" && value !== "false") continue;
      booleans.set(facet.id, (booleans.get(facet.id) ?? new Set()).add(value));
    } else if (facet.kind === "enum" || facet.kind === "multi") {
      const set = values.get(facet.id) ?? new Set<string>();
      if (set.size < MAX_VALUES_PER_FACET) set.add(value);
      values.set(facet.id, set);
    }
  }

  const selection: Record<string, FacetSelection> = {};
  for (const [id, set] of values) selection[id] = { kind: "values", values: [...set].sort() };
  for (const [id, range] of ranges) selection[id] = { kind: "range", ...range };
  for (const [id, set] of booleans) {
    // "Yes" and "No" together means no constraint.
    if (set.size === 1) selection[id] = { kind: "boolean", value: set.has("true") };
  }
  return selection;
}

export function filterSelectionToParams(selection: FilterSelection): [string, string][] {
  const params: [string, string][] = [];
  for (const id of Object.keys(selection).sort()) {
    const entry = selection[id];
    if (!entry) continue;
    if (entry.kind === "values") {
      for (const value of entry.values) params.push([`${FILTER_PARAM_PREFIX}${id}`, value]);
    } else if (entry.kind === "boolean") {
      params.push([`${FILTER_PARAM_PREFIX}${id}`, String(entry.value)]);
    } else {
      if (entry.min !== undefined)
        params.push([`${FILTER_PARAM_PREFIX}${id}.min`, String(entry.min)]);
      if (entry.max !== undefined)
        params.push([`${FILTER_PARAM_PREFIX}${id}.max`, String(entry.max)]);
    }
  }
  return params;
}

export function activeFilterCount(selection: FilterSelection): number {
  return Object.keys(selection).length;
}

/** The comparable value of a facet for one product; undefined when unknown. */
export function facetValue(
  facet: FacetDefinition,
  specs: SpecSheet,
): string | number | boolean | readonly string[] | undefined {
  const fact = specs[facet.source];
  if (!fact) return undefined;
  const value: unknown = fact.value;
  if (facet.derive) {
    if (!Array.isArray(value)) return undefined;
    const where = facet.derive.where;
    return where
      ? value.filter((item) => (item as Record<string, unknown>)[where.field] === where.equals)
          .length
      : value.length;
  }
  switch (facet.kind) {
    case "range":
      return typeof value === "number" ? value : undefined;
    case "boolean":
      return typeof value === "boolean" ? value : undefined;
    case "multi":
      return Array.isArray(value) ? value.map(String) : undefined;
    case "enum":
      return value === null || typeof value === "object" ? undefined : String(value);
  }
}

export function matchesFacet(
  facet: FacetDefinition,
  selection: FacetSelection,
  specs: SpecSheet,
): boolean {
  const value = facetValue(facet, specs);
  if (value === undefined) return false;
  switch (selection.kind) {
    case "values":
      if (Array.isArray(value)) return selection.values.some((wanted) => value.includes(wanted));
      return selection.values.includes(String(value));
    case "boolean":
      return value === selection.value;
    case "range":
      if (typeof value !== "number") return false;
      if (selection.min !== undefined && value < selection.min) return false;
      if (selection.max !== undefined && value > selection.max) return false;
      return true;
  }
}

export function matchesFilters(
  facets: readonly FacetDefinition[],
  selection: FilterSelection,
  specs: SpecSheet,
  exceptFacetId?: string,
): boolean {
  for (const facet of facets) {
    if (facet.id === exceptFacetId) continue;
    const entry = selection[facet.id];
    if (entry && !matchesFacet(facet, entry, specs)) return false;
  }
  return true;
}

export interface FacetOption {
  readonly value: string;
  readonly label: string;
  readonly count: number;
  readonly selected: boolean;
}

export interface FacetResult {
  readonly id: string;
  readonly label: string;
  readonly unit: Unit | null;
  readonly kind: FacetKind;
  readonly description: string | null;
  /** enum, multi and boolean facets ("true" / "false" values for boolean). */
  readonly options: readonly FacetOption[];
  /** Range facets: the span of known values among products matching the other filters. */
  readonly range: { readonly min: number; readonly max: number } | null;
  readonly selectedRange: { readonly min?: number; readonly max?: number } | null;
  /** Products matching the other filters whose value for this facet is known / unknown. */
  readonly knownCount: number;
  readonly unknownCount: number;
  readonly active: boolean;
}

export function optionLabel(facet: Pick<FacetDefinition, "kind" | "unit">, value: string): string {
  if (facet.kind === "boolean") return value === "true" ? "Yes" : "No";
  if (facet.unit && value !== "" && Number.isFinite(Number(value))) return `${value} ${facet.unit}`;
  return value;
}

function sortOptions(options: FacetOption[]): FacetOption[] {
  const numeric = options.every((option) => Number.isFinite(Number(option.value)));
  return options.sort((a, b) =>
    numeric
      ? Number(a.value) - Number(b.value)
      : a.value.localeCompare(b.value, "en", { numeric: true }),
  );
}

/** Raw aggregate for one facet, produced either in memory or by SQL. */
export interface FacetAggregate {
  readonly counts: ReadonlyMap<string, number>;
  readonly min: number | null;
  readonly max: number | null;
  readonly knownCount: number;
  readonly totalCount: number;
}

/** Builds the presentation result of a facet from its aggregate (shared by SQL and in-memory paths). */
export function facetResult(
  facet: FacetDefinition,
  aggregate: FacetAggregate,
  selection?: FacetSelection,
): FacetResult {
  const selectedValues =
    selection?.kind === "values"
      ? new Set(selection.values)
      : selection?.kind === "boolean"
        ? new Set([String(selection.value)])
        : new Set<string>();
  const options: FacetOption[] = [];
  if (facet.kind !== "range") {
    const values = new Set([...aggregate.counts.keys(), ...selectedValues]);
    for (const value of values) {
      options.push({
        value,
        label: optionLabel(facet, value),
        count: aggregate.counts.get(value) ?? 0,
        selected: selectedValues.has(value),
      });
    }
  }
  return {
    id: facet.id,
    label: facet.label,
    unit: facet.unit ?? null,
    kind: facet.kind,
    description: facet.description ?? null,
    options: sortOptions(options),
    range:
      aggregate.min !== null && aggregate.max !== null
        ? { min: aggregate.min, max: aggregate.max }
        : null,
    selectedRange: selection?.kind === "range" ? { min: selection.min, max: selection.max } : null,
    knownCount: aggregate.knownCount,
    unknownCount: aggregate.totalCount - aggregate.knownCount,
    active: selection !== undefined,
  };
}

/**
 * In-memory facet computation. Each facet's counts apply every *other* active filter (standard
 * faceted-search behaviour), so users can see how many products each option would add.
 * The SQL implementation in the server layer must return identical results (parity-tested).
 */
export function computeFacets(
  facets: readonly FacetDefinition[],
  selection: FilterSelection,
  products: readonly SpecSheet[],
): FacetResult[] {
  return facets.map((facet) => {
    const pool = products.filter((specs) => matchesFilters(facets, selection, specs, facet.id));
    const counts = new Map<string, number>();
    let min: number | null = null;
    let max: number | null = null;
    let known = 0;
    for (const specs of pool) {
      const value = facetValue(facet, specs);
      if (value === undefined) continue;
      known += 1;
      if (typeof value === "number" && facet.kind === "range") {
        min = min === null ? value : Math.min(min, value);
        max = max === null ? value : Math.max(max, value);
      } else {
        const keys = Array.isArray(value) ? new Set(value) : [String(value)];
        for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return facetResult(
      facet,
      { counts, min, max, knownCount: known, totalCount: pool.length },
      selection[facet.id],
    );
  });
}

/** Sort keys for numeric facets: "<facetId>.asc" / "<facetId>.desc". Derived facets are excluded. */
export interface SpecSortOption {
  readonly value: string;
  readonly label: string;
  readonly facet: FacetDefinition;
  readonly direction: "asc" | "desc";
}

export function specSortOptions(category: CategoryCode): readonly SpecSortOption[] {
  return facetsForCategory(category)
    .filter((facet) => facet.kind === "range" && !facet.derive)
    .flatMap((facet) => [
      {
        value: `${facet.id}.desc`,
        label: `${facet.label}: high to low`,
        facet,
        direction: "desc" as const,
      },
      {
        value: `${facet.id}.asc`,
        label: `${facet.label}: low to high`,
        facet,
        direction: "asc" as const,
      },
    ]);
}

export function parseSpecSort(
  category: CategoryCode,
  value: string | undefined,
): SpecSortOption | undefined {
  if (!value) return undefined;
  return specSortOptions(category).find((option) => option.value === value);
}

/** Label for a facet's attribute (re-exported for UIs that only know the id). */
export function facetSourceLabel(facet: FacetDefinition): string {
  return getAttribute(facet.source).label;
}
