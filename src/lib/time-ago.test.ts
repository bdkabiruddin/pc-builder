import { describe, expect, it } from "vitest";
import { timeAgo } from "./time-ago";

describe("timeAgo", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("describes recent and older checks", () => {
    expect(timeAgo(new Date("2026-12-13T11:59:30Z"), now)).toBe("just now");
    expect(timeAgo(new Date("2026-12-13T11:48:00Z"), now)).toBe("12 min ago");
    expect(timeAgo("2026-12-13T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-12-11T12:00:00Z", now)).toBe("2 days ago");
  });
});
