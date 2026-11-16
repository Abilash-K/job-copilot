/** Source contract (section 4). Implementations land in Phase 1 (manual) and Phase 2 (the rest). */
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
  query: string;
  location: string;
  postedWithinDays?: number;
  remote?: boolean;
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
  postedAt?: string;
  deadline?: string;
  employmentType?: string;
  description?: string;
  salary?: { min?: number; max?: number; currency?: string };
  raw?: unknown;
}

export interface JobSource {
  id: SourceId;
  enabled: boolean;
  search(q: SearchQuery): Promise<RawJob[]>;
  detail?(raw: RawJob): Promise<RawJob>;
  health(): Promise<{ ok: boolean; note?: string }>;
}
