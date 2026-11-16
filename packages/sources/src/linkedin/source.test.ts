// Ported from community-portals linkedin-search cli/tests/search.test.ts,
// remote-mode.test.ts, required-query-value.test.ts and the fixture-backed cases of
// cli-flag-validation.test.ts; plus JobSource-contract tests (paging, polite delay,
// query budget, health classification per spec decision 4).
// MIT License, Copyright (c) 2026 Mads Lorentzen and the community-portals contributors.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { SourceError, type FetchLike } from "../index.js";
import { SEARCH_URL, jobageToTPR, workTypeFlag } from "./helpers.js";
import { buildSearchUrl, createLinkedInSource } from "./source.js";

/** Node's Response rejects statuses outside 200-599 (LinkedIn's 999), so fake one. */
function statusResponse(status: number): Response {
  if (status >= 200 && status <= 599) return new Response("", { status });
  return {
    status,
    ok: false,
    statusText: "",
    headers: new Headers(),
    text: async () => "",
  } as unknown as Response;
}

const LOCATION = "Copenhagen, Denmark";
const savedCards = JSON.parse(
  readFileSync(new URL("./__fixtures__/search-cards.json", import.meta.url), "utf8"),
) as string;

function searchCard(id: string, title: string): string {
  return `<li>
    <div data-entity-urn="urn:li:jobPosting:${id}">
      <a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/${id}"></a>
      <h3 class="base-search-card__title">${title}</h3>
    </div>
  </li>`;
}

/** Fake guest search: records request URLs and serves `pages[i]` for the i-th request. */
function fakeSearch(pages: string[] | ((u: URL, i: number) => Response)): {
  fetch: FetchLike;
  requests: URL[];
} {
  const requests: URL[] = [];
  return {
    requests,
    fetch: async (input) => {
      const url = new URL(input);
      requests.push(url);
      if (`${url.origin}${url.pathname}` !== SEARCH_URL) throw new Error(`unexpected ${input}`);
      if (typeof pages === "function") return pages(url, requests.length - 1);
      return new Response(pages[Math.min(requests.length - 1, pages.length - 1)] ?? "");
    },
  };
}

const noSleep = async () => {};

describe("search with the saved guest response (cli-flag-validation.test.ts)", () => {
  test("postedWithinDays 7 + maxResults 1 sends f_TPR=r604800 and keeps one card", async () => {
    const f = fakeSearch([savedCards]);
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    const jobs = await src.search({
      query: "ai engineer",
      location: LOCATION,
      postedWithinDays: 7,
      maxResults: 1,
    });
    expect(f.requests).toHaveLength(1);
    expect(f.requests[0]?.searchParams.get("location")).toBe(LOCATION);
    expect(f.requests[0]?.searchParams.get("f_TPR")).toBe("r604800");
    expect(jobs.map((j) => j.sourceJobId)).toEqual(["4425498329"]);
  });

  test("all valid options construct the requested search offline", async () => {
    const f = fakeSearch([savedCards]);
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    const jobs = await src.search({
      query: "ai engineer",
      location: LOCATION,
      postedWithinDays: 7,
      maxResults: 5,
    });
    expect(f.requests).toHaveLength(1); // 2 cards < page size: no second page
    expect(f.requests[0]?.searchParams.get("f_TPR")).toBe("r604800");
    expect(f.requests[0]?.searchParams.get("start")).toBe("0");
    expect(jobs.map((j) => j.sourceJobId)).toEqual(["4425498329", "4425494976"]);
  });

  test("maps saved cards onto RawJob with the canonical URL", async () => {
    const f = fakeSearch([savedCards]);
    const jobs = await createLinkedInSource({ fetch: f.fetch, sleep: noSleep }).search({
      query: "ai engineer",
      location: LOCATION,
    });
    const job = jobs[0];
    expect(job).toMatchObject({
      source: "linkedin",
      sourceJobId: "4425498329",
      url: "https://www.linkedin.com/jobs/view/4425498329",
      title: "Artificial Intelligence Engineer",
    });
    expect(job?.company).not.toBe("");
    expect(job?.postedAt ?? "2000-01-01").toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(job?.workMode).toBeUndefined();
  });
});

