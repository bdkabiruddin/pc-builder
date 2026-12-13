import { type DatabaseHandle, migrateDatabase, openDatabase } from "@/server/db/client";
import { syncRegistry } from "@/server/catalog/registry-sync";
import { seedReferenceData } from "@/server/catalog/seed-import";

/** A fresh in-memory PostgreSQL (PGlite) with all migrations, the registry and reference data. */
export async function createTestDatabase(): Promise<DatabaseHandle> {
  const handle = await openDatabase("pglite://memory");
  await migrateDatabase(handle);
  await syncRegistry(handle.db);
  await seedReferenceData(handle.db);
  return handle;
}
