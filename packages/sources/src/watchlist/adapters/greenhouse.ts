import { SourceError } from "../../index.js";
import { getJson, validators } from "../http.js";
import type { AtsAdapter, Posting } from "../types.js";
import {
  arr,
  decodeEntities,
  isRecord,
  isoDate,
  joinLocations,
  locationHaystack,
  str,
  workModeFromText,
} from "../util.js";

/**
 * Greenhouse Job Board API (public, no auth).
 * GET https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true
 * → { jobs: [{ id, title, absolute_url, location: { name }, offices: [{ name, location }],
 *      first_published, updated_at, content (HTML, entity-escaped), departments }], meta: { total } }
 * Unknown board → 404. Sends a weak ETag and honours If-None-Match (304).
 */
export const greenhouse: AtsAdapter = {
  ats: "greenhouse",
  feedUrl: (slug) =>
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
  boardUrl: (slug) => `https://job-boards.greenhouse.io/${encodeURIComponent(slug)}`,

  async fetchPostings(ctx) {
    const res = await getJson<unknown>(this.feedUrl(ctx.slug), ctx);
    if (res.notModified) return { postings: [], notModified: true, total: 0, ...validators(res) };
    if (!isRecord(res.data) || !Array.isArray(res.data.jobs)) {
      throw new SourceError("bad_response", `Greenhouse ${ctx.slug}: missing jobs[]`);
    }
    const postings = res.data.jobs.flatMap((j) => {
      const p = mapGreenhouse(j, ctx.company, ctx.slug);
      return p ? [p] : [];
    });
    return { postings, notModified: false, total: res.data.jobs.length, ...validators(res) };
  },
};

export function mapGreenhouse(j: unknown, company: string, slug: string): Posting | null {
  if (!isRecord(j)) return null;
  const id = str(j.id);
  const title = str(j.title);
  const url = str(j.absolute_url);
  if (!id || !title || !url) return null;

  const locName = isRecord(j.location) ? str(j.location.name) : undefined;
  const offices = arr(j.offices).filter(isRecord);
  const officeLocs = offices.map((o) => str(o.location) ?? str(o.name));
  const content = str(j.content);
  const mode = locName ? workModeFromText(locName) : undefined;

  return {
    job: {
      source: "watchlist",
      sourceJobId: `greenhouse:${slug}:${id}`,
      url,
      title,
      company,
      location: locName ?? joinLocations(officeLocs),
      ...(mode ? { workMode: mode } : {}),
      postedAt: isoDate(j.first_published) ?? isoDate(j.updated_at),
      description: content ? decodeEntities(content) : undefined,
      active: true,
      raw: {
        ats: "greenhouse",
        board: slug,
        id,
        departments: arr(j.departments)
          .filter(isRecord)
          .map((d) => str(d.name))
          .filter(Boolean),
      },
    },
    locationText: locationHaystack([locName, ...officeLocs]),
    remote: mode === "remote",
  };
}
