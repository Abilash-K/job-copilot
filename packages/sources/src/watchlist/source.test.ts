import { describe, expect, it } from "vitest";
import { SourceError } from "../index.js";
import { createWatchlistSource } from "./source.js";
import { fakeFetch, fixture } from "./test-helpers.js";
import type { WatchlistEntry } from "./types.js";

const FILTER = {
  titleKeywords: ["analyst", "product manager"],
  locations: ["chennai", "india", "remote"],
};

const ENTRIES: WatchlistEntry[] = [
  { company: "FourKites", ats: "greenhouse", boardSlug: "fourkites" },
  { company: "CertifyOS", ats: "ashby", boardSlug: "certifyos" },
  { company: "Typo Corp", ats: "lever", boardSlug: "typo-corp" },
];

function routes() {
  return fakeFetch([
    {
      match: "boards-api.greenhouse.io",
      body: fixture("greenhouse-fourkites.json"),
      etag: 'W/"gh1"',
    },
    { match: "api.ashbyhq.com", body: fixture("ashby-certifyos.json"), etag: 'W/"as1"' },
    { match: "api.lever.co", status: 404, body: '{"ok":false,"error":"Document not found"}' },
  ]);
}

describe("createWatchlistSource", () => {
  it("polls sequentially with a stagger, collects filtered jobs, reports per-company errors", async () => {
    const { fetch, calls } = routes();
    const slept: number[] = [];
    const outcomes: string[] = [];
    const src = createWatchlistSource(ENTRIES, FILTER, {
      fetch,
      staggerMs: 1500,
      sleep: async (ms) => {
        slept.push(ms);
      },
      onResult: (e, o) => {
        outcomes.push(`${e.company}:${o.ok ? (o.result.etag ?? "-") : o.error.code}`);
      },
    });
    expect(src.id).toBe("watchlist");
    expect(src.enabled).toBe(true);
    expect(await src.health()).toMatchObject({ ok: true, status: "not_polled" });

    const jobs = await src.search({ query: "business analyst", location: "Chennai" });
    expect(jobs.map((j) => j.company)).toEqual(["FourKites", "CertifyOS", "CertifyOS"]);
    expect(calls.map((c) => new URL(c.url).host)).toEqual([
      "boards-api.greenhouse.io",
      "api.ashbyhq.com",
      "api.lever.co",
    ]);
    expect(slept).toEqual([1500, 1500]);
    expect(outcomes).toEqual(['FourKites:W/"gh1"', 'CertifyOS:W/"as1"', "Typo Corp:not_found"]);

    const h = await src.health();
    expect(h.ok).toBe(true);
    expect(h.status).toBe("partial_errors");
    expect(h.note).toContain("not_found: Typo Corp");
    expect(src.lastErrors()).toEqual([
      expect.objectContaining({ company: "Typo Corp", code: "not_found", boardSlug: "typo-corp" }),
    ]);
  });

  it("remembers ETags between runs (second run is all 304)", async () => {
    const { fetch, calls } = routes();
    const src = createWatchlistSource(ENTRIES.slice(0, 2), FILTER, {
      fetch,
      sleep: async () => {},
    });
    expect(await src.search({ query: "", location: "" })).toHaveLength(3);
    expect(await src.search({ query: "", location: "" })).toEqual([]);
    expect(calls.slice(2).map((c) => c.headers["if-none-match"])).toEqual(['W/"gh1"', 'W/"as1"']);
  });

  it("applies postedWithinDays (keeps undated)", async () => {
    const { fetch } = routes();
    const src = createWatchlistSource(ENTRIES.slice(0, 2), FILTER, {
      fetch,
      sleep: async () => {},
    });
    const all = await src.search({ query: "", location: "" });
    const src2 = createWatchlistSource(ENTRIES.slice(0, 2), FILTER, {
      fetch: routes().fetch,
      sleep: async () => {},
    });
    const recent = await src2.search({ query: "", location: "", postedWithinDays: 1 });
    const cutoff = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    expect(recent).toEqual(all.filter((j) => !j.postedAt || j.postedAt >= cutoff));
  });

  it("throws when every company fails, and health says all_failed", async () => {
    const { fetch } = fakeFetch([{ match: /./, status: 404 }]);
    const src = createWatchlistSource(ENTRIES, FILTER, { fetch, sleep: async () => {} });
    const err = await src.search({ query: "", location: "" }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.code).toBe("not_found");
    expect(await src.health()).toMatchObject({ ok: false, status: "all_failed" });
  });

  it("empty watchlist is unhealthy but search returns []", async () => {
    const src = createWatchlistSource([], FILTER, { fetch: fakeFetch([]).fetch });
    expect(await src.search({ query: "", location: "" })).toEqual([]);
    expect((await src.health()).ok).toBe(false);
  });
});
