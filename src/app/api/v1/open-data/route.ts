import { openDataset } from "@/server/catalog/open-data";
import { getDb } from "@/server/db";
import { apiHandler, json } from "@/server/http/api";

/** The open hardware dataset (D-024), CC BY-SA 4.0. Rebuilt at most every 10 minutes. */
export const GET = apiHandler(
  "open-data.get",
  async (request) => {
    const dataset = await openDataset(await getDb());
    const download = new URL(request.url).searchParams.has("download");
    return json(dataset, {
      cacheSeconds: 600,
      headers: download
        ? { "content-disposition": 'attachment; filename="pc-builder-open-data.json"' }
        : {},
    });
  },
  { rateLimitPerMinute: () => 30 },
);
