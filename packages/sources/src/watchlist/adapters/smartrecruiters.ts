import { SourceError } from "../../index.js";
import { getJson, validators } from "../http.js";
import type { AtsAdapter, Posting } from "../types.js";
import { countryName, isRecord, isoDate, locationHaystack, num, str } from "../util.js";

const PAGE = 100;

/**
 * SmartRecruiters Posting API (public, no auth).
 * List:   GET https://api.smartrecruiters.com/v1/companies/{company}/postings?limit=100&offset=N
 *         → { offset, limit, totalFound, content: [{ id, name, releasedDate, location: { city, region,
 *            country ("in"), remote, hybrid, fullLocation }, typeOfEmployment: { label } }] }  (no URL, no description)
 * Detail: GET .../postings/{id} → adds postingUrl + jobAd.sections.{companyDescription,jobDescription,
 *         qualifications,additionalInformation}.text (HTML). Fetched only for postings that pass the filter.
 * Caveats: an unknown company returns 200 with totalFound 0 (never 404), so a bad slug looks like an
 * empty board. Newest postings come first, so the page-1 ETag (If-None-Match → 304) changes whenever
 * anything is added. api.smartrecruiters.com/robots.txt disallows `*` (allows LinkedInBot on /v1/companies/)
 * even though this is the documented public job-board API — owner decides whether to enable it.
 */
export const smartrecruiters: AtsAdapter = {
  ats: "smartrecruiters",
  feedUrl: (slug) =>
    `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=${PAGE}`,
  boardUrl: (slug) => `https://careers.smartrecruiters.com/${encodeURIComponent(slug)}`,

  async fetchPostings(ctx) {
    const first = await getJson<unknown>(this.feedUrl(ctx.slug), ctx);
    if (first.notModified)
      return { postings: [], notModified: true, total: 0, ...validators(first) };
    const page1 = parsePage(first.data, ctx.slug);
    const items = [...page1.content];
    const total = page1.totalFound;
    for (let page = 1; page < ctx.maxPages && items.length < total; page++) {
      await ctx.sleep(1000);
      const url = `${this.feedUrl(ctx.slug)}&offset=${page * PAGE}`;
      const next = await getJson<unknown>(url, { ...ctx, conditional: {} });
      if (next.notModified) break;
      const parsed = parsePage(next.data, ctx.slug);
      if (!parsed.content.length) break;
      items.push(...parsed.content);
    }
    const postings = items.flatMap((j) => {
      const p = mapSmartRecruiters(j, ctx.company, ctx.slug);
      return p ? [p] : [];
    });
    return { postings, notModified: false, total, ...validators(first) };
  },

  async enrich(posting, ctx) {
    const id = isRecord(posting.job.raw) ? str(posting.job.raw.id) : undefined;
    if (!id) return posting;
    const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(ctx.slug)}/postings/${encodeURIComponent(id)}`;
    const res = await getJson<unknown>(url, { ...ctx, conditional: {} });
    if (res.notModified || !isRecord(res.data)) return posting;
    return { ...posting, job: applyDetail(posting.job, res.data) };
  },
};

function parsePage(data: unknown, slug: string): { content: unknown[]; totalFound: number } {
  if (!isRecord(data) || !Array.isArray(data.content)) {
    throw new SourceError("bad_response", `SmartRecruiters ${slug}: missing content[]`);
  }
  return { content: data.content, totalFound: num(data.totalFound) ?? data.content.length };
}

export function mapSmartRecruiters(j: unknown, company: string, slug: string): Posting | null {
  if (!isRecord(j)) return null;
  const id = str(j.id);
  const title = str(j.name);
  if (!id || !title) return null;
  const loc = isRecord(j.location) ? j.location : {};
  const city = str(loc.city);
  const region = str(loc.region);
  const country = countryName(str(loc.country));
  const remote = loc.remote === true;
  const workMode = remote ? "remote" : loc.hybrid === true ? "hybrid" : "onsite";
  const display = [city, region, country].filter(Boolean).join(", ") || undefined;
  const toe = isRecord(j.typeOfEmployment) ? str(j.typeOfEmployment.label) : undefined;
  return {
    job: {
      source: "watchlist",
      sourceJobId: `smartrecruiters:${slug}:${id}`,
      // Canonical public URL; the detail call replaces it with postingUrl (adds the title slug).
      url: `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`,
      title,
      company,
      location: display,
      workMode,
      postedAt: isoDate(j.releasedDate),
      employmentType: toe,
      active: true,
      raw: { ats: "smartrecruiters", board: slug, id, refNumber: str(j.refNumber) },
    },
    locationText: locationHaystack([
      city,
      region,
      country,
      str(loc.fullLocation),
      remote ? "remote" : undefined,
    ]),
    remote,
  };
}

const SECTION_ORDER = [
  "companyDescription",
  "jobDescription",
  "qualifications",
  "additionalInformation",
];

export function applyDetail<T extends Posting["job"]>(job: T, d: Record<string, unknown>): T {
  const sections = isRecord(d.jobAd) && isRecord(d.jobAd.sections) ? d.jobAd.sections : {};
  const html = SECTION_ORDER.flatMap((k) => {
    const s = sections[k];
    if (!isRecord(s)) return [];
    const text = str(s.text);
    if (!text) return [];
    const title = str(s.title);
    return [`${title ? `<h3>${title}</h3>` : ""}${text}`];
  }).join("\n");
  const postingUrl = str(d.postingUrl);
  return {
    ...job,
    ...(postingUrl ? { url: postingUrl } : {}),
    ...(html ? { description: html } : {}),
    ...(d.active === false ? { active: false } : {}),
  };
}
