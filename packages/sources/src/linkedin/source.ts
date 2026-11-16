/*
 * Ported from community-portals `portals/global/linkedin-search/cli/src/commands/search.ts`
 * and `commands/detail.ts` (https://github.com/ai-job-search-dev/community-portals).
 * MIT License, Copyright (c) 2026 Mads Lorentzen and the community-portals contributors.
 *
 * The CLI renderers (table/plain/JSON on stdout) are replaced by the JobSource
 * contract: search() returns RawJob[], detail() enriches one RawJob, and health()
 * reports the blocked / zero-card state the runner needs for spec decision 4.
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
  DETAIL_URL,
  SEARCH_URL,
  htmlFetch,
  jobageToTPR,
  minutesToTPR,
  parseJobCards,
  parseJobDetail,
  realSleep,
  stripInvisible,
  workTypeFlag,
  type HttpDeps,
  type JobCard,
} from "./helpers.js";

/** Guest search pages hold 10 cards; `start` advances in steps of 10 (upstream buildUrl). */
export const PAGE_SIZE = 10;

export interface SearchUrlOpts {
  query?: string;
  location: string;
  jobage: number;
  jobageMinutes?: number;
  remote?: string; // "remote" | "hybrid" | "onsite"
  page: number;
}

/** Upstream `buildUrl` from commands/search.ts, verbatim. */
export function buildSearchUrl(opts: SearchUrlOpts): string {
  const params = new URLSearchParams();
  if (opts.query) params.set("keywords", opts.query);
  if (opts.location) params.set("location", opts.location);
  const tpr =
    opts.jobageMinutes !== undefined ? minutesToTPR(opts.jobageMinutes) : jobageToTPR(opts.jobage);
  if (tpr) params.set("f_TPR", tpr);
  const wt = workTypeFlag(opts.remote);
  if (wt) params.set("f_WT", wt);
  params.set("start", String((opts.page - 1) * PAGE_SIZE));
  return `${SEARCH_URL}?${params.toString()}`;
}

const LINKEDIN_HOST = /(^|\.)linkedin\.com$/i;

/**
 * Accept a raw job ID, a job URN, a LinkedIn job-view URL (any linkedin.com
 * host, with or without scheme), or a bare title slug ending in the ID.
 *
 * A URL on any other host is rejected. The previous pattern took the first
 * 6+-digit path segment from ANY URL, so a Greenhouse or Lever apply link -
 * the kind a posting's own page hands out - fetched whatever LinkedIn
 * posting happened to carry that number. Host and path are read through real
 * URL parsing, so look-alike hosts (linkedin.com.evil.io) and userinfo tricks
 * (linkedin.com@evil.io) fall on the reject side too.
 */
export function normalizeId(input: string): string | null {
  const trimmed = input.trim();
  const urn = trimmed.match(/^urn:li:jobPosting:(\d+)$/);
  if (urn?.[1]) return urn[1];
  if (/^\d{6,}$/.test(trimmed)) return trimmed;

  const hasScheme = /^https?:\/\//i.test(trimmed);
  if (hasScheme || /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(hasScheme ? trimmed : `https://${trimmed}`);
    } catch {
      return null;
    }
    if (!LINKEDIN_HOST.test(parsed.hostname)) return null;
    const path = parsed.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d{6,})\/?$/);
    return path?.[1] ?? null;
  }

  // A scheme- and slash-free slug such as "software-engineer-1234567890".
  const slug = trimmed.match(/^[a-z0-9-]*-(\d{6,})$/i);
  return slug?.[1] ?? null;
}

export const canonicalJobUrl = (id: string): string => `https://www.linkedin.com/jobs/view/${id}`;

function contractDate(value: string | null | undefined): string | undefined {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value ?? "");
  return m?.[1];
}

/** Map a parsed card onto the RawJob contract. */
export function cardToRawJob(card: JobCard, workMode?: RawJob["workMode"]): RawJob {
  const job: RawJob = {
    source: "linkedin",
    sourceJobId: card.id,
    url: canonicalJobUrl(card.id),
    title: card.title,
    company: card.company ?? "",
    raw: card,
  };
  if (card.location) job.location = card.location;
  const postedAt = contractDate(card.date);
  if (postedAt) job.postedAt = postedAt;
  if (workMode) job.workMode = workMode;
  return job;
}

export interface LinkedInSourceOptions {
  fetch?: FetchLike;
  /** Injected so tests run instantly; used for both retry backoff and the polite delay. */
  sleep?: (ms: number) => Promise<void>;
  /** Random delay range between consecutive requests, ms. Default [1000, 2000] (spec: 1–2 s). */
  delayMs?: [number, number];
  /** Results kept per query. Default 25 (spec: ≤ 4 queries × 25 results). */
  maxPerQuery?: number;
  /** search() calls allowed per source instance (= per run). Default 4. */
  maxQueriesPerRun?: number;
  /** Jitter / delay randomness in [0, 1). Default Math.random. */
  random?: () => number;
  enabled?: boolean;
}

/** Per-run observations the runner persists to apply "0 cards for every query, 2 runs in a row". */
export interface LinkedInRunStats {
  /** search() calls that completed (successfully or not). */
  queries: number;
  /** Completed queries that returned at least one card. */
  queriesWithCards: number;
  /** Total cards returned across all queries this run. */
  totalCards: number;
  /** HTTP requests sent (search pages + detail). */
  requests: number;
  /** True once any request hit 999/403/429-after-retries. */
  blocked: boolean;
  /** Code + message of the last SourceError, if any. */
  lastError?: { code: SourceErrorCode; message: string; status?: number };
}

