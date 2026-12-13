/**
 * Applies SQL migrations (drizzle/) and syncs the code-defined registries and reference data.
 * Usage: npm run db:migrate   (uses DATABASE_URL; defaults to the local PGlite directory)
 */
import { syncRegistry } from "@/server/catalog/registry-sync";
import { seedReferenceData } from "@/server/catalog/seed-import";
import { migrateDatabase, openDatabase } from "@/server/db/client";
import { env } from "@/server/config/env";

async function main(): Promise<void> {
  const config = env();
  const handle = await openDatabase(config.DATABASE_URL, { poolMax: 1 });
  try {
    await migrateDatabase(handle);
    const registry = await syncRegistry(handle.db);
    await seedReferenceData(handle.db);
    console.log(
      `Migrations applied (${handle.driver}). Registry synced: ${registry.categories} categories, ${registry.attributes} attributes.`,
    );
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
