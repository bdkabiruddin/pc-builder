import { z } from "zod";
import { CATEGORY_CODES } from "@/domain/hardware/categories";
import { listManufacturerFacets } from "@/server/catalog/queries";
import { getDb } from "@/server/db";
import { apiHandler, json, parseQuery } from "@/server/http/api";

const Query = z.object({ category: z.enum(CATEGORY_CODES).optional() });

export const GET = apiHandler("manufacturers.list", async (request) => {
  const { category } = parseQuery(request, Query);
  return json({ items: await listManufacturerFacets(await getDb(), category) });
});
