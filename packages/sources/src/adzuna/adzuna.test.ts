import { describe, expect, it } from "vitest";
import { createAdzunaSource, mapAdzuna } from "./index.js";
import { SourceError } from "../index.js";

const RESULT = {
  id: "4512345678",
  title: "<strong>Business</strong> <strong>Analyst</strong>",
  description: "We need a <strong>business analyst</strong> with SQL and Power BI…",
  created: "2026-11-14T08:12:00Z",
  redirect_url: "https://www.adzuna.in/land/ad/4512345678?se=x&v=y",
  company: { display_name: "Freshworks" },
  location: { display_name: "Chennai, Tamil Nadu", area: ["India", "Tamil Nadu", "Chennai"] },
  contract_time: "full_time",
  salary_min: 600000,
  salary_max: 900000,
  salary_is_predicted: "0",
};

describe("adzuna", () => {
  it("maps results", () => {
    expect(mapAdzuna(RESULT)).toMatchObject({
      source: "adzuna",
      sourceJobId: "4512345678",
      title: "Business Analyst",
      company: "Freshworks",
      location: "Chennai, Tamil Nadu",
      postedAt: "2026-11-14",
      employmentType: "full-time",
      salary: { min: 600000, max: 900000, currency: "INR" },
    });
    expect(mapAdzuna({ ...RESULT, salary_is_predicted: "1" }).salary).toBeUndefined();
  });

  it("builds the India search URL and never leaks the key in errors", async () => {
    const seen: string[] = [];
    const src = createAdzunaSource({
      appId: "ID",
      appKey: "SECRET",
      fetch: async (u) => {
        seen.push(u);
        return new Response(JSON.stringify({ results: [RESULT] }));
      },
    });
    const jobs = await src.search({
      query: "business analyst",
      location: "Chennai, Tamil Nadu, India",
      postedWithinDays: 2,
      maxResults: 25,
    });
    expect(jobs).toHaveLength(1);
    const u = new URL(seen[0]!);
    expect(u.pathname).toBe("/v1/api/jobs/in/search/1");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      what_phrase: "business analyst",
      where: "Chennai",
      max_days_old: "2",
      sort_by: "date",
    });

    const failing = createAdzunaSource({
      appId: "ID",
      appKey: "SECRET",
      sleep: async () => {},
      fetch: async () => new Response("nope", { status: 401 }),
    });
    const err = await failing.search({ query: "x", location: "Chennai" }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.code).toBe("auth");
    expect(err.message).not.toContain("SECRET");
  });

  it("is disabled without keys", async () => {
    const src = createAdzunaSource({ appId: "", appKey: "" });
    expect(src.enabled).toBe(false);
    expect((await src.health()).status).toBe("bad_credentials");
  });
});
