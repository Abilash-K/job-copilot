import { describe, expect, it } from "vitest";
import type { ZodType, ZodTypeDef } from "zod";
import { ingestRaw } from "./ingest.js";
import { rankJobs } from "./rank.js";
import { MemoryRepo } from "./testing/memoryRepo.js";
import type { LlmLike } from "./pipeline.js";

const JD =
  "We are hiring a Business Analyst in Chennai: requirements, user stories, SQL, Power BI, stakeholders. 1-3 years. ".repeat(
    3,
  );
const T = (over = {}) => ({
  eligibility_gate: "PASS",
  language_gate: "PASS",
  location: "PASS",
  scores: { technical: 70, experience: 60, behavioral: 60, career: 80 },
  strengths: ["SQL"],
  gaps: ["Tableau"],
  keywords: ["SQL"],
  one_line_reason: "ok",
  ...over,
});

describe("ingestRaw", () => {
  it("dedupes before fetching details, filters cheaply, fetches detail only for survivors", async () => {
    const repo = new MemoryRepo();
    let details = 0;
    const detail = async () => {
      details++;
      return { description: JD };
    };
    const a = await ingestRaw(
      repo,
      {
        source: "linkedin",
        url: "https://www.linkedin.com/jobs/view/4000000001",
        title: "Business Analyst",
        company: "Zoho",
        location: "Chennai",
      },
      { detail },
    );
    expect(a.outcome).toBe("new");
    expect(details).toBe(1);
    // same job from another source: merged, no detail call
    const b = await ingestRaw(
      repo,
      {
        source: "adzuna",
        url: "https://www.adzuna.in/land/ad/1",
        title: "Business Analyst - Chennai",
        company: "Zoho Corporation",
        location: "Chennai, Tamil Nadu",
      },
      { detail },
    );
    expect(b.outcome).toBe("duplicate");
    expect(details).toBe(1);
    // senior title: filtered before any detail call, kept visible with a reason
    const c = await ingestRaw(
      repo,
      {
        source: "linkedin",
        url: "https://www.linkedin.com/jobs/view/4000000002",
        title: "Senior Business Analyst",
        company: "Acme",
        location: "Chennai",
      },
      { detail },
    );
    expect(c).toMatchObject({ outcome: "filtered", rule: "title_exclude" });
    expect(details).toBe(1);
    expect(repo.jobs.get((c as { jobId: string }).jobId)).toMatchObject({
      status: "skipped",
      skip_kind: "filtered",
    });
    // years in description → filtered after detail
    const d = await ingestRaw(
      repo,
      {
        source: "linkedin",
        url: "https://www.linkedin.com/jobs/view/4000000003",
        title: "Business Analyst",
        company: "Beta",
        location: "Chennai",
      },
      { detail: async () => ({ description: JD.replace(/1-3 years/g, "7+ years") }) },
    );
    expect(d).toMatchObject({ outcome: "filtered", rule: "max_years" });
    // closed posting is ignored
    expect(
      (
        await ingestRaw(repo, {
          source: "linkedin",
          url: "https://x.test/9",
          title: "BA",
          company: "C",
          active: false,
        })
      ).outcome,
    ).toBe("closed");
  });
});

describe("rankJobs", () => {
  function llmFrom(fn: (msgs: { content: string }[]) => unknown, calls: number[] = []): LlmLike {
    return {
      async chatJson<T>(
        _t: string,
        messages: { role: string; content: string }[],
        schema: ZodType<T, ZodTypeDef, unknown>,
      ) {
        calls.push(1);
        return { data: schema.parse(fn(messages)), model: "fake:free" };
      },
    } as LlmLike;
  }
  async function seed(n: number) {
    const repo = new MemoryRepo();
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const r = await ingestRaw(repo, {
        source: "adzuna",
        url: `https://x.test/${i}`,
        title: `Business Analyst ${"ABCDEFGHIJKL"[i]}`,
        company: `Co${i}`,
        location: "Chennai",
        description: JD + i,
      });
      ids.push((r as { jobId: string }).jobId);
    }
    return { repo, ids };
  }

  it("scores 5 jobs per request and respects the daily budget", async () => {
    const { repo, ids } = await seed(12);
    const calls: number[] = [];
    let budget = 2;
    const llm = llmFrom(
      (m) => ({
        results: [...m[1]!.content.matchAll(/job_id="([^"]+)"/g)].map((x) => ({
          ...T(),
          job_id: x[1],
        })),
      }),
      calls,
    );
    const s = await rankJobs(repo, llm, ids, {
      reserve: async (n) => {
        const g = Math.min(n, budget);
        budget -= g;
        return g;
      },
    });
    expect(calls).toHaveLength(2);
    expect(s).toMatchObject({ scored: 10, queued: 2, requests: 2 });
    expect([...repo.jobs.values()].filter((j) => j.status === "ranked")).toHaveLength(10);
  });

  it("falls back to single calls for jobs a batch reply missed", async () => {
    const { repo, ids } = await seed(3);
    const llm = llmFrom((m) => {
      const ids = [...m[1]!.content.matchAll(/job_id="([^"]+)"/g)].map((x) => x[1]);
      return ids.length > 1 ? { results: [{ ...T(), job_id: ids[0] }] } : T({ location: "FAIL" });
    });
    const s = await rankJobs(repo, llm, ids, { reserve: async (n) => n });
    expect(s).toMatchObject({ scored: 1, excluded: 2, requests: 3 });
  });
});
