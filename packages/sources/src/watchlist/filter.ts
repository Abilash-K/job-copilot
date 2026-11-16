import type { Posting, WatchlistFilter } from "./types.js";

function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Keyword must start at a word boundary (so "analyst" matches "Data Analysts" but not "catalyst"). */
function containsWord(hay: string, needle: string, endBoundary: boolean): boolean {
  const n = norm(needle);
  if (!n) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRe(n)}${endBoundary ? "($|[^a-z0-9])" : ""}`);
  return re.test(hay);
}

export function titleMatches(title: string, keywords: string[]): boolean {
  const ks = keywords.map(norm).filter(Boolean);
  if (!ks.length) return true;
  const t = norm(title);
  return ks.some((k) => containsWord(t, k, false));
}

/** Words that qualify a remote posting without tying it to a specific country. */
const REMOTE_NOISE =
  /\b(remote|remotely|anywhere|worldwide|global|globally|distributed|fully|first|work from home|wfh|apac|asia|asia pacific|emea|or|and|in|the|team|only|based|location|flexible)\b/g;

/**
 * Location rule:
 * - any non-"remote" term (e.g. "chennai", "india") matches as a whole word anywhere in the
 *   posting's locations / country names;
 * - "remote" matches a remote posting only when nothing country/city-specific remains once remote
 *   noise words are removed (so "Remote" / "Remote - APAC" pass, "Remote, USA" does not).
 */
export function locationMatches(
  p: Pick<Posting, "locationText" | "remote">,
  locations: string[],
): boolean {
  const terms = locations.map(norm).filter(Boolean);
  if (!terms.length) return true;
  const hay = p.locationText;
  for (const t of terms) {
    if (t !== "remote" && containsWord(hay, t, true)) return true;
  }
  if (terms.includes("remote") && p.remote) {
    const residual = hay
      .replace(REMOTE_NOISE, " ")
      .replace(/[^a-z]+/g, "")
      .trim();
    return residual.length === 0;
  }
  return false;
}

export function matchesFilter(p: Posting, filter: WatchlistFilter): boolean {
  return titleMatches(p.job.title, filter.titleKeywords) && locationMatches(p, filter.locations);
}
