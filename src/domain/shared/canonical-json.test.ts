import { describe, expect, it } from "vitest";
import { canonicalJson, jsonEquals } from "./canonical-json";

describe("canonicalJson", () => {
  it("ignores object key order but not array order", () => {
    expect(jsonEquals({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(jsonEquals([1, 2], [2, 1])).toBe(false);
    expect(canonicalJson([{ z: 1, y: 2 }])).toBe('[{"y":2,"z":1}]');
  });
});