export interface LinkedInSource extends JobSource {
  id: "linkedin";
  /** Snapshot of this run's counters. */
  stats(): LinkedInRunStats;
  /** Reset counters and the per-run query budget (e.g. when reusing one instance across runs). */
  resetRun(): void;
}

export function createLinkedInSource(opts: LinkedInSourceOptions = {}): LinkedInSource {
  const fetchImpl: FetchLike = opts.fetch ?? ((input, init) => fetch(input, init));
  const sleep = opts.sleep ?? realSleep;
  const random = opts.random ?? Math.random;
  const [delayMin, delayMax] = opts.delayMs ?? [1000, 2000];
  const maxPerQuery = opts.maxPerQuery ?? 25;
  const maxQueries = opts.maxQueriesPerRun ?? 4;

  const fresh = (): LinkedInRunStats => ({
    queries: 0,
    queriesWithCards: 0,
    totalCards: 0,
    requests: 0,
    blocked: false,
  });
  let stats = fresh();

  const deps: HttpDeps = { fetch: fetchImpl, sleep, random };

  /** One polite request: waits delayMs before every request except the run's first. */
  async function politeFetch(url: string): Promise<string> {
    if (stats.requests > 0 && delayMax > 0) {
      await sleep(Math.round(delayMin + random() * Math.max(0, delayMax - delayMin)));
    }
    stats.requests++;
    try {
      return await htmlFetch(url, deps);
    } catch (e) {
      if (e instanceof SourceError) {
        stats.lastError = { code: e.code, message: e.message };
        if (e.status !== undefined) stats.lastError.status = e.status;
        if (e.code === "blocked") stats.blocked = true;
      }
      throw e;
    }
  }

  async function search(q: SearchQuery): Promise<RawJob[]> {
    const query = q.query.trim();
    const location = q.location.trim();
    // Upstream rejects a blank -q/-l rather than silently searching everything.
    if (!query) throw new TypeError("linkedin: SearchQuery.query must be non-empty");
    if (!location) throw new TypeError("linkedin: SearchQuery.location must be non-empty");
    if (stats.queries >= maxQueries) {
      throw new SourceError(
        "budget_exceeded",
        `linkedin: query limit reached (${maxQueries} per run, spec decision 4)`,
      );
    }
    const limit = Math.max(0, Math.min(q.maxResults ?? maxPerQuery, maxPerQuery));
    stats.queries++;
    if (limit === 0) return [];

    const workMode: RawJob["workMode"] = q.remote ? "remote" : undefined;
    const seen = new Set<string>();
    const cards: JobCard[] = [];
    const maxPages = Math.ceil(limit / PAGE_SIZE);
    for (let page = 1; page <= maxPages && cards.length < limit; page++) {
      const url = buildSearchUrl({
        query,
        location,
        jobage: q.postedWithinDays ?? 9999,
        remote: q.remote ? "remote" : undefined,
        page,
      });
      const pageCards = stripInvisible(parseJobCards(await politeFetch(url)));
      let added = 0;
      for (const card of pageCards) {
        if (seen.has(card.id)) continue;
        seen.add(card.id);
        cards.push(card);
        added++;
      }
      // A short or repeat page is the end of the result list.
      if (added === 0 || pageCards.length < PAGE_SIZE) break;
    }
    const kept = cards.slice(0, limit);
    if (kept.length > 0) stats.queriesWithCards++;
    stats.totalCards += kept.length;
    return kept.map((c) => cardToRawJob(c, workMode));
  }

  async function detail(raw: RawJob): Promise<RawJob> {
    const id = normalizeId(raw.sourceJobId ?? "") ?? normalizeId(raw.url);
    if (!id) {
      throw new SourceError("not_found", `linkedin: could not parse a job ID from "${raw.url}"`);
    }
    const html = await politeFetch(`${DETAIL_URL}/${id}`);
    if (!html) throw new SourceError("not_found", `linkedin: job ${id} not found`, 404);
    const d = stripInvisible(parseJobDetail(html, id));
    const out: RawJob = {
      ...raw,
      sourceJobId: id,
      url: canonicalJobUrl(id),
      title: raw.title || d.title,
      company: raw.company || d.company || "",
      active: d.isActive,
    };
    if (!out.location && d.location) out.location = d.location;
    if (d.description) out.description = d.description;
    if (d.employmentType) out.employmentType = d.employmentType;
    out.raw = { card: raw.raw, detail: d };
    return out;
  }

  async function health(): Promise<SourceHealth> {
    if (stats.blocked) {
      return {
        ok: false,
        status: "blocked_in_cloud",
        note: `LinkedIn refused requests (${stats.lastError?.status ?? "?"}: ${stats.lastError?.message ?? ""})`,
      };
    }
    if (stats.queries > 0 && stats.queriesWithCards === 0) {
      return {
        ok: false,
        status: "no_results",
        note: `0 cards for all ${stats.queries} queries this run; mark blocked_in_cloud if this repeats on the next run`,
      };
    }
    if (stats.lastError) {
      return { ok: false, status: stats.lastError.code, note: stats.lastError.message };
    }
    if (stats.queries === 0) return { ok: true, note: "no requests made yet" };
    return {
      ok: true,
      note: `${stats.totalCards} cards from ${stats.queriesWithCards}/${stats.queries} queries`,
    };
  }

  return {
    id: "linkedin",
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
