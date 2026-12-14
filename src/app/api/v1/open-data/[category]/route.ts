import { categoryCsv } from "@/domain/catalog/open-data";
import { CATEGORY_CODES } from "@/domain/hardware/categories";
import { openDataset } from "@/server/catalog/open-data";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors/app-error";
import { apiHandler } from "@/server/http/api";

/** One category of the open dataset as CSV, e.g. /api/v1/open-data/cpu.csv. */
export const GET = apiHandler(
  "open-data.csv",
  async (_request, _context, { params }: { params: Promise<{ category: string }> }) => {
    const { category: file } = await params;
    const category = file.replace(/\.csv$/, "");
    if (!(CATEGORY_CODES as readonly string[]).includes(category) || !file.endsWith(".csv"))
      throw new NotFoundError(`No open data file "${file}"`);
    const csv = categoryCsv(await openDataset(await getDb()), category);
    return new Response(`﻿${csv}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="pc-builder-${category}.csv"`,
        "cache-control": "public, max-age=600",
      },
    });
  },
  { rateLimitPerMinute: () => 30 },
);
