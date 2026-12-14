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

/** Extends a lease the holder still owns; false when it was lost (expired and taken over). */
export async function renewLease(
  db: Executor,
  name: string,
  holder: string,
  ttlMs: number,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(jobLeases)
    .set({ expiresAt: new Date(now.getTime() + ttlMs) })
    .where(and(eq(jobLeases.name, name), eq(jobLeases.holder, holder)))
    .returning({ holder: jobLeases.holder });
  return rows.length > 0;
}

/**
 * Keeps a lease alive while a job runs: short TTL, renewed regularly, so a process that dies frees
 * the job within one TTL instead of blocking it for hours. Returns a stop function.
 */
export function keepLeaseAlive(
  db: Executor,
  name: string,
  holder: string,
  ttlMs: number,
  intervalMs = Math.floor(ttlMs / 4),
): () => void {
  const timer = setInterval(() => {
    void renewLease(db, name, holder, ttlMs, new Date()).catch(() => undefined);
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
