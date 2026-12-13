import { describe, expect, it } from "vitest";
import { FixedWindowRateLimiter } from "./rate-limit";

describe("FixedWindowRateLimiter", () => {
  it("allows up to the limit per window and reports retry time", () => {
    let now = 0;
    const limiter = new FixedWindowRateLimiter(2, 60_000, () => now);
    expect(limiter.consume("a").allowed).toBe(true);
    expect(limiter.consume("a").allowed).toBe(true);
    const blocked = limiter.consume("a");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);
    expect(limiter.consume("b").allowed).toBe(true);
    now = 60_000;
    expect(limiter.consume("a").allowed).toBe(true);
  });

  it("bounds memory by evicting keys", () => {
    let now = 0;
    const limiter = new FixedWindowRateLimiter(1, 1000, () => now, 3);
    for (const key of ["a", "b", "c", "d", "e"]) limiter.consume(key);
    now = 500;
    expect(limiter.consume("e").allowed).toBe(false);
  });
});
