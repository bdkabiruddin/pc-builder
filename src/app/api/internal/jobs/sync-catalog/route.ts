import { after } from "next/server";
import { z } from "zod";
import { recentRuns } from "@/server/collector/job";
import { runCatalogSync } from "@/server/collector/official-sync";
import { getDb } from "@/server/db";
import { ValidationError, issuesFromZod } from "@/server/errors/app-error";
import { apiHandler, json } from "@/server/http/api";
import { requireJobToken } from "@/server/http/job-auth";
import { logger } from "@/server/logging/logger";

const RunRequest = z
  .object({
    manufacturers: z
      .array(z.string().regex(/^[a-z0-9-]{1,64}$/))
      .max(60)
      .optional(),
    discover: z.boolean().optional(),
    maxMinutes: z.number().int().min(1).max(170).optional(),
  })
  .strict();

/**
 * Starts a catalog sync from official manufacturer pages (D-023): `POST` with `Authorization:
 * Bearer <JOBS_TOKEN>`. Answers 202 at once; overlapping runs are skipped by the job's lease.
 */
export const POST = apiHandler("jobs.sync-catalog", async (request) => {
  requireJobToken(request);
  const text = await request.text();
  const parsed = RunRequest.safeParse(text ? JSON.parse(text) : {});
  if (!parsed.success)
    throw new ValidationError("Invalid job options", issuesFromZod(parsed.error));
  const db = await getDb();
  after(async () => {
    try {
      await runCatalogSync(db, { trigger: "api", ...parsed.data });
    } catch (error) {
      logger.error({ err: error }, "catalog sync run failed");
    }
  });
  return json({ accepted: true }, { status: 202 });
});

/** Latest runs of both scheduled jobs. */
export const GET = apiHandler("jobs.sync-catalog.status", async (request) => {
  requireJobToken(request);
  return json({ runs: await recentRuns(await getDb(), 10) });
});
