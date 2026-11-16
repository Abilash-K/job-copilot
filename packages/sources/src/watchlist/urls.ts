import { ADAPTERS } from "./poll.js";
import type { WatchlistAts } from "./types.js";

/** Public JSON feed URL for a board (what pollCompany requests first). */
export function feedUrl(ats: WatchlistAts, boardSlug: string): string {
  return ADAPTERS[ats].feedUrl(boardSlug);
}

/** Human-facing job-board URL for a board. */
export function boardUrl(ats: WatchlistAts, boardSlug: string): string {
  return ADAPTERS[ats].boardUrl(boardSlug);
}
