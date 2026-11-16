import { SourceError } from "../../index.js";
import { getJson, validators } from "../http.js";
import type { AtsAdapter, Posting } from "../types.js";
import { arr, isRecord, isoDate, joinLocations, locationHaystack, str } from "../util.js";

/**
 * Workable public widget API (no auth).
 * GET https://apply.workable.com/api/v1/widget/accounts/{account}?details=true
 * → { name, description, jobs: [{ shortcode, title, url ("https://apply.workable.com/j/{shortcode}"),
 *      employment_type, telecommuting, published_on (YYYY-MM-DD), city, state, country,
 *      locations: [{ city, region, country, countryCode }], description (HTML, only with details=true) }] }
 * Unknown account → 404 "Not Found". No ETag / Last-Modified, so conditional requests are a no-op
 * (we still send validators if we have any; Workable just answers 200).
 */
export const workable: AtsAdapter = {
  ats: "workable",
  feedUrl: (slug) =>
    `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`,
  boardUrl: (slug) => `https://apply.workable.com/${encodeURIComponent(slug)}/`,

  async fetchPostings(ctx) {
    const res = await getJson<unknown>(this.feedUrl(ctx.slug), ctx);
    if (res.notModified) return { postings: [], notModified: true, total: 0, ...validators(res) };
    if (!isRecord(res.data) || !Array.isArray(res.data.jobs)) {
      throw new SourceError("bad_response", `Workable ${ctx.slug}: missing jobs[]`);
    }
    const postings = res.data.jobs.flatMap((j) => {
      const p = mapWorkable(j, ctx.company, ctx.slug);
      return p ? [p] : [];
    });
    return { postings, notModified: false, total: res.data.jobs.length, ...validators(res) };
  },
};

export function mapWorkable(j: unknown, company: string, slug: string): Posting | null {
  if (!isRecord(j)) return null;
  const id = str(j.shortcode);
  const title = str(j.title);
  const url =
    str(j.url) ?? str(j.shortlink) ?? (id ? `https://apply.workable.com/j/${id}` : undefined);
  if (!id || !title || !url) return null;

  const locs = arr(j.locations).filter(isRecord);
  const locNames = locs.map((l) =>
    [str(l.city), str(l.region), str(l.country)].filter(Boolean).join(", "),
  );
  const primary = [str(j.city), str(j.state), str(j.country)].filter(Boolean).join(", ");
  const remote = j.telecommuting === true;

  return {
    job: {
      source: "watchlist",
      sourceJobId: `workable:${slug}:${id}`,
      url,
      title,
      company,
      location: joinLocations([primary || undefined, ...locNames.map((n) => n || undefined)]),
      ...(remote ? { workMode: "remote" as const } : {}),
      postedAt: isoDate(j.published_on) ?? isoDate(j.created_at),
      employmentType: str(j.employment_type),
      description: str(j.description),
      active: true,
      raw: { ats: "workable", board: slug, id, department: str(j.department) },
    },
    locationText: locationHaystack([primary, ...locNames, remote ? "remote" : undefined]),
    remote,
  };
}
