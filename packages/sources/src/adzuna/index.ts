/**
 * Adzuna official API (https://developer.adzuna.com) — India is country code "in".
 * GET /v1/api/jobs/in/search/{page}?app_id&app_key&what&where&max_days_old&results_per_page&sort_by=date
 * Descriptions in search results are truncated (~500 chars); detail() follows the posting's redirect page.
 */
import type { FetchLike, JobSource, RawJob, SearchQuery } from "../index.js";
import { SourceError } from "../index.js";
import { fetchJson, isoDate, workModeOf } from "../util.js";

interface AdzunaResult {
  id: string;
  title: string;
  description?: string;
  created?: string;
  redirect_url: string;
  company?: { display_name?: string };
  location?: { display_name?: string; area?: string[] };
  contract_time?: string;
  contract_type?: string;
  salary_min?: number;
  salary_max?: number;
  salary_is_predicted?: string | number;
}

export interface AdzunaOptions {
  appId: string;
  appKey: string;
  country?: string;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

const strip = (s: string) => s.replace(/<\/?strong>/g, "").trim();

export function mapAdzuna(r: AdzunaResult): RawJob {
  const loc = r.location?.display_name;
  const predicted = String(r.salary_is_predicted ?? "0") === "1";
  return {
    source: "adzuna",
    sourceJobId: String(r.id),
    url: r.redirect_url,
    title: strip(r.title),
    company: r.company?.display_name?.trim() || "Unknown company",
    location: loc,
    workMode: workModeOf(r.title, loc, r.description),
    postedAt: isoDate(r.created),
    employmentType:
      [r.contract_time, r.contract_type].filter(Boolean).join(", ").replace(/_/g, "-") || undefined,
    description: r.description ? strip(r.description) : undefined,
    salary:
      !predicted && (r.salary_min || r.salary_max)
        ? { min: r.salary_min, max: r.salary_max, currency: "INR" }
        : undefined,
    raw: r,
  };
}

export function createAdzunaSource(opts: AdzunaOptions): JobSource {
  const country = opts.country ?? "in";
  const base = `https://api.adzuna.com/v1/api/jobs/${country}/search`;
  const call = (q: SearchQuery, page = 1) => {
    const p = new URLSearchParams({
      app_id: opts.appId,
      app_key: opts.appKey,
      what_phrase: q.query,
      results_per_page: String(Math.min(q.maxResults ?? 25, 50)),
      sort_by: "date",
      "content-type": "application/json",
    });
    const where = q.remote ? "" : q.location.split(",")[0]!.trim();
    if (where && where.toLowerCase() !== "india") p.set("where", where);
    if (q.remote) p.set("what_or", "remote work from home");
    if (q.postedWithinDays) p.set("max_days_old", String(q.postedWithinDays));
    return fetchJson<{ results: AdzunaResult[]; count?: number }>(`${base}/${page}?${p}`, {
      fetch: opts.fetch,
      sleep: opts.sleep,
    });
  };
  return {
    id: "adzuna",
    enabled: Boolean(opts.appId && opts.appKey),
    async search(q) {
      if (!opts.appId || !opts.appKey)
        throw new SourceError("auth", "ADZUNA_APP_ID / ADZUNA_APP_KEY are not set");
      const data = await call(q);
      if (!Array.isArray(data.results))
        throw new SourceError("bad_response", "Adzuna: results is not an array");
      return data.results.map(mapAdzuna);
    },
    async health() {
      if (!opts.appId || !opts.appKey)
        return { ok: false, status: "bad_credentials", note: "Adzuna keys not set" };
      try {
        await call({ query: "business analyst", location: "Chennai", maxResults: 1 });
        return { ok: true };
      } catch (e) {
        return {
          ok: false,
          status: (e as SourceError).code ?? "error",
          note: (e as Error).message,
        };
      }
    },
  };
}
