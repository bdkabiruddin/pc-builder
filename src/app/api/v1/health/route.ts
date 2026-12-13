import { sql } from "drizzle-orm";
import { getDatabaseHandle } from "@/server/db";
import { ENGINE_VERSION } from "@/domain/compatibility/engine";
import { apiHandler, json } from "@/server/http/api";

/** Liveness + database readiness. Returns 503 when the database is unreachable. */
export const GET = apiHandler("health", async () => {
  try {
    const handle = await getDatabaseHandle();
    await handle.db.execute(sql`select 1`);
    return json({ status: "ok", database: handle.driver, engineVersion: ENGINE_VERSION });
  } catch {
    return json(
      { status: "degraded", database: "unavailable", engineVersion: ENGINE_VERSION },
      { status: 503 },
    );
  }
});
