/**
 * Runs the integration suite and a migrate + double-seed idempotency check against a real,
 * throwaway PostgreSQL 17 server (embedded-postgres: no Docker, no system install, no root).
 * Usage: npm run test:postgres
 */
import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { syncRegistry } from "@/server/catalog/registry-sync";
import { importCatalog, type ImportReport, seedReferenceData } from "@/server/catalog/seed-import";
import { migrateDatabase, openDatabase } from "@/server/db/client";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address
          ? resolve(address.port)
          : reject(new Error("no port")),
      );
    });
  });
}

async function seedTwice(url: string): Promise<void> {
  const dir = path.join(process.cwd(), "data", "seed");
  const source = JSON.parse(await readFile(path.join(dir, "_source.json"), "utf8")) as unknown;
  const files = (await readdir(dir))
    .filter((file) => file.endsWith(".json") && !file.startsWith("_"))
    .sort();
  const handle = await openDatabase(url, { poolMax: 2 });
  try {
    await migrateDatabase(handle);
    await syncRegistry(handle.db);
    await seedReferenceData(handle.db);
    const runs: ImportReport[][] = [];
    for (let run = 0; run < 2; run += 1) {
      const reports: ImportReport[] = [];
      for (const file of files) {
        const content = JSON.parse(await readFile(path.join(dir, file), "utf8")) as Record<
          string,
          unknown
        >;
        reports.push(
          await importCatalog(
            handle.db,
            { ...content, source: content.source ?? source },
            "ci:postgres",
          ),
        );
      }
      runs.push(reports);
    }
    const total = (reports: ImportReport[], key: keyof ImportReport) =>
      reports.reduce((sum, report) => sum + report[key], 0);
    const [first, second] = runs as [ImportReport[], ImportReport[]];
    console.log(
      `First seed: ${total(first, "productsCreated")} products, ${total(first, "specsInserted")} specs, ${total(first, "pricesInserted")} prices.`,
    );
    const changes = (
      [
        "productsCreated",
        "productsUpdated",
        "specsInserted",
        "specsSuperseded",
        "pricesInserted",
        "offersInserted",
      ] as const
    ).map((key) => [key, total(second, key)] as const);
    const changed = changes.filter(([, value]) => value > 0);
    if (changed.length > 0)
      throw new Error(
        `Second seed run changed data: ${JSON.stringify(Object.fromEntries(changed))}`,
      );
    console.log("Second seed run changed nothing (idempotent).");
  } finally {
    await handle.close();
  }
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "inherit", env });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

async function main(): Promise<void> {
  const dataDir = await mkdtemp(path.join(tmpdir(), "pcb-pg-"));
  const port = await freePort();
  const password = `ci_${Math.random().toString(36).slice(2)}`;
  const postgres = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password,
    port,
    persistent: false,
    onLog: () => undefined,
  });
  let exitCode = 1;
  try {
    await postgres.initialise();
    await postgres.start();
    const serverUrl = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
    const client = new pg.Client({ connectionString: serverUrl });
    await client.connect();
    const version = await client.query<{ version: string }>("select version()");
    console.log(`PostgreSQL: ${version.rows[0]?.version.split(" on ")[0]}`);
    await client.query("create database pcbuilder_seed");
    await client.end();

    await seedTwice(`postgres://postgres:${password}@127.0.0.1:${port}/pcbuilder_seed`);
    exitCode = await run("npx", ["vitest", "run", "tests/integration"], {
      ...process.env,
      TEST_DATABASE_URL: serverUrl,
    });
  } finally {
    await postgres.stop().catch(() => undefined);
    await rm(dataDir, { recursive: true, force: true });
  }
  process.exitCode = exitCode;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
