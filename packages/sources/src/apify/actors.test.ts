/**
 * Real (trimmed) items from the Nov 2026 actor trials (docs/apify-actor-report.md).
 * Guards that mapApifyItem keeps understanding each chosen actor's output shape.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapApifyItem, type ApifySite } from "./index.js";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`./__fixtures__/${name}.json`, import.meta.url), "utf8"),
  ) as Record<string, unknown>;

const cases: {
  site: ApifySite;
  file: string;
  expected: Record<string, unknown>;
  description: boolean;
}[] = [
  {
    site: "naukri",
    file: "naukri-blackfalcondata",
    expected: {
      sourceJobId: "161126024552",
      url: "https://www.naukri.com/job-listings-business-analyst-allblue-technologies-chennai-3-to-5-years-161126024552",
      title: "Business Analyst",
      company: "Allblue Technologies",
      location: "Chennai",
      postedAt: "2026-11-16",
    },
    description: true,
  },
  {
    site: "naukri",
    file: "naukri-valig",
    expected: {
      sourceJobId: "161126024552",
      title: "Business Analyst",
      company: "Allblue Technologies",
      location: "Chennai",
      postedAt: "2026-11-16",
      employmentType: "Full Time, Permanent",
    },
    description: true,
  },
  {
    site: "indeed",
    file: "indeed-valig",
    expected: {
      sourceJobId: "c8dbcc666d79bb25",
      url: "https://in.indeed.com/viewjob?jk=c8dbcc666d79bb25",
      title: "Business Analyst Fresher",
      company: "Valiant Systems",
      location: "India",
      postedAt: "2026-11-16",
    },
    description: true,
  },
  {
    site: "wellfound",
    file: "wellfound-blackfalcondata",
    expected: {
      sourceJobId: "5035144",
      url: "https://wellfound.com/jobs/5035144-product-manager",
      title: "Product Manager",
      company: "8th Element Digital",
      location: "Hyderabad",
      postedAt: "2026-11-11",
      workMode: "onsite",
    },
    description: true,
  },
  {
    site: "wellfound",
    file: "wellfound-clearpath",
    expected: {
      sourceJobId: "4903422",
      url: "https://wellfound.com/company/vagmine-tech-it-pty/jobs/business-analyst",
      title: "Business Analyst",
      company: "Vagmine Tech IT Pty",
      location: "India, Mumbai",
      postedAt: "2026-10-29",
    },
    description: true,
  },
];

describe("apify actors: real output fixtures map to RawJob", () => {
  it.each(cases)("$file", ({ site, file, expected, description }) => {
    const job = mapApifyItem(site, fixture(file));
    expect(job).toMatchObject({ source: `apify-${site}`, ...expected });
    expect(() => new URL(job.url)).not.toThrow();
    expect(job.postedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    if (description) expect(job.description?.length ?? 0).toBeGreaterThan(50);
  });
});
