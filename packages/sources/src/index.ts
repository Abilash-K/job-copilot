/** Source contract (spec section 4), mirroring the upstream community-portals portal contract. */
export type SourceId =
  | "linkedin"
  | "watchlist"
  | "adzuna"
  | "freehire"
  | "apify-naukri"
  | "apify-indeed"
  | "apify-wellfound"
  | "apify-linkedin"
  | "manual";

export interface SearchQuery {
  /** e.g. "business analyst" */
  query: string;
  /** e.g. "Chennai, Tamil Nadu, India" or "India" */
  location: string;
  /** Only jobs posted within this many days (sources map it to their own recency filter). */
  postedWithinDays?: number;
  remote?: boolean;
  /** ≤ ~25 by default. */
  maxResults?: number;
}

export interface RawJob {
  source: SourceId;
  sourceJobId?: string;
  url: string;
  title: string;
  company: string;
  location?: string;
  workMode?: "remote" | "hybrid" | "onsite";
  /** YYYY-MM-DD */
  postedAt?: string;
  /** YYYY-MM-DD */
  deadline?: string;
  employmentType?: string;
  /** HTML or text; always passed through postingGuard before storage/LLM. */
  description?: string;
  salary?: { min?: number; max?: number; currency?: string };
  /** false when the source says the posting is closed (upstream isActive). */
  active?: boolean;
  raw?: unknown;
}

export interface SourceHealth {
  ok: boolean;
  /** e.g. "blocked_in_cloud", "no_results", "bad_credentials" */
  status?: string;
  note?: string;
}

export interface JobSource {
  id: SourceId;
  enabled: boolean;
  search(q: SearchQuery): Promise<RawJob[]>;
  /** Full description when search results lack it. */
  detail?(raw: RawJob): Promise<RawJob>;
  health(): Promise<SourceHealth>;
}

/** Error codes mirror the portal contract's stderr codes. */
export type SourceErrorCode =
  | "blocked" // 403/999 or bot wall
  | "rate_limited" // 429 after retries
  | "timeout"
  | "network"
  | "bad_response" // unexpected shape / unparsable
  | "not_found"
  | "auth" // bad/missing credentials
  | "budget_exceeded" // Apify budget guard
  | "schema_mismatch"; // Apify actor output no longer maps to RawJob ("swap actor")

export class SourceError extends Error {
  constructor(
    readonly code: SourceErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SourceError";
  }
}

/** Minimal fetch type so sources can be tested with a fake and run in Node or Deno. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const USER_AGENT = "JobHuntCopilot/0.2 (personal job tracker; low volume)";

export * from "./adzuna/index.js";
export * from "./apify/index.js";
export { fetchJson, redact } from "./util.js";
export * from "./linkedin/index.js";
export * from "./freehire/index.js";

export * from "./watchlist/index.js";
