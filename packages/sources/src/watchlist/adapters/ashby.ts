import { SourceError } from "../../index.js";
import { getJson, validators } from "../http.js";
import type { AtsAdapter, Posting } from "../types.js";
import { arr, isRecord, isoDate, joinLocations, locationHaystack, num, str } from "../util.js";

/**
 * Ashby public Job Posting API (no auth).
 * GET https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true
 * → { apiVersion, jobs: [{ id, title, location, secondaryLocations: [{ location, address }],
 *      address: { postalAddress: { addressCountry } }, isRemote, workplaceType ("OnSite"|"Hybrid"|"Remote"),
 *      employmentType ("FullTime"|...), publishedAt, isListed, jobUrl, descriptionHtml,
 *      compensation?: { summaryComponents: [{ compensationType, currencyCode, minValue, maxValue }] } }] }
 * Unknown board → 404 "Not Found". Strong-ish weak ETag; If-None-Match → 304.
 */
export const ashby: AtsAdapter = {
  ats: "ashby",
  feedUrl: (slug) =>
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
  boardUrl: (slug) => `https://jobs.ashbyhq.com/${encodeURIComponent(slug)}`,

  async fetchPostings(ctx) {
    const res = await getJson<unknown>(this.feedUrl(ctx.slug), ctx);
    if (res.notModified) return { postings: [], notModified: true, total: 0, ...validators(res) };
    if (!isRecord(res.data) || !Array.isArray(res.data.jobs)) {
      throw new SourceError("bad_response", `Ashby ${ctx.slug}: missing jobs[]`);
    }
    const listed = res.data.jobs.filter((j) => !isRecord(j) || j.isListed !== false);
    const postings = listed.flatMap((j) => {
      const p = mapAshby(j, ctx.company, ctx.slug);
      return p ? [p] : [];
    });
    return { postings, notModified: false, total: listed.length, ...validators(res) };
  },
};

const EMPLOYMENT: Record<string, string> = {
  FullTime: "Full-time",
  PartTime: "Part-time",
  Intern: "Internship",
  Contract: "Contract",
  Temporary: "Temporary",
};

function country(addr: unknown): string | undefined {
  if (!isRecord(addr) || !isRecord(addr.postalAddress)) return undefined;
  return str(addr.postalAddress.addressCountry);
}

export function mapAshby(j: unknown, company: string, slug: string): Posting | null {
  if (!isRecord(j)) return null;
  const id = str(j.id);
  const title = str(j.title);
  const url = str(j.jobUrl) ?? (id ? `https://jobs.ashbyhq.com/${slug}/${id}` : undefined);
  if (!id || !title || !url) return null;

  const primary = str(j.location);
  const secondary = arr(j.secondaryLocations).filter(isRecord);
  const secondaryNames = secondary.map((s) => str(s.location));
  const countries = [country(j.address), ...secondary.map((s) => country(s.address))];
  const wt = str(j.workplaceType)?.toLowerCase();
  const workMode =
    wt === "remote"
      ? "remote"
      : wt === "hybrid"
        ? "hybrid"
        : wt === "onsite"
          ? "onsite"
          : undefined;
  const remote = workMode === "remote" || (workMode === undefined && j.isRemote === true);

  let salary: { min?: number; max?: number; currency?: string } | undefined;
  const comp = isRecord(j.compensation) ? j.compensation : undefined;
  const salaryComp = arr(comp?.summaryComponents)
    .filter(isRecord)
    .find((c) => c.compensationType === "Salary");
  if (
    salaryComp &&
    (num(salaryComp.minValue) !== undefined || num(salaryComp.maxValue) !== undefined)
  ) {
    salary = {
      ...(num(salaryComp.minValue) !== undefined ? { min: num(salaryComp.minValue) } : {}),
      ...(num(salaryComp.maxValue) !== undefined ? { max: num(salaryComp.maxValue) } : {}),
      ...(str(salaryComp.currencyCode) ? { currency: str(salaryComp.currencyCode) } : {}),
    };
  }

  const empl = str(j.employmentType);
  const mode = workMode ?? (remote ? "remote" : undefined);
  return {
    job: {
      source: "watchlist",
      sourceJobId: `ashby:${slug}:${id}`,
      url,
      title,
      company,
      location: joinLocations([primary, ...secondaryNames]),
      ...(mode ? { workMode: mode } : {}),
      postedAt: isoDate(j.publishedAt),
      employmentType: empl ? (EMPLOYMENT[empl] ?? empl) : undefined,
      description: str(j.descriptionHtml),
      ...(salary ? { salary } : {}),
      active: true,
      raw: { ats: "ashby", board: slug, id, department: str(j.department), team: str(j.team) },
    },
    locationText: locationHaystack([
      primary,
      ...secondaryNames,
      ...countries,
      remote ? "remote" : undefined,
    ]),
    remote,
  };
}
