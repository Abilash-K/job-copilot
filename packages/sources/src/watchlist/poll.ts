import { SourceError } from "../index.js";
import { ashby } from "./adapters/ashby.js";
import { greenhouse } from "./adapters/greenhouse.js";
import { lever } from "./adapters/lever.js";
import { smartrecruiters } from "./adapters/smartrecruiters.js";
import { workable } from "./adapters/workable.js";
import { matchesFilter } from "./filter.js";
import { defaultSleep } from "./http.js";
import type {
  AdapterContext,
  AtsAdapter,
  PollOptions,
  PollResult,
  WatchlistAts,
  WatchlistEntry,
  WatchlistFilter,
} from "./types.js";

export const ADAPTERS: Record<WatchlistAts, AtsAdapter> = {
  greenhouse,
  lever,
  ashby,
  smartrecruiters,
  workable,
};

/**
 * Which ATS feeds answer If-None-Match with 304 (verified live 2026-11-16). None of the five send
 * Last-Modified; Workable sends no validators at all.
 */
export const CONDITIONAL_SUPPORT: Record<WatchlistAts, boolean> = {
  greenhouse: true,
  lever: true,
  ashby: true,
  smartrecruiters: true,
  workable: false,
};

export function adapterContext(
  entry: Pick<WatchlistEntry, "company" | "boardSlug" | "lastEtag" | "lastModified">,
  opts: PollOptions,
): AdapterContext {
  const f = opts.fetch ?? (globalThis.fetch as AdapterContext["fetch"] | undefined);
  if (!f) throw new SourceError("network", "No fetch implementation available");
  return {
    slug: entry.boardSlug.trim(),
    company: entry.company,
    fetch: f,
    sleep: opts.sleep ?? defaultSleep,
    timeoutMs: opts.timeoutMs ?? 15_000,
    maxPages: opts.maxPages ?? 10,
    conditional: { etag: entry.lastEtag ?? null, lastModified: entry.lastModified ?? null },
  };
}

/**
 * Poll one company's ATS feed, conditionally when we hold validators, and return only postings
 * that pass the title + location filter. Throws SourceError (404 ⇒ "not_found" = bad slug).
 */
export async function pollCompany(
  entry: WatchlistEntry,
  filter: WatchlistFilter,
  opts: PollOptions = {},
): Promise<PollResult> {
  const adapter = ADAPTERS[entry.ats];
  if (!adapter) throw new SourceError("bad_response", `Unsupported ATS: ${String(entry.ats)}`);
  if (!entry.boardSlug?.trim())
    throw new SourceError("not_found", `${entry.company}: empty board slug`);
  const ctx = adapterContext(entry, opts);

  const res = await adapter.fetchPostings(ctx);
  const validators = {
    ...(res.etag ? { etag: res.etag } : {}),
    ...(res.lastModified ? { lastModified: res.lastModified } : {}),
  };
  if (res.notModified) return { jobs: [], notModified: true, total: 0, ...validators };

  let matching = res.postings.filter((p) => matchesFilter(p, filter));
  if (adapter.enrich) {
    const max = opts.maxDetails ?? 25;
    const enriched = [];
    for (const [i, p] of matching.entries()) {
      if (i >= max) {
        enriched.push(p);
        continue;
      }
      await ctx.sleep(500);
      try {
        enriched.push(await adapter.enrich(p, ctx));
      } catch {
        // A failed detail call must not lose the posting; the description can be fetched later.
        enriched.push(p);
      }
    }
    matching = enriched;
  }
  return { jobs: matching.map((p) => p.job), notModified: false, total: res.total, ...validators };
}
