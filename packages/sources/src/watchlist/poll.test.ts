import { describe, expect, it } from "vitest";
import { SourceError, USER_AGENT } from "../index.js";
import { locationMatches, titleMatches } from "./filter.js";
import { pollCompany } from "./poll.js";
import { fakeFetch, fixture, noSleep } from "./test-helpers.js";

const BA = {
  titleKeywords: ["business analyst", "product analyst", "business systems analyst", "analyst"],
  locations: ["chennai", "india", "remote"],
};

describe("filtering before return", () => {
  it("greenhouse: keeps Chennai / India-remote, drops US-remote", async () => {
    const { fetch } = fakeFetch([
      { match: "greenhouse", body: fixture("greenhouse-fourkites.json") },
    ]);
    const r = await pollCompany(
      { company: "FourKites", ats: "greenhouse", boardSlug: "fourkites" },
      { titleKeywords: ["product manager"], locations: ["chennai", "india", "remote"] },
      { fetch, sleep: noSleep },
    );
    expect(r.total).toBe(3);
    expect(r.jobs.map((j) => j.sourceJobId)).toEqual(["greenhouse:fourkites:8225854"]);
  });

  it("ashby: analyst titles in India pass, 'Remote US' does not", async () => {
    const { fetch } = fakeFetch([{ match: "ashby", body: fixture("ashby-certifyos.json") }]);
    const r = await pollCompany(
      { company: "CertifyOS", ats: "ashby", boardSlug: "certifyos" },
      BA,
      { fetch, sleep: noSleep },
    );
    expect(r.jobs.map((j) => j.title).sort()).toEqual([
      "Data Analyst",
      "Operations Analyst, India",
    ]);
  });

  it("lever: country code IN satisfies 'india'; Toronto does not", async () => {
    const { fetch } = fakeFetch([{ match: "lever", body: fixture("lever-valgenesis.json") }]);
    const r = await pollCompany(
      { company: "ValGenesis", ats: "lever", boardSlug: "valgenesis" },
      { titleKeywords: [], locations: ["india"] },
      { fetch, sleep: noSleep },
    );
    expect(r.jobs).toHaveLength(2);
    expect(r.jobs.every((j) => j.title !== "Senior Project Lead")).toBe(true);
  });

  it("workable: EMEA/US remote roles are excluded by an India filter", async () => {
    const { fetch } = fakeFetch([
      { match: "workable", body: fixture("workable-huggingface.json") },
    ]);
    const r = await pollCompany(
      { company: "Hugging Face", ats: "workable", boardSlug: "huggingface" },
      { titleKeywords: ["engineer"], locations: ["chennai", "india", "remote"] },
      { fetch, sleep: noSleep },
    );
    expect(r.total).toBe(2);
    expect(r.jobs).toEqual([]);
  });

  it("title rule: word-start match, case-insensitive", () => {
    expect(titleMatches("Senior Business Analyst", ["business analyst"])).toBe(true);
    expect(titleMatches("Data Analysts (Pool)", ["analyst"])).toBe(true);
    expect(titleMatches("Catalyst Engineer", ["analyst"])).toBe(false);
    expect(titleMatches("Anything", [])).toBe(true);
  });

  it("location rule: remote must not be tied to another country", () => {
    const loc = ["chennai", "india", "remote"];
    expect(locationMatches({ locationText: "remote", remote: true }, loc)).toBe(true);
    expect(locationMatches({ locationText: "remote - apac", remote: true }, loc)).toBe(true);
    expect(locationMatches({ locationText: "remote, usa", remote: true }, loc)).toBe(false);
    expect(locationMatches({ locationText: "remote | united states", remote: true }, loc)).toBe(
      false,
    );
    expect(locationMatches({ locationText: "remote", remote: false }, ["chennai"])).toBe(false);
    expect(locationMatches({ locationText: "bengaluru | india", remote: false }, loc)).toBe(true);
    expect(locationMatches({ locationText: "indianapolis, in", remote: false }, loc)).toBe(false);
    expect(locationMatches({ locationText: "anywhere", remote: false }, [])).toBe(true);
  });
});

