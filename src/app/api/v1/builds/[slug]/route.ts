import { z } from "zod";
import { getSavedBuild, updateSavedBuild } from "@/server/builds/saved-builds-service";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { apiHandler, json, parseQuery, readJson } from "@/server/http/api";

type Context = { params: Promise<{ slug: string }> };

const Query = z.object({ rev: z.coerce.number().int().min(1).max(10_000).optional() });

/** A saved build (latest revision, or `?rev=n`) with its revision history. Public. */
export const GET = apiHandler("builds.get", async (request, _context, { params }: Context) => {
  const { slug } = await params;
  const { rev } = parseQuery(request, Query);
  return json(await getSavedBuild(await getDb(), slug, rev));
});

/** Saves a new revision. Requires the build's edit token in the `x-edit-token` header. */
export const PUT = apiHandler(
  "builds.update",
  async (request, _context, { params }: Context) => {
    const { slug } = await params;
    const token = request.headers.get("x-edit-token") ?? "";
    return json(await updateSavedBuild(await getDb(), slug, token, await readJson(request)));
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_SAVE_PER_MINUTE },
);
