import { z } from "zod";
import { REGION_CODES } from "@/domain/pricing/regions";
import { getDb } from "@/server/db";
import { apiHandler, json, parseQuery } from "@/server/http/api";
import { listRetailers } from "@/server/pricing/retailers";
import { defaultRegion } from "@/server/pricing/user-region";

const Query = z.object({ region: z.enum(REGION_CODES).optional() });

/** Shops, distributors and marketplaces in one country (default: the configured country). */
export const GET = apiHandler("retailers.list", async (request) => {
  const { region } = parseQuery(request, Query);
  const code = region ?? defaultRegion().code;
  return json({ region: code, items: await listRetailers(await getDb(), code) });
});
