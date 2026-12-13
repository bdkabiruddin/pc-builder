import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { DatabaseHandle } from "@/server/db/client";
import { products, savedBuilds } from "@/server/db/schema";
import {
  createSavedBuild,
  DEFAULT_BUILD_TITLE,
  generateSlug,
  getSavedBuild,
  hashToken,
  updateSavedBuild,
} from "@/server/builds/saved-builds-service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors/app-error";
import { createTestDatabase } from "@tests/support/db";
import { importSeed } from "@tests/support/seed";

let handle: DatabaseHandle;
const ids = new Map<string, string>();

beforeAll(async () => {
  handle = await createTestDatabase();
  await importSeed(handle.db);
  for (const row of await handle.db.select({ id: products.id, name: products.name }).from(products))
    ids.set(row.name, row.id);
});

afterAll(async () => {
  await handle.close();
});

const id = (name: string) =>
  ids.get(name) ??
  (() => {
    throw new Error(name);
  })();

describe("saved builds", () => {
  it("creates a build with an unguessable slug and stores only a hash of the edit key", async () => {
    const created = await createSavedBuild(handle.db, {
      title: "  Gaming\n rig  ",
      items: [
        { category: "cpu", productId: id("Ryzen 7 9800X3D") },
        { category: "memory", productId: id("Flare X5 DDR5-6000 32GB (2x16GB) CL30"), quantity: 1 },
      ],
    });
    expect(created.slug).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(created.editToken.length).toBeGreaterThanOrEqual(40);
    expect(created.revision).toBe(1);
    const [row] = await handle.db
      .select()
      .from(savedBuilds)
      .where(eq(savedBuilds.slug, created.slug));
    expect(row?.editTokenHash).toBe(hashToken(created.editToken));
    expect(row?.editTokenHash).not.toContain(created.editToken);

    const view = await getSavedBuild(handle.db, created.slug);
    expect(view.title).toBe("Gaming rig");
    expect(view.items.map((item) => item.category)).toEqual(["cpu", "memory"]);
    expect(view.revisions).toHaveLength(1);
  });

  it("only lets the holder of the edit key save new revisions, keeping history", async () => {
    const created = await createSavedBuild(handle.db, {
      items: [{ category: "cpu", productId: id("Ryzen 5 9600X") }],
    });
    expect((await getSavedBuild(handle.db, created.slug)).title).toBe(DEFAULT_BUILD_TITLE);

    const update = {
      title: "Upgraded",
      items: [{ category: "cpu", productId: id("Ryzen 7 9700X") }],
    };
    await expect(
      updateSavedBuild(handle.db, created.slug, "wrong-key", update),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateSavedBuild(handle.db, created.slug, "", update)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    expect(await updateSavedBuild(handle.db, created.slug, created.editToken, update)).toEqual({
      slug: created.slug,
      revision: 2,
    });
    const latest = await getSavedBuild(handle.db, created.slug);
    expect(latest.revision).toBe(2);
    expect(latest.title).toBe("Upgraded");
    expect(latest.items[0]?.productId).toBe(id("Ryzen 7 9700X"));
    expect(latest.revisions.map((revision) => revision.number)).toEqual([2, 1]);

    const first = await getSavedBuild(handle.db, created.slug, 1);
    expect(first.items[0]?.productId).toBe(id("Ryzen 5 9600X"));
  });

  it("validates input and products like the evaluator", async () => {
    await expect(createSavedBuild(handle.db, { items: [] })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      createSavedBuild(handle.db, { items: [{ category: "gpu", productId: id("Ryzen 5 9600X") }] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createSavedBuild(handle.db, {
        items: [{ category: "cpu", productId: "00000000-0000-4000-8000-000000000000" }],
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createSavedBuild(handle.db, {
        title: "x".repeat(500),
        items: [{ category: "cpu", productId: id("Ryzen 5 9600X") }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("returns NotFound for unknown or malformed slugs and revisions", async () => {
    await expect(getSavedBuild(handle.db, generateSlug())).rejects.toBeInstanceOf(NotFoundError);
    await expect(getSavedBuild(handle.db, "../etc/passwd")).rejects.toBeInstanceOf(NotFoundError);
    const created = await createSavedBuild(handle.db, {
      items: [{ category: "cpu", productId: id("Ryzen 5 9600X") }],
    });
    await expect(getSavedBuild(handle.db, created.slug, 9)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("prevents deleting a product that a saved build references", async () => {
    await createSavedBuild(handle.db, {
      items: [{ category: "cpu", productId: id("Ryzen 9 9950X") }],
    });
    await expect(
      handle.db.delete(products).where(eq(products.id, id("Ryzen 9 9950X"))),
    ).rejects.toThrow();
  });
});
