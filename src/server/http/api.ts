import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { ProblemDetails } from "@/lib/contracts";
import { env } from "../config/env";
import { AppError, issuesFromZod, RateLimitError, ValidationError } from "../errors/app-error";
import { logger } from "../logging/logger";
import { FixedWindowRateLimiter, type RateLimiter } from "./rate-limit";

const PROBLEM_TYPE_BASE = "https://pc-builder.dev/problems/";
const MAX_JSON_BODY_BYTES = 64 * 1024;

export function problemResponse(error: AppError, requestId: string): Response {
  const body: ProblemDetails = {
    type: `${PROBLEM_TYPE_BASE}${error.code.toLowerCase().replace(/_/g, "-")}`,
    title: error.message,
    status: error.status,
    code: error.code,
    requestId,
    ...(error.issues.length > 0 ? { issues: error.issues } : {}),
  };
  const headers = new Headers({
    "content-type": "application/problem+json",
    "x-request-id": requestId,
  });
  if (error instanceof RateLimitError) headers.set("retry-after", String(error.retryAfterSeconds));
  return new Response(JSON.stringify(body), { status: error.status, headers });
}

export interface ApiContext {
  readonly requestId: string;
  readonly clientKey: string;
}

/** Identifies the client for rate limiting. Forwarded headers are only trusted behind a proxy. */
export function clientKey(request: Request): string {
  if (env().TRUST_PROXY) {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
    const real = request.headers.get("x-real-ip");
    if (real) return real;
  }
  return "local";
}

/**
 * Wraps a route handler with request ids, structured logging, optional rate limiting and uniform
 * error handling. Expected failures (AppError) become problem+json responses; anything else is
 * logged in full and returned as a generic 500 without internal detail.
 */
export function apiHandler<Args extends unknown[]>(
  name: string,
  handler: (request: Request, context: ApiContext, ...args: Args) => Promise<Response>,
  options: { rateLimitPerMinute?: () => number } = {},
) {
  return async (request: Request, ...args: Args): Promise<Response> => {
    const requestId = request.headers.get("x-request-id")?.slice(0, 64) || randomUUID();
    const started = performance.now();
    const log = logger.child({ requestId, route: name, method: request.method });
    const key = clientKey(request);
    try {
      if (options.rateLimitPerMinute) {
        // Created lazily so that configuration is read at request time, not at module load.
        const verdict = perMinuteLimiter(name, options.rateLimitPerMinute()).consume(key);
        if (!verdict.allowed) throw new RateLimitError(verdict.retryAfterSeconds);
      }
      const response = await handler(request, { requestId, clientKey: key }, ...args);
      response.headers.set("x-request-id", requestId);
      log.info(
        { status: response.status, durationMs: Math.round(performance.now() - started) },
        "request completed",
      );
      return response;
    } catch (error) {
      if (error instanceof AppError) {
        log.info(
          {
            status: error.status,
            code: error.code,
            durationMs: Math.round(performance.now() - started),
          },
          "request rejected",
        );
        return problemResponse(error, requestId);
      }
      log.error(
        { err: error, durationMs: Math.round(performance.now() - started) },
        "request failed",
      );
      return problemResponse(
        new AppError("INTERNAL", "An unexpected error occurred.", 500),
        requestId,
      );
    }
  };
}

export async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.includes("application/json"))
    throw new ValidationError("Expected an application/json request body");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_JSON_BODY_BYTES) throw new ValidationError("Request body is too large");
  const text = await request.text();
  if (text.length > MAX_JSON_BODY_BYTES) throw new ValidationError("Request body is too large");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ValidationError("Request body is not valid JSON");
  }
}

export function parseQuery<S extends z.ZodType>(request: Request, schema: S): z.output<S> {
  const url = new URL(request.url);
  const raw: Record<string, string> = {};
  for (const [key, value] of url.searchParams) raw[key] = value;
  const result = schema.safeParse(raw);
  if (!result.success)
    throw new ValidationError("Invalid query parameters", issuesFromZod(result.error));
  return result.data;
}

export function json(data: unknown, init: ResponseInit & { cacheSeconds?: number } = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set(
    "cache-control",
    init.cacheSeconds ? `public, max-age=${init.cacheSeconds}` : "no-store",
  );
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

const limiters = new Map<string, RateLimiter>();

/** Per-route shared limiter instances (per minute). */
export function perMinuteLimiter(name: string, limit: number): RateLimiter {
  let limiter = limiters.get(name);
  if (!limiter) {
    limiter = new FixedWindowRateLimiter(limit, 60_000);
    limiters.set(name, limiter);
  }
  return limiter;
}
