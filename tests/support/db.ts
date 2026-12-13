import { randomUUID } from "node:crypto";
import pg from "pg";
import { type DatabaseHandle, migrateDatabase, openDatabase } from "@/server/db/client";
import { syncRegistry } from "@/server/catalog/registry-sync";
import { seedReferenceData } from "@/server/catalog/seed-import";

/**
 * A fresh, fully migrated database with the registry and reference data.
 *
 * Default: in-memory PGlite. When TEST_DATABASE_URL points at a PostgreSQL server (see
 * `npm run test:postgres`), each call creates its own throwaway database on that server and
 * drops it on close, so the same suite runs against real PostgreSQL.
 */
export async function createTestDatabase(): Promise<DatabaseHandle> {
  const server = process.env.TEST_DATABASE_URL;
  const handle = server ? await openServerDatabase(server) : await openDatabase("pglite://memory");
  await migrateDatabase(handle);
  await syncRegistry(handle.db);
  await seedReferenceData(handle.db);
  return handle;
}

async function openServerDatabase(serverUrl: string): Promise<DatabaseHandle> {
  const name = `pcb_test_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const handle = await openDatabase(url.toString(), { poolMax: 4 });
  return {
    ...handle,
    async close() {
      await handle.close();
      const cleanup = new pg.Client({ connectionString: serverUrl });
      await cleanup.connect();
      await cleanup.query(`drop database if exists ${name} with (force)`);
      await cleanup.end();
    },
  };
}
