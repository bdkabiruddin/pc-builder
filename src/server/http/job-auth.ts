import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import { AppError, NotFoundError } from "../errors/app-error";

/**
 * Scheduled-job endpoints accept only `Authorization: Bearer <JOBS_TOKEN>`. Without a configured
 * token they do not exist (404).
 */
export function requireJobToken(request: Request): void {
  const token = env().JOBS_TOKEN;
  if (!token) throw new NotFoundError("Not found");
  const header = request.headers.get("authorization") ?? "";
  const presented = header.startsWith("Bearer ") ? header.slice(7) : "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!presented || !timingSafeEqual(digest(presented), digest(token))) {
    throw new AppError("UNAUTHORIZED", "A valid job token is required.", 401);
  }
}
