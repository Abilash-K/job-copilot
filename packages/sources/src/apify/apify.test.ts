import { describe, expect, it } from "vitest";
import {
  ApifyActorConfigSchema,
  createApifySource,
  estimateCost,
  mapApifyItem,
  mapValidated,
  renderInput,
  type BudgetLedger,
} from "./index.js";

const config = ApifyActorConfigSchema.parse({
  actorId: "someone/naukri-jobs-scraper",
  input: {
    keyword: "{{query}}",
    location: "{{location}}",
    maxItems: "{{maxItems}}",
    note: "q={{query}}",
  },
  maxItems: 20,
  pricePer1000: 1,
  startFeeUsd: 0.01,
  enabled: true,
});

function ledger(spent: number) {
  const records: unknown[] = [];
  const l: BudgetLedger = {
    spentThisMonth: async () => spent,
    record: async (e) => {
      records.push(e);
    },
  };
  return { l, records };
}

describe("apify", () => {
  it("renders input templates with typed placeholders", () => {
    expect(
      renderInput(config.input, { query: "business analyst", location: "Chennai", maxItems: 20 }),
    ).toEqual({
      keyword: "business analyst",
      location: "Chennai",
      maxItems: 20,
      note: "q=business analyst",
    });
  });

  it("estimates cost", () => {
    expect(estimateCost(config)).toBeCloseTo(0.03);
  });

  it("budget guard: skips the call when spent + estimate > cap, and makes no request", async () => {
    let called = false;
    const { l } = ledger(4.49);
    const src = createApifySource({
      token: "t",
      site: "naukri",
      config,
      monthlyCapUsd: 4.5,
      ledger: l,
      fetch: async () => {
        called = true;
        return new Response("{}");
      },
    });
    const err = await src.search({ query: "ba", location: "Chennai" }).catch((e) => e);
    expect(err.code).toBe("budget_exceeded");
    expect(called).toBe(false);
    expect((await src.health()).status).toBe("budget_paused");
  });

  it("runs the actor, polls, reads the dataset, records the real cost", async () => {
    const { l, records } = ledger(0.5);
    const calls: string[] = [];
    const src = createApifySource({
      token: "t",
      site: "naukri",
      config,
      monthlyCapUsd: 4.5,
      ledger: l,
      sleep: async () => {},
      fetch: async (u, init) => {
        calls.push(`${init?.method ?? "GET"} ${new URL(u).pathname}`);
        if (u.includes("/acts/"))
          return new Response(
            JSON.stringify({ data: { id: "run1", status: "RUNNING", defaultDatasetId: "ds1" } }),
          );
        if (u.includes("/actor-runs/"))
          return new Response(
            JSON.stringify({
              data: {
                id: "run1",
                status: "SUCCEEDED",
                defaultDatasetId: "ds1",
                usageTotalUsd: 0.0123,
              },
            }),
          );
        return new Response(
          JSON.stringify([
            {
              jobId: "N1",
              title: "Business Analyst",
              companyName: "Zoho",
              jdURL: "https://www.naukri.com/job-listings-ba-zoho-chennai-1",
              location: "Chennai",
              createdDate: "2026-11-15",
            },
          ]),
        );
      },
    });
    const jobs = await src.search({
      query: "business analyst",
      location: "Chennai",
      maxResults: 10,
    });
    expect(calls).toEqual([
      "POST /v2/acts/someone~naukri-jobs-scraper/runs",
      "GET /v2/actor-runs/run1",
      "GET /v2/datasets/ds1/items",
    ]);
    expect(jobs[0]).toMatchObject({
      source: "apify-naukri",
      sourceJobId: "N1",
      company: "Zoho",
      postedAt: "2026-11-15",
    });
    expect(records).toEqual([
      { source: "apify-naukri", providerRunId: "run1", items: 1, costUsd: 0.0123 },
    ]);
  });

  it("mappers fail loudly with a sample on unknown shapes", () => {
    expect(() => mapApifyItem("indeed", { foo: 1 })).toThrow(
      /doesn't match expected shape.*Sample/,
    );
  });

  it("drops an odd malformed item but flags schema_mismatch when most items stop validating", () => {
    const good = {
      title: "Business Analyst",
      companyName: "Zoho",
      jdURL: "https://www.naukri.com/job-listings-ba-zoho-chennai-1",
    };
    expect(mapValidated("naukri", "a/b", [good, good, { foo: 1 }])).toHaveLength(2);
    expect(mapValidated("naukri", "a/b", [])).toEqual([]);
    let err: { code?: string; message?: string } = {};
    try {
      mapValidated("naukri", "a/b", [good, { foo: 1 }, { bar: 2 }]);
    } catch (e) {
      err = e as typeof err;
    }
    expect(err.code).toBe("schema_mismatch");
    expect(err.message).toMatch(/a\/b output stopped validating \(2 of 3.*Sample/);
  });
});
