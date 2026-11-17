import { describe, expect, it } from "vitest";
import { plusDaysIso, todayIso } from "./format";

describe("date formatting", () => {
  it("returns today's local date in ISO order", () => {
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(todayIso()).toBe(expected);
  });

  it("adds days while preserving ISO date format", () => {
    expect(plusDaysIso("2026-12-31", 1)).toBe("2027-01-01");
  });
});
