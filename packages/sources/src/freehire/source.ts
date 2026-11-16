/*
 * Ported from community-portals `portals/global/freehire-search/cli/src/commands/search.ts`
 * and `commands/detail.ts` (https://github.com/ai-job-search-dev/community-portals).
 * MIT License, Copyright (c) 2026 Mads Lorentzen and the community-portals contributors.
 *
 * The CLI renderers are replaced by the JobSource contract. Facets used:
 * `countries` (default ["in"]), `posted_within_days`, `work_mode`.
 */

import {
  SourceError,
  type FetchLike,
  type JobSource,
  type RawJob,
  type SearchQuery,
  type SourceErrorCode,
  type SourceHealth,
} from "../index.js";
import {
  apiGet,
  asWorkMode,
  normalizeBaseUrl,
  normalizeSlug,
  parseWorkMode,
  realSleep,
  stripInvisible,
  toDetail,
  toResult,
  type ApiDeps,
  type FreehireJob,
} from "./helpers.js";

// The agent variant of the job search: same query, ranking and facets as the
// web's /jobs/search, but each hit carries the posting's full description
// instead of the index's truncated preview — one request per query, no N+1.
export const SEARCH_PATH = "/api/v1/agent/jobs/search";
// The web search: identical query surface, truncated previews only. Used when
// includeDescription is false.
export const LEAN_SEARCH_PATH = "/api/v1/jobs/search";

export type DescriptionFormat = "markdown" | "text" | "html";

export interface FreehireQueryOpts {
  query?: string;
  /** Days; 0 / ≥ 9999 means no recency filter (upstream convention). */
  jobage: number;
  page: number;
  limit: number;
  descriptionFormat: DescriptionFormat;
  includeDescription?: boolean;
  countries: string[];
  workMode?: string;
}

/** Upstream `buildQuery`, trimmed to the facets this source uses. */
export function buildQuery(opts: FreehireQueryOpts): URLSearchParams {
  const p = new URLSearchParams();
  if (opts.query) p.set("q", opts.query);
  p.set("limit", String(opts.limit));
  p.set("offset", String((opts.page - 1) * opts.limit));
  if (opts.includeDescription !== false) p.set("description_format", opts.descriptionFormat);
  if (opts.jobage > 0 && opts.jobage < 9999) p.set("posted_within_days", String(opts.jobage));
  if (opts.workMode) p.set("work_mode", opts.workMode);
  for (const c of opts.countries) p.append("countries", c);
  return p;
}

export interface FreehireSourceOptions {
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  /** Random delay range between consecutive requests, ms. Default [1000, 2000]. */
  delayMs?: [number, number];
  /** Results requested per query (the API `limit`). Default 25. */
  maxPerQuery?: number;
  /** ISO-3166 alpha-2 country facet values. Default ["in"]. */
  countries?: string[];
  /** How the agent search renders descriptions. Default "markdown" (upstream default). */
  descriptionFormat?: DescriptionFormat;
  /** false → lean web search without bodies (descriptions dropped). Default true. */
  includeDescription?: boolean;
  /** Self-hosted API base (upstream FREEHIRE_API_URL). Default https://freehire.me. */
  baseUrl?: string;
  random?: () => number;
  /**
   * Default true: measured 2026-11-16, freehire returned 825 India postings with
   * BA / Product / Business-Systems-Analyst titles in the last 7 days (spec bar: ≥ 5/week).
   */
  enabled?: boolean;
}

export interface FreehireRunStats {
  queries: number;
  queriesWithResults: number;
  totalResults: number;
  /** Sum of the API's meta.total (estimated matches) across queries. */
  totalMatches: number;
  requests: number;
  lastError?: { code: SourceErrorCode; message: string; status?: number };
}

export interface FreehireSource extends JobSource {
  id: "freehire";
  stats(): FreehireRunStats;
  resetRun(): void;
}

/** Map a freehire job (wire shape) onto the RawJob contract. */
export function freehireJobToRawJob(j: FreehireJob, includeDescription = true): RawJob {
  const r = toResult(j);
  const job: RawJob = {
    source: "freehire",
    sourceJobId: r.id,
    // The real posting URL (employer ATS / board); freehire's own page as fallback.
    url: r.url || `https://freehire.me/jobs/${r.id}`,
    title: r.title,
    company: r.company ?? "",
    raw: j,
  };
  if (r.location) job.location = r.location;
  const wm = asWorkMode(r.work_mode);
  if (wm) job.workMode = wm;
  if (r.date) job.postedAt = r.date;
  if (includeDescription && r.description) job.description = r.description;
  const e = j.enrichment ?? {};
  if (e.employment_type) job.employmentType = e.employment_type;
  if (e.salary_min != null || e.salary_max != null) {
    job.salary = {};
    if (e.salary_min != null) job.salary.min = e.salary_min;
    if (e.salary_max != null) job.salary.max = e.salary_max;
    if (e.salary_currency) job.salary.currency = e.salary_currency;
  }
  if (j.closed_at !== undefined) job.active = j.closed_at === null;
  return job;
}