describe("conditional requests", () => {
  it("sends UA + If-None-Match / If-Modified-Since and reports 304 as notModified", async () => {
    const { fetch, calls } = fakeFetch([
      { match: "greenhouse", body: fixture("greenhouse-fourkites.json"), etag: 'W/"abc"' },
    ]);
    const first = await pollCompany(
      { company: "FourKites", ats: "greenhouse", boardSlug: "fourkites" },
      BA,
      { fetch, sleep: noSleep },
    );
    expect(first).toMatchObject({ notModified: false, etag: 'W/"abc"' });
    expect(calls[0]!.headers["user-agent"]).toBe(USER_AGENT);
    expect(calls[0]!.headers["if-none-match"]).toBeUndefined();

    const second = await pollCompany(
      {
        company: "FourKites",
        ats: "greenhouse",
        boardSlug: "fourkites",
        lastEtag: first.etag ?? null,
        lastModified: "Mon, 16 Nov 2026 10:00:00 GMT",
      },
      BA,
      { fetch, sleep: noSleep },
    );
    expect(calls[1]!.headers["if-none-match"]).toBe('W/"abc"');
    expect(calls[1]!.headers["if-modified-since"]).toBe("Mon, 16 Nov 2026 10:00:00 GMT");
    expect(second).toEqual({
      jobs: [],
      notModified: true,
      total: 0,
      etag: 'W/"abc"',
      lastModified: "Mon, 16 Nov 2026 10:00:00 GMT",
    });
  });

  it("a changed ETag returns the full (filtered) result with the new validator", async () => {
    const { fetch } = fakeFetch([
      { match: "lever", body: fixture("lever-valgenesis.json"), etag: 'W/"new"' },
    ]);
    const r = await pollCompany(
      { company: "ValGenesis", ats: "lever", boardSlug: "valgenesis", lastEtag: 'W/"old"' },
      { titleKeywords: [], locations: [] },
      { fetch, sleep: noSleep },
    );
    expect(r.notModified).toBe(false);
    expect(r.etag).toBe('W/"new"');
    expect(r.jobs).toHaveLength(3);
  });

  it("smartrecruiters: 304 on page 1 skips pagination and detail calls", async () => {
    const { fetch, calls } = fakeFetch([
      {
        match: "smartrecruiters",
        body: fixture("smartrecruiters-freshworks-list.json"),
        etag: 'W/"sr"',
      },
    ]);
    const r = await pollCompany(
      {
        company: "Freshworks",
        ats: "smartrecruiters",
        boardSlug: "Freshworks",
        lastEtag: 'W/"sr"',
      },
      BA,
      { fetch, sleep: noSleep },
    );
    expect(r.notModified).toBe(true);
    expect(calls).toHaveLength(1);
  });
});

describe("errors", () => {
  const entry = { company: "Nope", boardSlug: "nope-co" } as const;

  it.each([
    ["greenhouse", '{"status":404,"error":"Job not found"}'],
    ["lever", '{"ok":false,"error":"Document not found"}'],
    ["ashby", "Not Found"],
    ["workable", "Not Found"],
  ] as const)("%s 404 ⇒ not_found (bad slug)", async (ats, body) => {
    const { fetch } = fakeFetch([{ match: /./, status: 404, body }]);
    const err = await pollCompany({ ...entry, ats }, BA, { fetch, sleep: noSleep }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err).toMatchObject({ code: "not_found", status: 404 });
  });

  it("403 ⇒ blocked, unparsable ⇒ bad_response, wrong shape ⇒ bad_response", async () => {
    const blocked = fakeFetch([{ match: /./, status: 403 }]);
    await expect(
      pollCompany({ ...entry, ats: "lever" }, BA, { fetch: blocked.fetch, sleep: noSleep }),
    ).rejects.toMatchObject({ code: "blocked" });
    const html = fakeFetch([{ match: /./, body: "<html>oops</html>" }]);
    await expect(
      pollCompany({ ...entry, ats: "greenhouse" }, BA, { fetch: html.fetch, sleep: noSleep }),
    ).rejects.toMatchObject({ code: "bad_response" });
    const shape = fakeFetch([{ match: /./, body: '{"jobs":"nope"}' }]);
    await expect(
      pollCompany({ ...entry, ats: "ashby" }, BA, { fetch: shape.fetch, sleep: noSleep }),
    ).rejects.toMatchObject({ code: "bad_response" });
  });

  it("429 is retried with backoff, then rate_limited", async () => {
    const slept: number[] = [];
    const { fetch, calls } = fakeFetch([{ match: /./, status: 429 }]);
    await expect(
      pollCompany({ ...entry, ats: "greenhouse" }, BA, {
        fetch,
        sleep: async (ms) => {
          slept.push(ms);
        },
      }),
    ).rejects.toMatchObject({ code: "rate_limited" });
    expect(calls).toHaveLength(3);
    expect(slept).toEqual([2000, 4000]);
  });

  it("network failure ⇒ network; abort ⇒ timeout", async () => {
    await expect(
      pollCompany({ ...entry, ats: "lever" }, BA, {
        fetch: async () => {
          throw new TypeError("fetch failed");
        },
        sleep: noSleep,
      }),
    ).rejects.toMatchObject({ code: "network" });
    await expect(
      pollCompany({ ...entry, ats: "lever" }, BA, {
        fetch: async () => {
          throw new DOMException("timed out", "TimeoutError");
        },
        sleep: noSleep,
      }),
    ).rejects.toMatchObject({ code: "timeout" });
  });
});
