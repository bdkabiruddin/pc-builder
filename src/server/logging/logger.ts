import "server-only";
import pino, { type Logger } from "pino";

/**
 * Structured JSON logger. Secrets and personal data are redacted by path; never log request bodies
 * of authentication endpoints. Level comes from LOG_LEVEL (read directly to avoid a dependency
 * cycle with env validation during startup).
 */
const level = process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info");

export const logger: Logger = pino({
  level,
  base: { service: "pc-builder" },
  redact: {
    paths: [
      "password",
      "*.password",
      "token",
      "*.token",
      "authorization",
      "*.authorization",
      "cookie",
      "*.cookie",
      "headers.cookie",
      "headers.authorization",
      "databaseUrl",
    ],
    censor: "[redacted]",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export function childLogger(bindings: Record<string, unknown>): Logger {
  return logger.child(bindings);
}
