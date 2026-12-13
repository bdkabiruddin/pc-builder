/**
 * Price collection from shop pages (D-022), for cron:
 *   npm run prices:collect                       # every enabled shop
 *   npm run prices:collect -- --shop=star-tech   # one shop (repeatable)
 *   npm run prices:collect -- --no-discover      # refresh linked pages only
 *   npm run prices:collect -- --discovery-pages=300 --max-minutes=120
 * Exit code 0 when the run succeeded or was skipped (another run in progress), 1 otherwise.
 */
import { runCollection } from "@/server/collector/job";
import { env } from "@/server/config/env";
import { openDatabase } from "@/server/db/client";

function option(name: string): string[] {
  return process.argv
    .slice(2)
    .filter((arg) => arg.startsWith(`--${name}=`))
    .map((arg) => arg.slice(name.length + 3));
}

async function main(): Promise<void> {
  const handle = await openDatabase(env().DATABASE_URL, { poolMax: 2 });
  try {
    const shops = option("shop");
    const discoveryPages = option("discovery-pages")[0];
    const maxMinutes = option("max-minutes")[0];
    const summary = await runCollection(handle.db, {
      trigger: "cli",
      retailers: shops.length > 0 ? shops : undefined,
      discover: !process.argv.includes("--no-discover"),
      discoveryPagesPerShop: discoveryPages ? Number(discoveryPages) : undefined,
      maxMinutes: maxMinutes ? Number(maxMinutes) : undefined,
    });
    console.log(
      `Run ${summary.runId ?? "-"}: ${summary.status}${summary.reason ? ` (${summary.reason})` : ""}, ${summary.requests} requests`,
    );
    for (const shop of summary.shops) {
      console.log(
        `  ${shop.slug.padEnd(24)} ${shop.status.padEnd(8)} refreshed ${shop.refreshed} (changed ${shop.changed}, same ${shop.unchanged}, no price ${shop.noPrice}, held ${shop.suspect}, failed ${shop.failed}, gone ${shop.gone}) · discovery ${shop.discoveryPages} pages → ${shop.confirmed} linked, ${shop.candidates} to review${shop.note ? ` · ${shop.note}` : ""}`,
      );
    }
    if (!["succeeded", "skipped", "disabled"].includes(summary.status)) process.exitCode = 1;
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