describe("runSearch (search.test.ts)", () => {
  test("maxResults 0 emits zero results", async () => {
    const f = fakeSearch([searchCard("123456", "Engineer")]);
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    expect(await src.search({ query: "x", location: LOCATION, maxResults: 0 })).toHaveLength(0);
  });

  test("jobageMinutes 30 constructs f_TPR=r1800 in the request URL", () => {
    const url = buildSearchUrl({ location: "Remote", jobage: 9999, jobageMinutes: 30, page: 1 });
    expect(url).toContain("f_TPR=r1800");
  });

  test("jobageToTPR maps days to seconds and ignores 0 / 9999", () => {
    expect(jobageToTPR(1)).toBe("r86400");
    expect(jobageToTPR(14)).toBe("r1209600");
    expect(jobageToTPR(0)).toBeNull();
    expect(jobageToTPR(9999)).toBeNull();
  });
});

describe("remote mode (remote-mode.test.ts)", () => {
  for (const [mode, wt] of [
    ["remote", "2"],
    ["hybrid", "3"],
    ["onsite", "1"],
    ["on-site", "1"],
    ["Remote", "2"],
  ] as const) {
    test(`mode ${mode} sends f_WT=${wt}`, () => {
      expect(workTypeFlag(mode)).toBe(wt);
      const url = new URL(
        buildSearchUrl({ location: LOCATION, jobage: 9999, remote: mode, page: 1 }),
      );
      expect(url.searchParams.get("f_WT")).toBe(wt);
    });
  }

  test("SearchQuery.remote sends f_WT=2 and tags results remote", async () => {
    const f = fakeSearch([searchCard("123456", "Engineer")]);
    const jobs = await createLinkedInSource({ fetch: f.fetch, sleep: noSleep }).search({
      query: "business analyst",
      location: "India",
      remote: true,
    });
    expect(f.requests[0]?.searchParams.get("f_WT")).toBe("2");
    expect(jobs[0]?.workMode).toBe("remote");
  });

  test("omitting remote still searches every workplace type", async () => {
    const f = fakeSearch([savedCards]);
    await createLinkedInSource({ fetch: f.fetch, sleep: noSleep }).search({
      query: "x",
      location: LOCATION,
    });
    expect(f.requests).toHaveLength(1);
    expect(f.requests[0]?.searchParams.has("f_WT")).toBe(false);
  });
});

describe("query requires a value (required-query-value.test.ts)", () => {
  for (const query of ["", "   "]) {
    test(`query ${JSON.stringify(query)} is rejected before any request`, async () => {
      const f = fakeSearch([savedCards]);
      const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
      await expect(src.search({ query, location: LOCATION })).rejects.toThrow(/query/);
      expect(f.requests).toHaveLength(0);
    });
  }

  test("a blank location is rejected before any request (NO_LOCATION)", async () => {
    const f = fakeSearch([savedCards]);
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    await expect(src.search({ query: "x", location: "   " })).rejects.toThrow(/location/);
    expect(f.requests).toHaveLength(0);
  });

  test("a query is sent as keywords", async () => {
    const f = fakeSearch([savedCards]);
    await createLinkedInSource({ fetch: f.fetch, sleep: noSleep }).search({
      query: "data engineer",
      location: LOCATION,
    });
    expect(f.requests[0]?.searchParams.get("keywords")).toBe("data engineer");
  });

  test("buildSearchUrl without a query is a location-only search", () => {
    const url = new URL(buildSearchUrl({ location: LOCATION, jobage: 9999, page: 1 }));
    expect(url.searchParams.has("keywords")).toBe(false);
  });
});

