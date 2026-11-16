import { describe, expect, it } from "vitest";
import { pollCompany } from "./poll.js";
import { fakeFetch, fixture, noSleep } from "./test-helpers.js";
import type { WatchlistFilter } from "./types.js";

const ALL: WatchlistFilter = { titleKeywords: [], locations: [] };

describe("greenhouse mapping (recorded: fourkites)", () => {
  it("maps postings to RawJob with decoded HTML, dates, work mode", async () => {
    const { fetch, calls } = fakeFetch([
      {
        match: "boards-api.greenhouse.io/v1/boards/fourkites/jobs",
        body: fixture("greenhouse-fourkites.json"),
      },
    ]);
    const r = await pollCompany(
      { company: "FourKites", ats: "greenhouse", boardSlug: "fourkites" },
      ALL,
      { fetch, sleep: noSleep },
    );
    expect(calls[0]!.url).toBe(
      "https://boards-api.greenhouse.io/v1/boards/fourkites/jobs?content=true",
    );
    expect(r.total).toBe(3);
    expect(r.notModified).toBe(false);
    const apm = r.jobs.find((j) => j.sourceJobId === "greenhouse:fourkites:8225854")!;
    expect(apm).toMatchObject({
      source: "watchlist",
      url: "https://job-boards.greenhouse.io/fourkites/jobs/8225854",
      title: "Associate Product Manager / Product Manager — Over-the-Road Visibility",
      company: "FourKites",
      location: "Chennai or Remote, India",
      workMode: "remote",
      postedAt: "2026-09-29",
      active: true,
    });
    expect(apm.description).toMatch(/^<p><em>At FourKites/);
    const intern = r.jobs.find((j) => j.sourceJobId === "greenhouse:fourkites:8370603")!;
    expect(intern.workMode).toBeUndefined();
    expect(intern.description).toContain('<span style="font-weight: 400;"');
  });
});

describe("lever mapping (recorded: valgenesis)", () => {
  it("maps hostedUrl, epoch createdAt, workplaceType, commitment, all locations", async () => {
    const { fetch, calls } = fakeFetch([
      { match: "api.lever.co/v0/postings/valgenesis", body: fixture("lever-valgenesis.json") },
    ]);
    const r = await pollCompany(
      { company: "ValGenesis", ats: "lever", boardSlug: "valgenesis" },
      ALL,
      { fetch, sleep: noSleep },
    );
    expect(calls[0]!.url).toBe("https://api.lever.co/v0/postings/valgenesis?mode=json");
    expect(r.total).toBe(3);
    const swe = r.jobs.find((j) => j.title === "Calling all Software Engineers!")!;
    expect(swe).toMatchObject({
      sourceJobId: "lever:valgenesis:f2d220b5-abc4-4dc7-b00c-c6b657768739",
      url: "https://jobs.lever.co/valgenesis/f2d220b5-abc4-4dc7-b00c-c6b657768739",
      company: "ValGenesis",
      location: "Chennai; Hyderabad; Bengaluru",
      workMode: "onsite",
      postedAt: "2025-07-07",
      employmentType: "Full-Time",
    });
    expect(swe.description).toContain("About ValGenesis");
    expect(r.jobs.find((j) => j.title === "Senior Project Lead")!.workMode).toBe("hybrid");
  });
});

describe("ashby mapping (recorded: certifyos)", () => {
  it("maps jobUrl, workplaceType, employment type and salary", async () => {
    const { fetch, calls } = fakeFetch([
      {
        match: "api.ashbyhq.com/posting-api/job-board/certifyos",
        body: fixture("ashby-certifyos.json"),
      },
    ]);
    const r = await pollCompany(
      { company: "CertifyOS", ats: "ashby", boardSlug: "certifyos" },
      ALL,
      { fetch, sleep: noSleep },
    );
    expect(calls[0]!.url).toBe(
      "https://api.ashbyhq.com/posting-api/job-board/certifyos?includeCompensation=true",
    );
    expect(r.total).toBe(3);
    const us = r.jobs.find((j) => j.title === "Operations Analyst, Credentialing")!;
    expect(us).toMatchObject({
      sourceJobId: "ashby:certifyos:80edfae8-3832-416a-9a07-df13a0691a49",
      url: "https://jobs.ashbyhq.com/certifyos/80edfae8-3832-416a-9a07-df13a0691a49",
      location: "Remote US",
      workMode: "remote",
      postedAt: "2026-09-01",
      employmentType: "Full-time",
      salary: { min: 40000, max: 45000, currency: "USD" },
    });
    expect(us.description).toBeTruthy();
    expect(r.jobs.find((j) => j.title === "Data Analyst")!.salary).toBeUndefined();
  });
});

