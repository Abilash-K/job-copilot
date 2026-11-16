import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, overallScore, WeightsSchema } from "./scoring.js";
import { isLocked } from "./statuses.js";

describe("overallScore", () => {
  it("uses the upstream 30/25/15/30 weights by default", () => {
    expect(overallScore({ technical: 80, experience: 60, behavioral: 70, career: 90 })).toBe(
      Math.round((80 * 30 + 60 * 25 + 70 * 15 + 90 * 30) / 100),
    );
  });
  it("is 100 for perfect scores and 0 for zeros", () => {
    expect(overallScore({ technical: 100, experience: 100, behavioral: 100, career: 100 })).toBe(
      100,
    );
    expect(overallScore({ technical: 0, experience: 0, behavioral: 0, career: 0 })).toBe(0);
  });
  it("rejects weights that do not sum to 100", () => {
    expect(WeightsSchema.safeParse({ ...DEFAULT_WEIGHTS, career: 31 }).success).toBe(false);
    expect(() =>
      overallScore(
        { technical: 1, experience: 1, behavioral: 1, career: 1 },
        {
          technical: 50,
          experience: 50,
          behavioral: 50,
          career: 50,
        },
      ),
    ).toThrow();
  });
});

describe("applied lock", () => {
  it("locks applied/dismissed but not new/ranked", () => {
    expect(isLocked("applied")).toBe(true);
    expect(isLocked("dismissed")).toBe(true);
    expect(isLocked("new")).toBe(false);
    expect(isLocked("ranked")).toBe(false);
  });
});
