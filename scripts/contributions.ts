/**
 * Review suggestions sent from product pages (D-024). Open the source link, compare it with the
 * suggested value, then accept or reject. Nothing changes on the site until a suggestion is accepted.
 *
 *   npm run contributions -- list [--status=pending|accepted|rejected]
 *   npm run contributions -- show <number>
 *   npm run contributions -- accept <number> [--value=<json>] [--verification=verified|unverified]
 *                                            [--confidence=low|medium|high] [--note="…"] [--by=<name>]
 *   npm run contributions -- reject <number> --reason="…" [--by=<name>]
 *
 * <number> is the suggestion's number, with or without "C-" (C-12 or 12). --value overrides the
 * suggested value and is required for values sent as text (slot and port lists): write it in the
 * catalog format as JSON, e.g. --value='[{"count":2,"gen":4}]'.
 */
import {
  acceptContribution,
  getContribution,
  listContributions,
  rejectContribution,
  type ContributionView,
} from "@/server/catalog/contribution-service";
import { env } from "@/server/config/env";
import { openDatabase } from "@/server/db/client";
import { AppError } from "@/server/errors/app-error";
import { CONTRIBUTION_STATUSES, type ContributionStatus } from "@/domain/catalog/contributions";

function flag(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function parseNumber(raw: string | undefined): number {
  const number = Number((raw ?? "").replace(/^c-/i, ""));
  if (!Number.isInteger(number) || number < 1)
    throw new Error("Give the suggestion number, e.g. C-12");
  return number;
}

function show(value: unknown): string {
  return value === null || value === undefined ? "(unknown)" : JSON.stringify(value);
}

function print(item: ContributionView, detailed: boolean): void {
  const proposed =
    item.proposedValue !== null
      ? show(item.proposedValue)
      : `"${item.proposedText ?? ""}" (as text)`;
  console.log(
    `${item.reference}  ${item.status.toUpperCase()}  ${item.product.manufacturer} ${item.product.name} (${item.product.slug})`,
  );
  console.log(`  ${item.kind} · ${item.fieldLabel} [${item.field}]`);
  if (item.kind === "report") console.log(`  report: ${item.proposedText ?? ""}`);
  else console.log(`  now: ${show(item.currentValue)}  →  suggested: ${proposed}`);
  if (item.sourceUrl)
    console.log(
      `  source: ${item.sourceUrl}${item.sourceIsOfficial ? "  (manufacturer's site)" : ""}`,
    );
  if (detailed) {
    if (item.note) console.log(`  note: ${item.note}`);
    if (item.product.officialUrl) console.log(`  official page: ${item.product.officialUrl}`);
    console.log(`  sent: ${item.createdAt.toISOString()}`);
    if (item.reviewedAt)
      console.log(
        `  reviewed: ${item.reviewedAt.toISOString()} by ${item.reviewedBy ?? "?"}${item.appliedValue !== null ? ` · applied ${show(item.appliedValue)}` : ""}${item.reviewNote ? ` · ${item.reviewNote}` : ""}`,
      );
  }
}

async function main(): Promise<void> {
  const [command = "list", first] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const actor = `reviewer:${flag("by") ?? process.env.USER ?? "cli"}`;
  const handle = await openDatabase(env().DATABASE_URL, { poolMax: 1 });
  try {
    if (command === "list") {
      const status = (flag("status") ?? "pending") as ContributionStatus;
      if (!CONTRIBUTION_STATUSES.includes(status)) throw new Error(`Unknown status "${status}"`);
      const items = await listContributions(handle.db, { status, limit: 200 });
      console.log(`${items.length} ${status} suggestion${items.length === 1 ? "" : "s"}\n`);
      for (const item of items) {
        print(item, false);
        console.log("");
      }
      return;
    }
    if (command === "show") {
      print(await getContribution(handle.db, parseNumber(first)), true);
      return;
    }
    if (command === "accept") {
      const rawValue = flag("value");
      const verification = flag("verification");
      const confidence = flag("confidence");
      if (verification && verification !== "verified" && verification !== "unverified")
        throw new Error("--verification must be verified or unverified");
      if (confidence && !["low", "medium", "high"].includes(confidence))
        throw new Error("--confidence must be low, medium or high");
      const item = await acceptContribution(handle.db, parseNumber(first), {
        actor,
        ...(rawValue !== undefined ? { value: JSON.parse(rawValue) as unknown } : {}),
        ...(verification ? { verification: verification as "verified" | "unverified" } : {}),
        ...(confidence ? { confidence: confidence as "low" | "medium" | "high" } : {}),
        ...(flag("note") ? { note: flag("note") } : {}),
      });
      print(item, true);
      return;
    }
    if (command === "reject") {
      const item = await rejectContribution(handle.db, parseNumber(first), {
        actor,
        reason: flag("reason") ?? "",
      });
      print(item, true);
      return;
    }
    throw new Error(`Unknown command "${command}". Use list, show, accept or reject.`);
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof AppError) {
    console.error(error.message);
    for (const issue of error.issues) console.error(`  - ${issue.path}: ${issue.message}`);
  } else {
    console.error(error instanceof Error ? error.message : error);
  }
  process.exitCode = 1;
});