describe("smartrecruiters mapping (recorded: Freshworks)", () => {
  it("maps list items and enriches filtered ones with the detail endpoint", async () => {
    const { fetch, calls } = fakeFetch([
      {
        match: "/companies/Freshworks/postings/744000141842029",
        body: fixture("smartrecruiters-freshworks-detail.json"),
      },
      {
        match: "/companies/Freshworks/postings?limit=100",
        body: fixture("smartrecruiters-freshworks-list.json"),
      },
    ]);
    const r = await pollCompany(
      { company: "Freshworks", ats: "smartrecruiters", boardSlug: "Freshworks" },
      { titleKeywords: ["business systems"], locations: ["chennai"] },
      { fetch, sleep: noSleep },
    );
    expect(r.total).toBe(4);
    expect(r.jobs).toHaveLength(1);
    expect(r.jobs[0]).toMatchObject({
      sourceJobId: "smartrecruiters:Freshworks:744000141842029",
      url: "https://jobs.smartrecruiters.com/Freshworks/744000141842029-lead-business-systems-services",
      title: "Lead - Business Systems Services",
      company: "Freshworks",
      location: "Chennai, India",
      workMode: "onsite",
      postedAt: "2026-08-06",
      employmentType: "Full-time",
    });
    expect(r.jobs[0]!.description).toContain("<h3>Job Description</h3>");
    // list + exactly one detail call (only for the matching posting)
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.smartrecruiters.com/v1/companies/Freshworks/postings?limit=100",
      "https://api.smartrecruiters.com/v1/companies/Freshworks/postings/744000141842029",
    ]);
  });

  it("derives hybrid/remote and keeps the list URL when detail fails", async () => {
    const { fetch } = fakeFetch([
      { match: /postings\/\d+/, status: 500 },
      { match: "postings?limit=100", body: fixture("smartrecruiters-freshworks-list.json") },
    ]);
    const r = await pollCompany(
      { company: "Freshworks", ats: "smartrecruiters", boardSlug: "Freshworks" },
      ALL,
      { fetch, sleep: noSleep, maxDetails: 2 },
    );
    expect(r.jobs).toHaveLength(4);
    const byTitle = Object.fromEntries(r.jobs.map((j) => [j.title, j]));
    expect(byTitle["Senior Staff Engineer - Systems"]!.workMode).toBe("hybrid");
    expect(byTitle["Lead - Solution Engineer"]!.workMode).toBe("remote");
    expect(byTitle["Lead - Account Executive"]!.url).toBe(
      "https://jobs.smartrecruiters.com/Freshworks/744000161457579",
    );
  });

  it("paginates by offset up to totalFound", async () => {
    const page = (ids: string[], total: number) =>
      JSON.stringify({
        offset: 0,
        limit: 100,
        totalFound: total,
        content: ids.map((id) => ({
          id,
          name: `Job ${id}`,
          location: { city: "Chennai", country: "in" },
        })),
      });
    const first = Array.from({ length: 100 }, (_, i) => String(i));
    const { fetch, calls } = fakeFetch([
      { match: "offset=100", body: page(["100", "101"], 102) },
      { match: "postings?limit=100", body: page(first, 102) },
    ]);
    const r = await pollCompany(
      { company: "Acme", ats: "smartrecruiters", boardSlug: "Acme" },
      { titleKeywords: ["nomatch"], locations: [] },
      { fetch, sleep: noSleep },
    );
    expect(r.total).toBe(102);
    expect(calls).toHaveLength(2);
  });
});

describe("workable mapping (recorded: huggingface)", () => {
  it("maps shortcode URL, published_on, telecommuting", async () => {
    const { fetch, calls } = fakeFetch([
      {
        match: "apply.workable.com/api/v1/widget/accounts/huggingface",
        body: fixture("workable-huggingface.json"),
      },
    ]);
    const r = await pollCompany(
      { company: "Hugging Face", ats: "workable", boardSlug: "huggingface" },
      ALL,
      { fetch, sleep: noSleep },
    );
    expect(calls[0]!.url).toBe(
      "https://apply.workable.com/api/v1/widget/accounts/huggingface?details=true",
    );
    expect(r.total).toBe(2);
    expect(r.jobs[0]).toMatchObject({
      sourceJobId: "workable:huggingface:81B46579FE",
      url: "https://apply.workable.com/j/81B46579FE",
      title: "Open-Source Machine Learning Engineer - EMEA Remote",
      company: "Hugging Face",
      location: "Paris, Île-de-France, France",
      workMode: "remote",
      postedAt: "2026-05-29",
      employmentType: "Full-time",
    });
    expect(r.jobs[0]!.description).toContain("Hugging Face");
  });
});
