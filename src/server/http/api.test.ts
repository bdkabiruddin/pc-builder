import { describe, expect, it } from "vitest";
import { z } from "zod";
import { NotFoundError, ValidationError } from "../errors/app-error";
import { apiHandler, json, parseQuery, readJson } from "./api";

const get = (url = "http://test/api", init: RequestInit = {}) => new Request(url, init);

describe("apiHandler", () => {
  it("passes successful responses through with a request id", async () => {
    const handler = apiHandler("test.ok", async () => json({ ok: true }));
    const response = await handler(get("http://test/api", { headers: { "x-request-id": "abc" } }));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("abc");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true });
  });

  it("maps application errors to RFC 9457 problem details", async () => {
    const handler = apiHandler("test.validation", async () => {
      throw new ValidationError("Bad input", [{ path: "items.0", message: "Required" }]);
    });
    const response = await handler(get());
    expect(response.status).toBe(422);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    const body = await response.json();
    expect(body).toMatchObject({
      status: 422,
      code: "VALIDATION_FAILED",
      title: "Bad input",
      issues: [{ path: "items.0", message: "Required" }],
    });
    expect(body.type).toContain("validation-failed");
    expect(body.requestId).toBeTruthy();
  });

  it("hides internal error details", async () => {
    const handler = apiHandler("test.crash", async () => {
      throw new Error("database password is hunter2");
    });
    const response = await handler(get());
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("hunter2");
    expect(JSON.parse(text).code).toBe("INTERNAL");
  });

  it("rate limits per route and client", async () => {
    const handler = apiHandler("test.limited", async () => json({ ok: true }), {
      rateLimitPerMinute: () => 2,
    });
    expect((await handler(get())).status).toBe(200);
    expect((await handler(get())).status).toBe(200);
    const limited = await handler(get());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("forwards route arguments", async () => {
    const handler = apiHandler("test.params", async (_request, _context, args: { id: string }) => {
      if (args.id === "missing") throw new NotFoundError("nope");
      return json({ id: args.id });
    });
    expect((await handler(get(), { id: "missing" })).status).toBe(404);
    expect(await (await handler(get(), { id: "x" })).json()).toEqual({ id: "x" });
  });
});

describe("request parsing", () => {
  it("requires JSON bodies of bounded size", async () => {
    await expect(
      readJson(new Request("http://test", { method: "POST", body: "{}" })),
    ).rejects.toThrow(/application\/json/);
    const post = (body: string) =>
      new Request("http://test", {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
      });
    await expect(readJson(post("{nope"))).rejects.toThrow(/not valid JSON/);
    await expect(readJson(post(JSON.stringify({ big: "x".repeat(70_000) })))).rejects.toThrow(
      /too large/,
    );
    expect(await readJson(post('{"a":1}'))).toEqual({ a: 1 });
  });

  it("validates query parameters", () => {
    const schema = z.object({ page: z.coerce.number().int().min(1) });
    expect(parseQuery(get("http://test/api?page=2"), schema)).toEqual({ page: 2 });
    expect(() => parseQuery(get("http://test/api?page=0"), schema)).toThrow(ValidationError);
  });
});
