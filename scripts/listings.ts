/**
 * Review shop page links found automatically (D-022):
 *   npm run listings -- list [--status=candidate|confirmed|broken|gone|rejected] [--shop=slug]
 *   npm run listings -- confirm <listing-id> [--by=name]
 *   npm run listings -- reject <listing-id> [--by=name]
 */
import { and, asc, eq } from "drizzle-orm";
import { setListingStatus } from "@/server/collector/listings";
import { env } from "@/server/config/env";
import { openDatabase } from "@/server/db/client";
import { manufacturers, products, retailerListings, retailers } from "@/server/db/schema";

const STATUSES = ["candidate", "confirmed", "rejected", "gone", "broken"] as const;

async function main(): Promise<void> {
  const [command = "list", id] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const flag = (name: string) =>
    process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const handle = await openDatabase(env().DATABASE_URL, { poolMax: 1 });
  try {
    if (command === "confirm" || command === "reject") {
      if (!id) throw new Error(`Usage: listings ${command} <listing-id>`);
      const updated = await setListingStatus(
        handle.db,
        id,
        command === "confirm" ? "confirmed" : "rejected",
        `cli:${flag("by") ?? "reviewer"}`,
      );
      console.log(updated ? `${updated.id} → ${updated.status}` : "No such listing");
      return;
    }
    const status = (flag("status") ?? "candidate") as (typeof STATUSES)[number];
    if (!STATUSES.includes(status))
      throw new Error(`--status must be one of ${STATUSES.join(", ")}`);
    const shop = flag("shop");
    const rows = await handle.db
      .select({
        id: retailerListings.id,
        shop: retailers.slug,
        manufacturer: manufacturers.name,
        product: products.name,
        url: retailerListings.url,
        title: retailerListings.externalTitle,
        score: retailerListings.matchScore,
        reasons: retailerListings.matchReasons,
        error: retailerListings.lastError,
      })
      .from(retailerListings)
      .innerJoin(retailers, eq(retailers.id, retailerListings.retailerId))
      .innerJoin(products, eq(products.id, retailerListings.productId))
      .innerJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
      .where(and(eq(retailerListings.status, status), shop ? eq(retailers.slug, shop) : undefined))
      .orderBy(asc(retailers.slug), asc(products.name));
    for (const row of rows) {
      console.log(
        `${row.id}  [${row.shop}] ${row.manufacturer} ${row.product}\n    page: ${row.title ?? "?"} (score ${row.score ?? "?"}${row.reasons?.length ? `; ${row.reasons.join("; ")}` : ""})\n    ${row.url}${row.error ? `\n    last error: ${row.error}` : ""}`,
      );
    }
    console.log(`${rows.length} ${status} listing(s)`);
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
