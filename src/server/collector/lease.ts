import "server-only";
import { and, eq, lt, sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { jobLeases } from "../db/schema";

/** A time-limited lease: at most one holder per job name, across processes and machines. */
export async function acquireLease(
  db: Executor,
  name: string,
  holder: string,
  ttlMs: number,
  now: Date,
): Promise<boolean> {
  const expiresAt = new Date(now.getTime() + ttlMs);
  const rows = await db
    .insert(jobLeases)
    .values({ name, holder, expiresAt })
    .onConflictDoUpdate({
      target: jobLeases.name,
      set: { holder, expiresAt },
      setWhere: lt(jobLeases.expiresAt, sql`${now.toISOString()}::timestamptz`),
    })
    .returning({ holder: jobLeases.holder });
  return rows[0]?.holder === holder;
}

export async function releaseLease(db: Executor, name: string, holder: string): Promise<void> {
  await db.delete(jobLeases).where(and(eq(jobLeases.name, name), eq(jobLeases.holder, holder)));
}
