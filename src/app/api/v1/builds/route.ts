import { createSavedBuild } from "@/server/builds/saved-builds-service";
import { env } from "@/server/config/env";
import { getDb } from "@/server/db";
import { apiHandler, json, readJson } from "@/server/http/api";

/**
 * Saves a build (no account needed). Returns the public slug and a secret edit token: the token is
 * shown once and is the only way to save new revisions of this build.
 */
export const POST = apiHandler(
  "builds.create",
  async (request) => {
    const created = await createSavedBuild(await getDb(), await readJson(request));
    return json({ ...created, path: `/b/${created.slug}` }, { status: 201 });
  },
  { rateLimitPerMinute: () => env().RATE_LIMIT_SAVE_PER_MINUTE },
);
