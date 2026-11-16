import {
  SourceError,
  type JobSource,
  type RawJob,
  type SearchQuery,
  type SourceErrorCode,
  type SourceHealth,
} from "../index.js";
import { defaultSleep } from "./http.js";
import { pollCompany } from "./poll.js";
import type { PollOptions, PollResult, WatchlistEntry, WatchlistFilter } from "./types.js";

export interface WatchlistSourceOptions extends PollOptions {
  enabled?: boolean;
  /** Pause between companies so we never burst (default 1500 ms). */
  staggerMs?: number;
  /** Called after every company poll so the caller can persist last_etag / last_polled / last_error. */
  onResult?: (
    entry: WatchlistEntry,
    outcome: { ok: true; result: PollResult } | { ok: false; error: SourceError },
  ) => void | Promise<void>;
}

export interface WatchlistCompanyError {
  company: string;
  ats: WatchlistEntry["ats"];
  boardSlug: string;
  code: SourceErrorCode;
  message: string;
}

function toSourceError(err: unknown): SourceError {
  if (err instanceof SourceError) return err;
  return new SourceError("network", (err as Error)?.message ?? String(err));
}

function daysAgo(days: number, now: Date): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * JobSource "watchlist": polls every entry sequentially (staggered), conditionally, and returns the
 * filtered postings. The watchlist's own title/location filter applies; SearchQuery.query/location are
 * ignored (the runner calls this once per schedule, not once per query). postedWithinDays is honoured
 * (postings without a date are kept). Validators are remembered in memory between search() calls and
 * reported through onResult for persistence.
 */
export function createWatchlistSource(
  entries: WatchlistEntry[],
  filter: WatchlistFilter,
  opts: WatchlistSourceOptions = {},
): JobSource & { lastErrors(): WatchlistCompanyError[] } {
  const sleep = opts.sleep ?? defaultSleep;
  const stagger = opts.staggerMs ?? 1500;
  const state = entries.map((e) => ({ ...e }));
  let errors: WatchlistCompanyError[] = [];
  let polled = false;

  return {
    id: "watchlist",
    enabled: opts.enabled ?? true,

    async search(q: SearchQuery): Promise<RawJob[]> {
      const out: RawJob[] = [];
      const seen = new Set<string>();
      const runErrors: WatchlistCompanyError[] = [];
      for (const [i, entry] of state.entries()) {
        if (i > 0 && stagger > 0) await sleep(stagger);
        try {
          const result = await pollCompany(entry, filter, { ...opts, sleep });
          if (result.etag !== undefined) entry.lastEtag = result.etag;
          if (result.lastModified !== undefined) entry.lastModified = result.lastModified;
          for (const job of result.jobs) {
            const key = job.sourceJobId ?? job.url;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(job);
          }
          await opts.onResult?.(entry, { ok: true, result });
        } catch (err) {
          const error = toSourceError(err);
          runErrors.push({
            company: entry.company,
            ats: entry.ats,
            boardSlug: entry.boardSlug,
            code: error.code,
            message: error.message,
          });
          await opts.onResult?.(entry, { ok: false, error });
        }
      }
      errors = runErrors;
      polled = true;
      if (state.length > 0 && runErrors.length === state.length) {
        const first = runErrors[0]!;
        throw new SourceError(
          first.code,
          `All ${state.length} watchlist companies failed (first: ${first.company}: ${first.message})`,
        );
      }
      if (q.postedWithinDays && q.postedWithinDays > 0) {
        const cutoff = daysAgo(q.postedWithinDays, new Date());
        return out.filter((j) => !j.postedAt || j.postedAt >= cutoff);
      }
      return out;
    },

    async health(): Promise<SourceHealth> {
      if (!state.length) return { ok: false, status: "no_results", note: "Watchlist is empty" };
      if (!polled) return { ok: true, status: "not_polled", note: `${state.length} companies` };
      if (!errors.length) return { ok: true, note: `${state.length} companies polled, no errors` };
      const byCode = new Map<string, string[]>();
      for (const e of errors) byCode.set(e.code, [...(byCode.get(e.code) ?? []), e.company]);
      const summary = [...byCode].map(([code, cs]) => `${code}: ${cs.join(", ")}`).join("; ");
      return {
        ok: errors.length < state.length,
        status: errors.length < state.length ? "partial_errors" : "all_failed",
        note: `${errors.length}/${state.length} companies failed — ${summary}`,
      };
    },

    lastErrors: () => [...errors],
  };
}
