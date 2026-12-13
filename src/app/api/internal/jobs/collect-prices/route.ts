import { after } from "next/server";
import { z } from "zod";
import { recentRuns, runCollection } from "@/server/collector/job";
import { getDb } from "@/server/db";
import { ValidationError, issuesFromZod } from "@/server/errors/app-error";
import { apiHandler, json } from "@/server/http/api";
import { requireJobToken } from "@/server/http/job-auth";
import { logger } from "@/server/logging/logger";

const RunRequest = z
  .object({
    retailers: z
      .array(z.string().regex(/^[a-z0-9-]{1,64}$/))
      .max(50)
      .optional(),
    discover: z.boolean().optional(),
    maxMinutes: z.number().int().min(1).max(170).optional(),
  })
  .strict();

/**
 * Starts a price collection run (D-022) for a scheduler: `POST` with `Authorization: Bearer
 * <JOBS_TOKEN>`. Answers 202 at once; the run continues in the background. Overlapping runs are
 * skipped by the job's lease.
 */
export const POST = apiHandler("jobs.collect-prices", async (request) => {
  requireJobToken(request);
  const text = await request.text();
  const parsed = RunRequest.safeParse(text ? JSON.parse(text) : {});
  if (!parsed.success)
    throw new ValidationError("Invalid job options", issuesFromZod(parsed.error));
  const db = await getDb();
  after(async () => {
    try {
      await runCollection(db, { trigger: "api", ...parsed.data });
    } catch (error) {
      logger.error({ err: error }, "price collection run failed");
    }
  });
  return json({ accepted: true }, { status: 202 });
});

/** The latest runs with their counts, for monitoring. */
export const GET = apiHandler("jobs.collect-prices.status", async (request) => {
  requireJobToken(request);
  return json({ runs: await recentRuns(await getDb(), 10) });
});
