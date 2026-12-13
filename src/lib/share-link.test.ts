import { describe, expect, it } from "vitest";
import { decodeDraft, encodeDraft } from "./share-link";

const id = "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f";

describe("share link codec", () => {
  it("round-trips items and is URL safe", () => {
    const items = [
      { category: "cpu" as const, productId: id, quantity: 1 },
      { category: "memory" as const, productId: id, quantity: 2 },
    ];
    const encoded = encodeDraft(items);
    expect(encoded).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(decodeDraft(encoded)).toEqual(items);
  });

  it("rejects malformed or hostile input", () => {
    expect(decodeDraft("v2.abc")).toBeNull();
    expect(decodeDraft("v1.!!!")).toBeNull();
    expect(decodeDraft(`v1.${btoa(JSON.stringify([[999, id, 1]]))}`)).toBeNull();
    expect(decodeDraft(`v1.${btoa(JSON.stringify([[0, "not-a-uuid", 1]]))}`)).toBeNull();
    expect(decodeDraft(`v1.${btoa(JSON.stringify([[0, id, 1000]]))}`)).toBeNull();
    expect(decodeDraft("v1." + "A".repeat(9000))).toBeNull();
  });
});