export function createFreehireSource(opts: FreehireSourceOptions = {}): FreehireSource {
  const fetchImpl: FetchLike = opts.fetch ?? ((input, init) => fetch(input, init));
  const sleep = opts.sleep ?? realSleep;
  const random = opts.random ?? Math.random;
  const [delayMin, delayMax] = opts.delayMs ?? [1000, 2000];
  const maxPerQuery = opts.maxPerQuery ?? 25;
  const countries = opts.countries ?? ["in"];
  const descriptionFormat = opts.descriptionFormat ?? "markdown";
  const includeDescription = opts.includeDescription ?? true;
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const deps: ApiDeps = { fetch: fetchImpl, sleep, random, baseUrl };

  const fresh = (): FreehireRunStats => ({
    queries: 0,
    queriesWithResults: 0,
    totalResults: 0,
    totalMatches: 0,
    requests: 0,
  });
  let stats = fresh();

  async function politeGet<T>(path: string) {
    if (stats.requests > 0 && delayMax > 0) {
      await sleep(Math.round(delayMin + random() * Math.max(0, delayMax - delayMin)));
    }
    stats.requests++;
    try {
      return await apiGet<T>(path, deps);
    } catch (e) {
      if (e instanceof SourceError) {
        stats.lastError = { code: e.code, message: e.message };
        if (e.status !== undefined) stats.lastError.status = e.status;
      }
      throw e;
    }
  }

  async function search(q: SearchQuery): Promise<RawJob[]> {
    const limit = Math.max(0, Math.min(q.maxResults ?? maxPerQuery, maxPerQuery));
    stats.queries++;
    if (limit === 0) return [];
    const query = q.query.trim();
    const path = includeDescription ? SEARCH_PATH : LEAN_SEARCH_PATH;
    const params = buildQuery({
      query: query || undefined,
      jobage: q.postedWithinDays ?? 9999,
      page: 1,
      limit,
      descriptionFormat,
      includeDescription,
      countries,
      workMode: parseWorkMode(q.remote).value,
    });
    const env = await politeGet<FreehireJob[]>(`${path}?${params.toString()}`);
    // A 404 here is a missing endpoint, not a missing job: a freehire instance
    // older than the agent search surface answers that way, and reporting it as
    // an empty result set would hide the misconfiguration behind plausible output.
    if (!env) {
      const err = new SourceError(
        "bad_response",
        `${path} not found — this freehire instance predates the search endpoint`,
        404,
      );
      stats.lastError = { code: err.code, message: err.message, status: 404 };
      throw err;
    }
    if (!Array.isArray(env.data)) {
      throw new SourceError("bad_response", "freehire search: `data` is not an array");
    }
    // Strip after mapping, as upstream does: entity decoding can itself produce
    // invisible characters (e.g. &#xe0049; → a Unicode tag character).
    const jobs = env.data.map((j) => stripInvisible(freehireJobToRawJob(j, includeDescription)));
    if (jobs.length > 0) stats.queriesWithResults++;
    stats.totalResults += jobs.length;
    stats.totalMatches += env.meta?.total ?? jobs.length;
    return jobs;
  }

  async function detail(raw: RawJob): Promise<RawJob> {
    const slug = normalizeSlug(raw.sourceJobId ?? "", baseUrl) ?? normalizeSlug(raw.url, baseUrl);
    if (!slug) {
      throw new SourceError(
        "not_found",
        `freehire: could not parse a freehire slug from "${raw.sourceJobId ?? raw.url}"`,
      );
    }
    const env = await politeGet<FreehireJob>(`/api/v1/jobs/${encodeURIComponent(slug)}`);
    if (!env) throw new SourceError("not_found", `freehire: job ${slug} not found`, 404);
    const job = env.data;
    const d = toDetail(job);
    const out: RawJob = { ...raw, ...freehireJobToRawJob(job) };
    if (d.description) out.description = d.description;
    else delete out.description;
    return stripInvisible(out);
  }

  async function health(): Promise<SourceHealth> {
    if (stats.lastError) {
      const status = stats.lastError.code === "blocked" ? "blocked_in_cloud" : stats.lastError.code;
      return { ok: false, status, note: stats.lastError.message };
    }
    if (stats.queries > 0 && stats.queriesWithResults === 0) {
      return {
        ok: false,
        status: "no_results",
        note: `0 results for all ${stats.queries} queries this run`,
      };
    }
    if (stats.queries === 0) return { ok: true, note: "no requests made yet" };
    return {
      ok: true,
      note: `${stats.totalResults} results (${stats.totalMatches} matches) from ${stats.queries} queries`,
    };
  }

  return {
    id: "freehire",
    enabled: opts.enabled ?? true,
    search,
    detail,
    health,
    stats: () => ({ ...stats, ...(stats.lastError ? { lastError: { ...stats.lastError } } : {}) }),
    resetRun: () => {
      stats = fresh();
    },
  };
}
