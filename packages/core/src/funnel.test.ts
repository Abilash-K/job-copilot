import { describe, expect, it } from "vitest";
import { funnelSummary, weekStartIST, weeklyFunnel } from "./funnel.js";

describe("weekStartIST", () => {
  it("returns the Monday of the IST week", () => {
    expect(weekStartIST("2026-11-17T10:00:00Z")).toBe("2026-11-16"); // Tue
    expect(weekStartIST("2026-11-16T00:00:00+05:30")).toBe("2026-11-16"); // Mon 00:00 IST
    expect(weekStartIST("2026-11-15T20:00:00Z")).toBe("2026-11-16"); // Mon 01:30 IST
    expect(weekStartIST("2026-11-15T18:00:00Z")).toBe("2026-11-09"); // Sun 23:30 IST
  });
});

describe("weeklyFunnel", () => {
  const now = new Date("2026-11-19T06:00:00Z"); // Thu, week of 2026-11-16

  it("counts each job once per stage, in the week it first got there", () => {
    const apps = [
      { job_id: "a", applied_at: "2026-11-03T09:00:00Z" }, // week 11-02
      { job_id: "b", applied_at: "2026-11-10T09:00:00Z" }, // week 11-09
      { job_id: "c", applied_at: "2026-11-17T09:00:00Z" }, // this week
      { job_id: "d", applied_at: "2026-11-18T09:00:00Z" },
    ];
    const events = [
      { job_id: "a", to_status: "applied", at: "2026-11-03T09:00:00Z" },
      { job_id: "a", to_status: "screening", at: "2026-11-11T09:00:00Z" },
      { job_id: "a", to_status: "interview", at: "2026-11-17T09:00:00Z" },
      // b jumps straight to interview → also counts as a screen
      { job_id: "b", to_status: "interview", at: "2026-11-18T09:00:00Z" },
      // c rejected: no progress
      { job_id: "c", to_status: "rejected", at: "2026-11-18T09:00:00Z" },
      // moving back and forth doesn't double count
      { job_id: "a", to_status: "screening", at: "2026-11-18T09:00:00Z" },
    ];
    const w = weeklyFunnel(apps, events, { now, weeks: 3 });
    expect(w.map((x) => x.week)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(w[0]).toMatchObject({ applied: 1, screening: 0, interview: 0 });
    expect(w[1]).toMatchObject({ applied: 1, screening: 1, interview: 0 });
    expect(w[2]).toMatchObject({ applied: 2, screening: 1, interview: 2, offer: 0 });
    expect(funnelSummary(w)).toMatchObject({
      applied: 4,
      screening: 2,
      interview: 2,
      screenRate: 0.5,
      interviewRate: 1,
    });
  });

  it("uses the (back-dated) application date, not the event time, for 'applied'", () => {
    const w = weeklyFunnel(
      [{ job_id: "x", applied_at: "2026-11-10T09:00:00Z" }],
      [{ job_id: "x", to_status: "applied", at: "2026-11-17T09:00:00Z" }],
      { now, weeks: 2 },
    );
    expect(w.map((x) => x.applied)).toEqual([1, 0]);
  });

  it("ignores activity outside the window; rates are null with nothing to divide by", () => {
    const w = weeklyFunnel([{ job_id: "old", applied_at: "2026-01-01T00:00:00Z" }], [], {
      now,
      weeks: 4,
    });
    expect(w.every((x) => x.applied === 0)).toBe(true);
    expect(funnelSummary(w).screenRate).toBeNull();
  });
});
