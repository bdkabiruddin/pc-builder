/**
 * Imports the curated seed dataset (data/seed/*.json). Idempotent: re-running only records changes.
 * Every value is imported as UNVERIFIED (see docs/DECISION_LOG.md D-010).
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { importCatalog } from "@/server/catalog/seed-import";
import { openDatabase } from "@/server/db/client";
import { env } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";

const SEED_DIR = path.join(process.cwd(), "data", "seed");

async function main(): Promise<void> {
  const source = JSON.parse(await readFile(path.join(SEED_DIR, "_source.json"), "utf8")) as unknown;
  const files = (await readdir(SEED_DIR))
    .filter((file) => file.endsWith(".json") && !file.startsWith("_"))
    .sort();
  const handle = await openDatabase(env().DATABASE_URL, { poolMax: 1 });
  try {
    for (const file of files) {
      const content = JSON.parse(await readFile(path.join(SEED_DIR, file), "utf8")) as Record<
        string,
        unknown
      >;
      // A file may declare its own source (e.g. official pages); otherwise the shared one applies.
      const report = await importCatalog(
        handle.db,
        { ...content, source: (content as { source?: unknown }).source ?? source },
        "system:seed",
      );
      console.log(
        `${file}: ${report.retailersUpserted ? `${report.retailersUpserted} shops, ` : ""}${report.offersInserted ? `${report.offersInserted} shop prices, ` : ""}` +
          `${report.productsCreated} created, ${report.productsUpdated} updated, ` +
          `${report.specsInserted} specs recorded (${report.specsUnchanged} unchanged, ${report.specsSuperseded} superseded), ` +
          `${report.pricesInserted} reference prices`,
      );
    }
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof AppError) {
    console.error(`${error.message}`);
    for (const issue of error.issues) console.error(`  - ${issue.path}: ${issue.message}`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
