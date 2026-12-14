/**
 * Catalog sync from official manufacturer pages (D-023), for cron:
 *   npm run catalog:sync                          # every enabled manufacturer
 *   npm run catalog:sync -- --maker=asus          # one manufacturer (repeatable)
 *   npm run catalog:sync -- --no-discover         # official links and images only
 */
import { runCatalogSync } from "@/server/collector/official-sync";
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
    const makers = option("maker");
    const linkPages = option("link-pages")[0];
    const maxMinutes = option("max-minutes")[0];
    const summary = await runCatalogSync(handle.db, {
      trigger: "cli",
      manufacturers: makers.length > 0 ? makers : undefined,
      discover: !process.argv.includes("--no-discover"),
      linkPagesPerManufacturer: linkPages ? Number(linkPages) : undefined,
      maxMinutes: maxMinutes ? Number(maxMinutes) : undefined,
    });
    console.log(
      `Run ${summary.runId ?? "-"}: ${summary.status}${summary.reason ? ` (${summary.reason})` : ""}, ${summary.requests} requests`,
    );
    for (const maker of summary.manufacturers) {
      console.log(
        `  ${maker.slug.padEnd(18)} ${maker.status.padEnd(8)} pages ${maker.pagesRead} · refreshed ${maker.refreshed} · linked ${maker.linked} (${maker.linkCandidates} to review) · new drafts ${maker.created} (${maker.createdCandidates} to review) · published ${maker.published}${maker.note ? ` · ${maker.note}` : ""}`,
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
