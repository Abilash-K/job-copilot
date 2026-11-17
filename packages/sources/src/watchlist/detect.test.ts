import { describe, expect, it } from "vitest";
import { detectAts, findAtsReferences } from "./detect.js";
import type { FetchLike } from "../index.js";
import { fakeFetch, fixture, noSleep } from "./test-helpers.js";

describe("findAtsReferences: URL patterns", () => {
  it.each([
    ["https://boards.greenhouse.io/fourkites", "greenhouse", "fourkites"],
    ["https://job-boards.greenhouse.io/fourkites/jobs/8225854", "greenhouse", "fourkites"],
    ["job-boards.eu.greenhouse.io/acme", "greenhouse", "acme"],
    ["https://boards.greenhouse.io/embed/job_board?for=toast&b=https://x", "greenhouse", "toast"],
    ["https://boards-api.greenhouse.io/v1/boards/stripe/jobs", "greenhouse", "stripe"],
    ["https://jobs.lever.co/valgenesis/f2d220b5-abc4", "lever", "valgenesis"],
    ["https://api.lever.co/v0/postings/cred?mode=json", "lever", "cred"],
    ["https://jobs.ashbyhq.com/certifyos", "ashby", "certifyos"],
    ["https://api.ashbyhq.com/posting-api/job-board/sarvam", "ashby", "sarvam"],
    ["https://careers.smartrecruiters.com/Freshworks/pd", "smartrecruiters", "Freshworks"],
    [
      "https://jobs.smartrecruiters.com/Freshworks/744000141842029-lead",
      "smartrecruiters",
      "Freshworks",
    ],
    ["https://apply.workable.com/huggingface/", "workable", "huggingface"],
    ["https://apply.workable.com/huggingface/j/81B46579FE/", "workable", "huggingface"],
    ["https://acme-labs.workable.com", "workable", "acme-labs"],
  ] as const)("%s → %s/%s", (url, ats, slug) => {
    expect(findAtsReferences(url)[0]).toEqual({ ats, boardSlug: slug });
  });

  it("ignores non-board workable/smartrecruiters hosts and paths", () => {
    expect(findAtsReferences("https://www.workable.com/pricing")).toEqual([]);
    expect(findAtsReferences("https://apply.workable.com/j/81B46579FE")).toEqual([]);
    expect(findAtsReferences("https://example.com/careers")).toEqual([]);
  });

  it("finds embedded references inside HTML (JSON-escaped slashes, &amp;)", () => {
    const html = `
      <div id="grnhse_app"></div>
      <script src="https://boards.greenhouse.io/embed/job_board/js?for=acmeco"></script>
      <iframe src="https:\\/\\/jobs.ashbyhq.com\\/acme-ashby\\/embed?version=2"></iframe>
      <a href="https://jobs.lever.co/acme?team=Eng&amp;location=Chennai">Jobs</a>`;
    expect(findAtsReferences(html)).toEqual([
      { ats: "greenhouse", boardSlug: "acmeco" },
      { ats: "lever", boardSlug: "acme" },
      { ats: "ashby", boardSlug: "acme-ashby" },
    ]);
  });
});

describe("detectAts", () => {
  it("direct ATS URL: confirms with one feed request, no page fetch", async () => {
    const { fetch, calls } = fakeFetch([
      { match: "api.lever.co/v0/postings/valgenesis", body: fixture("lever-valgenesis.json") },
    ]);
    const r = await detectAts("https://jobs.lever.co/valgenesis", { fetch, sleep: noSleep });
    expect(r).toEqual({ ats: "lever", boardSlug: "valgenesis" });
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.lever.co/v0/postings/valgenesis?mode=json",
    ]);
  });

  it("company careers page: fetches it once, finds the embedded ATS link (recorded: Freshworks)", async () => {
    const { fetch, calls } = fakeFetch([
      { match: "www.freshworks.com/company/careers", body: fixture("careers-freshworks.html") },
      {
        match: "api.smartrecruiters.com/v1/companies/Freshworks/postings",
        body: fixture("smartrecruiters-freshworks-list.json"),
      },
    ]);
    const r = await detectAts("https://www.freshworks.com/company/careers/", {
      fetch,
      sleep: noSleep,
    });
    expect(r).toEqual({ ats: "smartrecruiters", boardSlug: "Freshworks" });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.headers["accept"]).toContain("text/html");
  });

  it("greenhouse embed on a company page", async () => {
    const page = `<html><body><div id="grnhse_app"></div>
      <script src="https://boards.greenhouse.io/embed/job_board/js?for=fourkites"></script></body></html>`;
    const { fetch } = fakeFetch([
      { match: "example.com/careers", body: page },
      {
        match: "boards-api.greenhouse.io/v1/boards/fourkites",
        body: fixture("greenhouse-fourkites.json"),
      },
    ]);
    expect(await detectAts("example.com/careers", { fetch, sleep: noSleep })).toEqual({
      ats: "greenhouse",
      boardSlug: "fourkites",
    });
  });

  it("returns null when the slug's feed 404s, or SmartRecruiters is empty", async () => {
    const gh = fakeFetch([{ match: /./, status: 404, body: '{"status":404}' }]);
    expect(
      await detectAts("https://boards.greenhouse.io/nope", { fetch: gh.fetch, sleep: noSleep }),
    ).toBeNull();
    const sr = fakeFetch([
      { match: /./, body: '{"offset":0,"limit":100,"totalFound":0,"content":[]}' },
    ]);
    expect(
      await detectAts("https://careers.smartrecruiters.com/Nope", {
        fetch: sr.fetch,
        sleep: noSleep,
      }),
    ).toBeNull();
  });

  it("falls through to the next candidate when the first does not confirm", async () => {
    const page = `<a href="https://jobs.lever.co/old-board">old</a>
      <a href="https://jobs.ashbyhq.com/certifyos">new</a>`;
    const { fetch } = fakeFetch([
      { match: "example.com", body: page },
      { match: "api.lever.co", status: 404 },
      { match: "api.ashbyhq.com", body: fixture("ashby-certifyos.json") },
    ]);
    expect(await detectAts("https://example.com/jobs", { fetch, sleep: noSleep })).toEqual({
      ats: "ashby",
      boardSlug: "certifyos",
    });
  });

  it("returns null for pages without ATS references or unreachable pages", async () => {
    const none = fakeFetch([{ match: /./, body: "<html>We use Workday</html>" }]);
    expect(
      await detectAts("https://example.com/careers", { fetch: none.fetch, sleep: noSleep }),
    ).toBeNull();
    const down = fakeFetch([{ match: /./, status: 500 }]);
    expect(
      await detectAts("https://example.com/careers", { fetch: down.fetch, sleep: noSleep }),
    ).toBeNull();
    expect(await detectAts("", { fetch: down.fetch })).toBeNull();
  });

  it("a board whose feed only times out is returned as unconfirmed (slow Lever API), a 404 is not", async () => {
    const timeout: FetchLike = async () => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    };
    expect(
      await detectAts("https://jobs.lever.co/valgenesis", { fetch: timeout, sleep: noSleep }),
    ).toEqual({ ats: "lever", boardSlug: "valgenesis", unconfirmed: true });
    const { fetch } = fakeFetch([{ match: "api.lever.co", status: 404, body: "{}" }]);
    expect(await detectAts("https://jobs.lever.co/nope", { fetch, sleep: noSleep })).toBeNull();
  });
});
