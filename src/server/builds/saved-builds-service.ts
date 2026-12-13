import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { BuildItemsInput } from "@/domain/build/build";
import type { CategoryCode } from "@/domain/hardware/categories";
import type { Executor } from "../db/client";
import { savedBuildItems, savedBuildRevisions, savedBuilds } from "../db/schema";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  issuesFromZod,
} from "../errors/app-error";
import { resolveBuildComponents } from "./evaluation-service";

/**
 * Account-free saved builds (D-018). A build is identified by a random public slug (the share
 * link) and protected by a random edit token that only its creator holds. Every save is an
 * immutable revision.
 */

export const MAX_REVISIONS_PER_BUILD = 200;
export const DEFAULT_BUILD_TITLE = "Untitled build";
const SLUG_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SLUG_LENGTH = 10;

export const SaveBuildInput = z.object({
  title: z
    .string()
    .max(200)
    .default("")
    .transform((value) =>
      value
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120),
    ),
  items: BuildItemsInput.min(1, { error: "A saved build needs at least one part." }),
});

export const SlugSchema = z.string().regex(/^[A-Za-z0-9]{10}$/);

export function generateSlug(): string {
  let slug = "";
  for (let index = 0; index < SLUG_LENGTH; index += 1)
    slug += SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)];
  return slug;
}

export function generateEditToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function tokenMatches(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function parseInput(raw: unknown) {
  const parsed = SaveBuildInput.safeParse(raw);
  if (!parsed.success) throw new ValidationError("Invalid build", issuesFromZod(parsed.error));
  return { ...parsed.data, title: parsed.data.title || DEFAULT_BUILD_TITLE };
}

async function insertRevision(
  db: Executor,
  buildId: string,
  number: number,
  input: ReturnType<typeof parseInput>,
): Promise<void> {
  const [revision] = await db
    .insert(savedBuildRevisions)
    .values({ buildId, number, title: input.title })
    .returning({ id: savedBuildRevisions.id });
  if (!revision) throw new Error("Revision insert returned no row");
  await db.insert(savedBuildItems).values(
    input.items.map((item, position) => ({
      revisionId: revision.id,
      position,
      categoryCode: item.category,
      productId: item.productId,
      quantity: item.quantity,
    })),
  );
}

export interface CreatedBuild {
  readonly slug: string;
  readonly editToken: string;
  readonly revision: number;
}

export async function createSavedBuild(db: Executor, raw: unknown): Promise<CreatedBuild> {
  const input = parseInput(raw);
  await resolveBuildComponents(db, input.items); // products exist, categories and slot rules hold
  const editToken = generateEditToken();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = generateSlug();
    const created = await db.transaction(async (tx) => {
      const [build] = await tx
        .insert(savedBuilds)
        .values({ slug, editTokenHash: hashToken(editToken), title: input.title })
        .onConflictDoNothing({ target: savedBuilds.slug })
        .returning({ id: savedBuilds.id });
      if (!build) return false;
      await insertRevision(tx, build.id, 1, input);
      return true;
    });
    if (created) return { slug, editToken, revision: 1 };
  }
  throw new ConflictError("Could not allocate a unique link. Please try again.");
}

export async function updateSavedBuild(
  db: Executor,
  slug: string,
  editToken: string,
  raw: unknown,
): Promise<{ slug: string; revision: number }> {
  if (!SlugSchema.safeParse(slug).success) throw new NotFoundError("Saved build not found");
  const input = parseInput(raw);
  await resolveBuildComponents(db, input.items);
  return db.transaction(async (tx) => {
    const [build] = await tx.select().from(savedBuilds).where(eq(savedBuilds.slug, slug)).limit(1);
    if (!build) throw new NotFoundError("Saved build not found");
    if (!editToken || !tokenMatches(editToken, build.editTokenHash)) {
      throw new ForbiddenError("This edit key does not match the build.");
    }
    if (build.latestRevision >= MAX_REVISIONS_PER_BUILD) {
      throw new ConflictError(
        `A build can have at most ${MAX_REVISIONS_PER_BUILD} revisions. Save it as a new build.`,
      );
    }
    // Atomic increment: concurrent saves get distinct revision numbers.
    const [updated] = await tx
      .update(savedBuilds)
      .set({
        latestRevision: sql`${savedBuilds.latestRevision} + 1`,
        title: input.title,
        updatedAt: new Date(),
      })
      .where(eq(savedBuilds.id, build.id))
      .returning({ revision: savedBuilds.latestRevision });
    if (!updated) throw new Error("Update returned no row");
    await insertRevision(tx, build.id, updated.revision, input);
    return { slug, revision: updated.revision };
  });
}

export interface SavedBuildItem {
  readonly category: CategoryCode;
  readonly productId: string;
  readonly quantity: number;
}

export interface SavedBuildView {
  readonly slug: string;
  readonly title: string;
  readonly revision: number;
  readonly latestRevision: number;
  readonly createdAt: string;
  readonly savedAt: string;
  readonly items: readonly SavedBuildItem[];
  readonly revisions: readonly {
    number: number;
    title: string;
    createdAt: string;
    itemCount: number;
  }[];
}

export async function getSavedBuild(
  db: Executor,
  slug: string,
  revision?: number,
): Promise<SavedBuildView> {
  if (!SlugSchema.safeParse(slug).success) throw new NotFoundError("Saved build not found");
  const [build] = await db.select().from(savedBuilds).where(eq(savedBuilds.slug, slug)).limit(1);
  if (!build) throw new NotFoundError("Saved build not found");
  const number = revision ?? build.latestRevision;
  const [selected] = await db
    .select()
    .from(savedBuildRevisions)
    .where(and(eq(savedBuildRevisions.buildId, build.id), eq(savedBuildRevisions.number, number)))
    .limit(1);
  if (!selected) throw new NotFoundError(`Revision ${number} not found`);

  const [items, revisions] = await Promise.all([
    db
      .select({
        category: savedBuildItems.categoryCode,
        productId: savedBuildItems.productId,
        quantity: savedBuildItems.quantity,
      })
      .from(savedBuildItems)
      .where(eq(savedBuildItems.revisionId, selected.id))
      .orderBy(asc(savedBuildItems.position)),
    db
      .select({
        number: savedBuildRevisions.number,
        title: savedBuildRevisions.title,
        createdAt: savedBuildRevisions.createdAt,
        itemCount: count(savedBuildItems.id),
      })
      .from(savedBuildRevisions)
      .leftJoin(savedBuildItems, eq(savedBuildItems.revisionId, savedBuildRevisions.id))
      .where(eq(savedBuildRevisions.buildId, build.id))
      .groupBy(
        savedBuildRevisions.id,
        savedBuildRevisions.number,
        savedBuildRevisions.title,
        savedBuildRevisions.createdAt,
      )
      .orderBy(desc(savedBuildRevisions.number)),
  ]);

  return {
    slug: build.slug,
    title: selected.title,
    revision: selected.number,
    latestRevision: build.latestRevision,
    createdAt: build.createdAt.toISOString(),
    savedAt: selected.createdAt.toISOString(),
    items: items.map((item) => ({ ...item, category: item.category as CategoryCode })),
    revisions: revisions.map((entry) => ({ ...entry, createdAt: entry.createdAt.toISOString() })),
  };
}
