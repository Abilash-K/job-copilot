import { SourceError } from "../../index.js";
import { getJson, validators } from "../http.js";
import type { AtsAdapter, Posting } from "../types.js";
import {
  arr,
  countryName,
  isRecord,
  isoDate,
  joinLocations,
  locationHaystack,
  num,
  str,
} from "../util.js";

/**
 * Lever Postings API (public, no auth; global instance only — EU accounts live on api.eu.lever.co).
 * GET https://api.lever.co/v0/postings/{company}?mode=json
 * → [{ id, text, hostedUrl, createdAt (epoch ms), country ("IN"), workplaceType
 *      ("onsite"|"hybrid"|"remote"|"unspecified"), categories: { location, allLocations[], commitment },
 *      description (HTML = opening + body), lists: [{ text, content }], additional, salaryRange? }]
 * Unknown company → 404 {"ok":false,"error":"Document not found"}. ETag + If-None-Match → 304.
 */
export const lever: AtsAdapter = {
  ats: "lever",
  feedUrl: (slug) => `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  boardUrl: (slug) => `https://jobs.lever.co/${encodeURIComponent(slug)}`,

  async fetchPostings(ctx) {
    const res = await getJson<unknown>(this.feedUrl(ctx.slug), ctx);
    if (res.notModified) return { postings: [], notModified: true, total: 0, ...validators(res) };
    if (!Array.isArray(res.data)) {
      throw new SourceError("bad_response", `Lever ${ctx.slug}: expected an array of postings`);
    }
    const postings = res.data.flatMap((j) => {
      const p = mapLever(j, ctx.company, ctx.slug);
      return p ? [p] : [];
    });
    return { postings, notModified: false, total: res.data.length, ...validators(res) };
  },
};

export function mapLever(j: unknown, company: string, slug: string): Posting | null {
  if (!isRecord(j)) return null;
  const id = str(j.id);
  const title = str(j.text);
  const url = str(j.hostedUrl);
  if (!id || !title || !url) return null;

  const cat = isRecord(j.categories) ? j.categories : {};
  const primary = str(cat.location);
  const all = arr(cat.allLocations).map(str);
  const country = countryName(str(j.country));
  const wt = str(j.workplaceType)?.toLowerCase();
  const workMode = wt === "remote" || wt === "hybrid" || wt === "onsite" ? wt : undefined;

  const parts: string[] = [];
  const desc = str(j.description);
  if (desc) parts.push(desc);
  for (const l of arr(j.lists).filter(isRecord)) {
    const head = str(l.text);
    const body = str(l.content);
    if (head || body)
      parts.push(`${head ? `<h3>${head}</h3>` : ""}${body ? `<ul>${body}</ul>` : ""}`);
  }
  const additional = str(j.additional);
  if (additional) parts.push(additional);

  const sr = isRecord(j.salaryRange) ? j.salaryRange : undefined;
  const salary =
    sr && (num(sr.min) !== undefined || num(sr.max) !== undefined)
      ? {
          ...(num(sr.min) !== undefined ? { min: num(sr.min) } : {}),
          ...(num(sr.max) !== undefined ? { max: num(sr.max) } : {}),
          ...(str(sr.currency) ? { currency: str(sr.currency) } : {}),
        }
      : undefined;

  return {
    job: {
      source: "watchlist",
      sourceJobId: `lever:${slug}:${id}`,
      url,
      title,
      company,
      location: joinLocations([primary, ...all]),
      ...(workMode ? { workMode } : {}),
      postedAt: isoDate(num(j.createdAt)),
      employmentType: str(cat.commitment),
      description: parts.length ? parts.join("\n") : undefined,
      ...(salary ? { salary } : {}),
      active: true,
      raw: { ats: "lever", board: slug, id, team: str(cat.team), department: str(cat.department) },
    },
    locationText: locationHaystack([
      primary,
      ...all,
      country,
      wt === "remote" ? "remote" : undefined,
    ]),
    remote: workMode === "remote",
  };
}
