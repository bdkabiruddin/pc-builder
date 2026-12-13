import "server-only";
import type { RuleSettings } from "@/domain/compatibility/types";
import type { Executor } from "../db/client";
import { compatibilityRuleSettings } from "../db/schema";

/** Loads administrator overrides for compatibility rules (empty table = engine defaults). */
export async function loadRuleSettings(db: Executor): Promise<RuleSettings> {
  const rows = await db.select().from(compatibilityRuleSettings);
  return Object.fromEntries(
    rows.map((row) => [
      row.ruleId,
      { enabled: row.enabled, severity: row.severity ?? undefined, params: row.params },
    ]),
  );
}
