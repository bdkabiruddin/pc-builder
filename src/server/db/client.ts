import "server-only";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { logger } from "../logging/logger";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Database = PgDatabase<PgQueryResultHKT, Schema>;
/** A database or an open transaction: repositories accept either. */
export type Executor = Database;

export interface DatabaseHandle {
  readonly db: Database;
  readonly driver: "pglite" | "postgres";
  close(): Promise<void>;
}

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

/**
 * Opens a database from a URL:
 *   postgres://… / postgresql://…  → node-postgres pool
 *   pglite://memory                → in-memory embedded PostgreSQL (tests)
 *   pglite://<path>                → embedded PostgreSQL persisted at <path> (local development)
 */
export async function openDatabase(
  url: string,
  options: { poolMax?: number } = {},
): Promise<DatabaseHandle> {
  if (url.startsWith("pglite://")) {
    const target = url.slice("pglite://".length);
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    let client: InstanceType<typeof PGlite>;
    if (target === "memory") {
      client = new PGlite();
    } else {
      const directory = path.resolve(target);
      await mkdir(path.dirname(directory), { recursive: true });
      client = new PGlite(directory);
    }
    await client.waitReady;
    const db = drizzle({ client, schema }) as unknown as Database;
    return { db, driver: "pglite", close: () => client.close() };
  }
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const pool = new Pool({ connectionString: url, max: options.poolMax ?? 10 });
  pool.on("error", (error) => logger.error({ err: error }, "PostgreSQL pool error"));
  const db = drizzle({ client: pool, schema }) as unknown as Database;
  return { db, driver: "postgres", close: () => pool.end() };
}

export async function migrateDatabase(
  handle: DatabaseHandle,
  migrationsFolder = MIGRATIONS_FOLDER,
): Promise<void> {
  if (handle.driver === "pglite") {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(handle.db as never, { migrationsFolder });
  } else {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(handle.db as never, { migrationsFolder });
  }
}