describe("paging, polite delay and limits", () => {
  const page = (start: number, n: number) =>
    Array.from({ length: n }, (_, i) =>
      searchCard(String(100000 + start + i), `Job ${start + i}`),
    ).join("");

  test("pages by start=0,10,20 until maxPerQuery (25) is reached", async () => {
    const f = fakeSearch((u) => {
      const start = Number(u.searchParams.get("start"));
      return new Response(page(start, 10));
    });
    const waits: number[] = [];
    const src = createLinkedInSource({
      fetch: f.fetch,
      sleep: async (ms) => void waits.push(ms),
      random: () => 0.5,
    });
    const jobs = await src.search({ query: "ba", location: "Chennai, Tamil Nadu, India" });
    expect(f.requests.map((u) => u.searchParams.get("start"))).toEqual(["0", "10", "20"]);
    expect(jobs).toHaveLength(25);
    expect(new Set(jobs.map((j) => j.sourceJobId)).size).toBe(25);
    // 1–2 s between requests (default delayMs [1000, 2000]); none before the first.
    expect(waits).toEqual([1500, 1500]);
  });

  test("stops paging on a short page", async () => {
    const f = fakeSearch((u) => new Response(page(Number(u.searchParams.get("start")), 4)));
    const jobs = await createLinkedInSource({ fetch: f.fetch, sleep: noSleep }).search({
      query: "ba",
      location: "India",
    });
    expect(f.requests).toHaveLength(1);
    expect(jobs).toHaveLength(4);
  });

  test("delayMs is configurable", async () => {
    const f = fakeSearch([savedCards]);
    const waits: number[] = [];
    const src = createLinkedInSource({
      fetch: f.fetch,
      sleep: async (ms) => void waits.push(ms),
      delayMs: [10, 20],
      random: () => 0,
    });
    await src.search({ query: "a", location: "India" });
    await src.search({ query: "b", location: "India" });
    expect(waits).toEqual([10]);
  });

  test("at most 4 queries per run (spec decision 4); resetRun() restores the budget", async () => {
    const f = fakeSearch([savedCards]);
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    for (let i = 0; i < 4; i++) await src.search({ query: `q${i}`, location: "India" });
    const err = await src.search({ query: "q5", location: "India" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err).toMatchObject({ code: "budget_exceeded" });
    expect(f.requests).toHaveLength(4);
    src.resetRun();
    await expect(src.search({ query: "q6", location: "India" })).resolves.toHaveLength(2);
  });
});

describe("health (spec decision 4)", () => {
  test("ok with counts after a normal run", async () => {
    const f = fakeSearch([savedCards]);
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    expect((await src.health()).ok).toBe(true);
    await src.search({ query: "a", location: "India" });
    expect(await src.health()).toMatchObject({ ok: true });
    expect(src.stats()).toMatchObject({
      queries: 1,
      queriesWithCards: 1,
      totalCards: 2,
      blocked: false,
    });
  });

  for (const status of [999, 403, 429]) {
    test(`HTTP ${status} (after retries) → SourceError("blocked") and status blocked_in_cloud`, async () => {
      const f = fakeSearch(() => statusResponse(status));
      const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
      await expect(src.search({ query: "a", location: "India" })).rejects.toMatchObject({
        name: "SourceError",
        code: "blocked",
        status,
      });
      expect(await src.health()).toMatchObject({ ok: false, status: "blocked_in_cloud" });
      expect(src.stats().blocked).toBe(true);
    });
  }

  test("0 cards for every query is reported as no_results with the counts", async () => {
    const f = fakeSearch(["<html><body></body></html>"]);
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    await src.search({ query: "a", location: "India" });
    await src.search({ query: "b", location: "Chennai, Tamil Nadu, India" });
    expect(src.stats()).toMatchObject({ queries: 2, queriesWithCards: 0, totalCards: 0 });
    expect(await src.health()).toMatchObject({ ok: false, status: "no_results" });
  });

  test("one query with cards is enough to be healthy", async () => {
    let n = 0;
    const f = fakeSearch(() => new Response(n++ === 0 ? "" : savedCards));
    const src = createLinkedInSource({ fetch: f.fetch, sleep: noSleep });
    await src.search({ query: "a", location: "India" });
    await src.search({ query: "b", location: "India" });
    expect((await src.health()).ok).toBe(true);
  });
});
