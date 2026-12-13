import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("applies safe defaults for development", () => {
    const env = parseEnv({ NODE_ENV: "development" });
    expect(env.DATABASE_URL).toBe("pglite://./.data/pglite");
    expect(env.DEFAULT_CURRENCY).toBe("BDT");
    expect(env.TRUST_PROXY).toBe(false);
  });

  it("rejects PGlite in production unless explicitly allowed", () => {
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(/PGlite is for development/);
    expect(
      parseEnv({ NODE_ENV: "production", ALLOW_EMBEDDED_DATABASE: "true" }).ALLOW_EMBEDDED_DATABASE,
    ).toBe(true);
    expect(
      parseEnv({ NODE_ENV: "production", DATABASE_URL: "postgres://u:p@db:5432/app" }).NODE_ENV,
    ).toBe("production");
  });

  it("reports every invalid variable", () => {
    expect(() => parseEnv({ DATABASE_URL: "mysql://x", DEFAULT_CURRENCY: "XYZ" })).toThrow(
      /DATABASE_URL[\s\S]*DEFAULT_CURRENCY/,
    );
  });
});
