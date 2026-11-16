import type { FetchLike, RawJob } from "../index.js";

/** ATS platforms with a public, unauthenticated job-board JSON feed (spec section 4.3). */
export const WATCHLIST_ATS = [
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
  "workable",
] as const;
export type WatchlistAts = (typeof WATCHLIST_ATS)[number];

/** One row of the `watchlist` table (spec section 5), as the poller needs it. */
export interface WatchlistEntry {
  /** Display name; becomes RawJob.company. */
  company: string;
  ats: WatchlistAts;
  boardSlug: string;
  lastEtag?: string | null;
  lastModified?: string | null;
}

/** Filter applied to feed results BEFORE they are returned/saved (spec: filter before saving). */
export interface WatchlistFilter {
  /** Case-insensitive substrings of the title, e.g. ["business analyst", "product analyst"]. Empty = all. */
  titleKeywords: string[];
  /** e.g. ["chennai", "india", "remote"]. "remote" only matches remote postings not tied to another country. Empty = all. */
  locations: string[];
}

export interface PollOptions {
  fetch?: FetchLike;
  /** Injectable sleep (tests); used between paginated / detail requests. */
  sleep?: (ms: number) => Promise<void>;
  /** Per-request timeout in ms (default 15000). */
  timeoutMs?: number;
  /** SmartRecruiters only: max detail requests (for descriptions) per poll. Default 25. */
  maxDetails?: number;
  /** SmartRecruiters only: max list pages (100 postings each). Default 10. */
  maxPages?: number;
}

export interface PollResult {
  /** Matching postings only (title + location filter applied). Empty when notModified. */
  jobs: RawJob[];
  /** Validator to store as watchlist.last_etag (echoes the previous one on 304). */
  etag?: string;
  lastModified?: string;
  /** true when the ATS answered 304 Not Modified to our conditional request. */
  notModified: boolean;
  /** Postings in the feed before filtering (0 when notModified). */
  total: number;
}

/** Internal: a mapped posting plus the text the location filter looks at. */
export interface Posting {
  job: RawJob;
  /** Lower-cased display location(s) + country names, for the location filter. */
  locationText: string;
  remote: boolean;
}

export interface AdapterContext {
  slug: string;
  company: string;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  timeoutMs: number;
  maxPages: number;
  conditional: { etag?: string | null; lastModified?: string | null };
}

export interface AdapterFetchResult {
  postings: Posting[];
  etag?: string;
  lastModified?: string;
  notModified: boolean;
  total: number;
}

export interface AtsAdapter {
  ats: WatchlistAts;
  /** The public feed URL used to list postings (first page). */
  feedUrl(slug: string): string;
  /** Public board URL for humans (careers page). */
  boardUrl(slug: string): string;
  fetchPostings(ctx: AdapterContext): Promise<AdapterFetchResult>;
  /** Optional per-posting enrichment (SmartRecruiters descriptions), called only for filtered jobs. */
  enrich?(posting: Posting, ctx: AdapterContext): Promise<Posting>;
}
