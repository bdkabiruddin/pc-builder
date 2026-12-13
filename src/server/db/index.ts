import "server-only";
import { env } from "../config/env";
import { logger } from "../logging/logger";
import { type Database, type DatabaseHandle, migrateDatabase, openDatabase } from "./client";

/**
 * Process-wide database handle. Stored on globalThis so that Next.js dev-server module reloads do
 * not open a second PGlite instance on the same data directory (PGlite is single-connection).
 */
const globalForDb = globalThis as typeof globalThis & { __pcBuilderDb?: Promise<DatabaseHandle> };

export function getDatabaseHandle(): Promise<DatabaseHandle> {
  if (!globalForDb.__pcBuilderDb) {
    const config = env();
    globalForDb.__pcBuilderDb = openDatabase(config.DATABASE_URL, {
      poolMax: config.DATABASE_POOL_MAX,
    }).then(async (handle) => {
      // The embedded development database migrates itself, so a running app never sees an
      // outdated schema. PostgreSQL deployments migrate explicitly (npm run db:migrate).
      if (handle.driver === "pglite") await migrateDatabase(handle);
      logger.info({ driver: handle.driver }, "database connected");
      return handle;
    });
    globalForDb.__pcBuilderDb.catch((error: unknown) => {
      logger.error({ err: error }, "database connection failed");
      globalForDb.__pcBuilderDb = undefined;
    });
  }
  return globalForDb.__pcBuilderDb;
}

export async function getDb(): Promise<Database> {
  return (await getDatabaseHandle()).db;
}

export type { Database, Executor } from "./client";
