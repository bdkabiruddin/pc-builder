import "server-only";
import { and, eq, type SQL, sql } from "drizzle-orm";
import {
  type FacetAggregate,
  type FacetDefinition,
  type FacetResult,
  type FacetSelection,
  facetResult,
  type FilterSelection,
} from "@/domain/hardware/filters";
import type { Executor } from "../db/client";
import { manufacturers, products } from "../db/schema";

/**
 * SQL translation of the domain filter semantics (src/domain/hardware/filters.ts).
 * Parity with the in-memory implementation is enforced by tests/integration/filtering.test.ts.
 *
 * Every expression evaluates to NULL when the attribute is unknown, so an unknown value can never
 * satisfy a filter.
 */

function fact(facet: FacetDefinition): SQL {
  return sql`(${products.specs} -> ${facet.source}::text)`;
}

function jsonValue(facet: FacetDefinition): SQL {
  return sql`(${fact(facet)} -> 'value')`;
}

function textValue(facet: FacetDefinition): SQL {
  return sql`(${fact(facet)} ->> 'value')`;
}

/** Numeric value for range facets (attribute value, or a derived element count). */
export function numericValue(facet: FacetDefinition): SQL {
  if (facet.derive) {
    const where = facet.derive.where;
    const filter = where ? sql`where e.elem ->> ${where.field}::text = ${where.equals}` : sql``;
    return sql`(case when jsonb_typeof(${jsonValue(facet)}) = 'array' then (select count(*) from jsonb_array_elements(${jsonValue(facet)}) as e(elem) ${filter}) end)::float8`;
  }
  return sql`(${textValue(facet)})::float8`;
}

export function facetCondition(facet: FacetDefinition, selection: FacetSelection): SQL {
  switch (selection.kind) {
    case "boolean":
      return sql`${textValue(facet)} = ${String(selection.value)}`;
    case "range": {
      const parts: SQL[] = [sql`${numericValue(facet)} is not null`];
      if (selection.min !== undefined) parts.push(sql`${numericValue(facet)} >= ${selection.min}`);
      if (selection.max !== undefined) parts.push(sql`${numericValue(facet)} <= ${selection.max}`);
      return and(...parts) ?? sql`true`;
    }
    case "values": {
      if (selection.values.length === 0) return sql`true`;
      if (facet.kind === "multi") {
        const anyOf = selection.values.map(
          (value) => sql`${jsonValue(facet)} @> ${JSON.stringify([value])}::jsonb`,
        );
        return sql`(jsonb_typeof(${jsonValue(facet)}) = 'array' and (${sql.join(anyOf, sql` or `)}))`;
      }
      return sql`${textValue(facet)} in (${sql.join(
        selection.values.map((value) => sql`${value}`),
        sql`, `,
      )})`;
    }
  }
}

export function filterConditions(
  facets: readonly FacetDefinition[],
  selection: FilterSelection,
  exceptFacetId?: string,
): SQL[] {
  const conditions: SQL[] = [];
  for (const facet of facets) {
    if (facet.id === exceptFacetId) continue;
    const entry = selection[facet.id];
    if (entry) conditions.push(facetCondition(facet, entry));
  }
  return conditions;
}

type Row = Record<string, unknown>;

async function run(db: Executor, query: SQL): Promise<Row[]> {
  const result = (await db.execute(query)) as unknown as { rows: Row[] };
  return result.rows;
}

const FROM = sql`${products} inner join ${manufacturers} on ${eq(manufacturers.id, products.manufacturerId)}`;

async function aggregateFacet(
  db: Executor,
  facet: FacetDefinition,
  where: SQL,
): Promise<FacetAggregate> {
  if (facet.kind === "range") {
    const [row] = await run(
      db,
      sql`select min(v) as min, max(v) as max, count(v)::int as known, count(*)::int as total
          from (select ${numericValue(facet)} as v from ${FROM} where ${where}) as facet`,
    );
    return {
      counts: new Map(),
      min: row?.min === null || row?.min === undefined ? null : Number(row.min),
      max: row?.max === null || row?.max === undefined ? null : Number(row.max),
      knownCount: Number(row?.known ?? 0),
      totalCount: Number(row?.total ?? 0),
    };
  }

  const valueQuery =
    facet.kind === "multi"
      ? sql`select e.v as value, count(*)::int as count
            from ${FROM}
            cross join lateral jsonb_array_elements_text(
              case when jsonb_typeof(${jsonValue(facet)}) = 'array' then ${jsonValue(facet)} else '[]'::jsonb end
            ) as e(v)
            where ${where}
            group by e.v`
      : sql`select ${textValue(facet)} as value, count(*)::int as count
            from ${FROM}
            where ${where} and ${textValue(facet)} is not null
            group by 1`;
  const knownCondition =
    facet.kind === "multi"
      ? sql`jsonb_typeof(${jsonValue(facet)}) = 'array'`
      : sql`${textValue(facet)} is not null`;

  const [values, totals] = await Promise.all([
    run(db, valueQuery),
    run(
      db,
      sql`select count(*) filter (where ${knownCondition})::int as known, count(*)::int as total from ${FROM} where ${where}`,
    ),
  ]);
  return {
    counts: new Map(values.map((row) => [String(row.value), Number(row.count)])),
    min: null,
    max: null,
    knownCount: Number(totals[0]?.known ?? 0),
    totalCount: Number(totals[0]?.total ?? 0),
  };
}

/**
 * Facet results for a listing. `base` holds the non-facet conditions (category, text search,
 * manufacturer, data quality). Each facet applies every other active filter.
 */
export async function computeFacetsSql(
  db: Executor,
  base: readonly SQL[],
  facets: readonly FacetDefinition[],
  selection: FilterSelection,
): Promise<FacetResult[]> {
  return Promise.all(
    facets.map(async (facet) => {
      const where = and(...base, ...filterConditions(facets, selection, facet.id)) ?? sql`true`;
      const aggregate = await aggregateFacet(db, facet, where);
      return facetResult(facet, aggregate, selection[facet.id]);
    }),
  );
}
