import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Database } from "@/server/db/client";
import { importCatalog } from "@/server/catalog/seed-import";

/** Imports the curated seed dataset (data/seed) into a test database. */
export async function importSeed(db: Database): Promise<void> {
  const dir = path.join(process.cwd(), "data", "seed");
  const source = JSON.parse(await readFile(path.join(dir, "_source.json"), "utf8")) as unknown;
  const files = (await readdir(dir))
    .filter((name) => name.endsWith(".json") && !name.startsWith("_"))
    .sort();
  for (const file of files) {
    const content = JSON.parse(await readFile(path.join(dir, file), "utf8")) as Record<
      string,
      unknown
    >;
    await importCatalog(db, { ...content, source: content.source ?? source }, "test:seed");
  }
}
