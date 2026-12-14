/**
 * Review what the catalog sync found (D-023):
 *   npm run catalog:review -- list                     # drafts and pages waiting for review
 *   npm run catalog:review -- publish <product-slug>   # put a draft live
 *   npm run catalog:review -- archive <product-slug>   # drop a draft
 *   npm run catalog:review -- link <page-id> <product-slug>   # use a candidate page as the official page
 *   npm run catalog:review -- ignore <page-id>
 */
import { and, eq } from "drizzle-orm";
import { catalogReviewQueue } from "@/server/collector/official-sync";
import { env } from "@/server/config/env";
import { openDatabase } from "@/server/db/client";
import { manufacturerPages, products } from "@/server/db/schema";

async function main(): Promise<void> {
  const [command = "list", first, second] = process.argv
    .slice(2)
    .filter((arg) => !arg.startsWith("--"));
  const handle = await openDatabase(env().DATABASE_URL, { poolMax: 1 });
  const db = handle.db;
  try {
    const now = new Date();
    if (command === "publish" || command === "archive") {
      if (!first) throw new Error(`Usage: catalog:review ${command} <product-slug>`);
      const rows = await db
        .update(products)
        .set({ recordStatus: command === "publish" ? "published" : "archived", updatedAt: now })
        .where(and(eq(products.slug, first), eq(products.recordStatus, "draft")))
        .returning({ slug: products.slug });
      console.log(
        rows.length
          ? `${first} → ${command === "publish" ? "published" : "archived"}`
          : "No such draft",
      );
      return;
    }
    if (command === "link") {
      if (!first || !second) throw new Error("Usage: catalog:review link <page-id> <product-slug>");
      const [page] = await db
        .select()
        .from(manufacturerPages)
        .where(eq(manufacturerPages.id, first));
      const [product] = await db.select().from(products).where(eq(products.slug, second));
      if (!page || !product) throw new Error("No such page or product");
      await db
        .update(products)
        .set({
          manufacturerUrl: page.url,
          imageUrl: page.imageUrl,
          officialTitle: page.title,
          officialCheckedAt: now,
          updatedAt: now,
        })
        .where(eq(products.id, product.id));
      await db
        .update(manufacturerPages)
        .set({ status: "linked", productId: product.id, updatedAt: now })
        .where(eq(manufacturerPages.id, page.id));
      console.log(`${product.slug} → ${page.url}`);
      return;
    }
    if (command === "ignore") {
      if (!first) throw new Error("Usage: catalog:review ignore <page-id>");
      await db
        .update(manufacturerPages)
        .set({ status: "ignored", updatedAt: now })
        .where(eq(manufacturerPages.id, first));
      console.log(`${first} → ignored`);
      return;
    }
    const { drafts, pages } = await catalogReviewQueue(db);
    console.log(`Drafts added from official pages (${drafts.length}):`);
    for (const draft of drafts)
      console.log(`  ${draft.slug}  [${draft.category}] ${draft.name}\n    ${draft.url}`);
    console.log(`\nOfficial pages waiting for review (${pages.length}):`);
    for (const page of pages) {
      console.log(
        `  ${page.id}  [${page.categoryCode ?? "?"}] ${page.title ?? "?"} → "${page.name ?? "?"}"\n    ${page.url}\n    ${(page.reasons ?? []).join("; ")}`,
      );
    }
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
