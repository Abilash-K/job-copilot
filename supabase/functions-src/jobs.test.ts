import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handle } from "./jobs.js";
import { checkUrl, fetchPosting } from "./fetchPosting.js";

const noDb = {} as SupabaseClient;

describe("jobs function", () => {
  it("validates the body", async () => {
    expect((await handle({ action: "nope" }, noDb, {})).status).toBe(400);
    expect((await handle({ action: "score", jobId: "not-a-uuid" }, noDb, {})).status).toBe(400);
  });

  it("asks for pasted text when the page can't be read", async () => {
    const fetchImpl = (async () => new Response("blocked", { status: 403 })) as typeof fetch;
    const r = await handle(
      { action: "add", url: "https://careers.example.com/jobs/1" },
      noDb,
      {},
      fetchImpl,
    );
    expect(r.body).toMatchObject({ outcome: "needs_text" });
    expect(JSON.stringify(r.body)).toContain("HTTP 403");
  });

  it("asks for pasted text when the description is too thin", async () => {
    const r = await handle({ action: "add", title: "BA", text: "Short." }, noDb, {});
    expect(r.body).toMatchObject({ outcome: "needs_text" });
  });
});

describe("detect_ats", () => {
  it("detects + confirms a board, refuses private addresses, caps the batch", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (u: string) => {
      seen.push(String(u));
      return Response.json({ jobs: [], meta: { total: 3 } });
    }) as unknown as typeof fetch;
    const r = await handle(
      {
        action: "detect_ats",
        lines: [
          { url: "boards.greenhouse.io/fourkites" },
          { url: "http://169.254.169.254/careers", company: "Metadata" },
        ],
      },
      noDb,
      {},
      fetchImpl,
    );
    const results = (r.body as { results: Record<string, unknown>[] }).results;
    expect(results[0]).toMatchObject({ ok: true, ats: "greenhouse", boardSlug: "fourkites" });
    expect(results[1]).toMatchObject({ ok: false, company: "Metadata" });
    expect(seen.some((u) => u.includes("169.254"))).toBe(false);

    const tooMany = Array.from({ length: 11 }, (_, i) => ({ url: `https://c${i}.example.com` }));
    expect((await handle({ action: "detect_ats", lines: tooMany }, noDb, {})).status).toBe(400);
  });
});

describe("fetchPosting", () => {
  it("refuses private and non-http addresses", () => {
    for (const u of [
      "file:///etc/passwd",
      "http://localhost:54321/x",
      "http://127.0.0.1/",
      "http://10.0.0.5/",
      "http://192.168.1.1/",
      "http://169.254.169.254/latest",
    ]) {
      expect(() => checkUrl(u)).toThrow();
    }
    expect(checkUrl("https://jobs.lever.co/acme/123").hostname).toBe("jobs.lever.co");
  });

  it("uses the LinkedIn guest detail endpoint for /jobs/view/ URLs", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (u: string) => {
      seen.push(String(u));
      return new Response(
        '<h2 class="top-card-layout__title">Business Analyst</h2><a class="topcard__org-name-link">Zoho</a><div class="show-more-less-html__markup"><p>Do BA things</p></div>',
      );
    }) as typeof fetch;
    const p = await fetchPosting(
      "https://www.linkedin.com/jobs/view/business-analyst-at-zoho-4012345678/?trk=x",
      fetchImpl,
    );
    expect(seen[0]).toBe("https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/4012345678");
    expect(p).toMatchObject({ title: "Business Analyst", company: "Zoho" });
  });
});
