/**
 * Watchlist growth (Phase 4): bulk import from a pasted list of careers URLs.
 * Each line is "URL", "Company, URL", "Company | URL" or "Company<TAB>URL". Detection runs one URL at a
 * time with a pause between them (never a burst), and every hit is confirmed against its public feed.
 */
import { detectAts, type DetectOptions } from "./detect.js";
import type { WatchlistAts } from "./types.js";

export interface ImportLine {
  /** Company name given on the line, if any. */
  company?: string;
  url: string;
}

export interface DetectResult {
  url: string;
  ok: boolean;
  ats?: WatchlistAts;
  boardSlug?: string;
  /** Found by URL/page pattern, but the feed was too slow to confirm it. */
  unconfirmed?: boolean;
  /** Company name: the one on the line, else a guess from the URL / slug (editable before adding). */
  company: string;
  error?: string;
}

const URL_RE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#][^\s,|]*)?/i;

/** Parse pasted lines. Blank lines, comments (#) and duplicate URLs are dropped. */
export function parseImportList(text: string, max = 50): ImportLine[] {
  const out: ImportLine[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(URL_RE);
    if (!m) continue;
    const url = m[0].replace(/[.)\]]+$/, "");
    const key = url
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "")
      .toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const company = line
      .replace(m[0], "")
      .replace(/^[\s,|;:\t-]+|[\s,|;:\t-]+$/g, "")
      .trim();
    out.push(company ? { company, url } : { url });
    if (out.length >= max) break;
  }
  return out;
}

const GENERIC_LABELS = new Set([
  "www",
  "careers",
  "career",
  "jobs",
  "job",
  "apply",
  "boards",
  "job-boards",
  "join",
  "work",
  "hire",
  "talent",
  "recruiting",
  "en",
  "in",
  "co",
  "com",
  "io",
  "ai",
  "app",
]);
const ATS_HOSTS =
  /(greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|myworkdayjobs\.com)$/i;

const titleCase = (s: string) =>
  s
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map((w) => (w.length <= 3 && /^[a-z]+$/.test(w) && w !== "the" ? w.toUpperCase() : w))
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** Best-effort company name from a careers URL or board slug ("careers.freshworks.com" → "Freshworks"). */
export function guessCompany(url: string, slug?: string): string {
  let host = "";
  try {
    host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
  } catch {
    /* fall through to the slug */
  }
  if (host && !ATS_HOSTS.test(host)) {
    const labels = host.split(".").filter((l) => !GENERIC_LABELS.has(l));
    // Drop the public suffix ("acme.co.in" → ["acme"]).
    const name = labels.length > 1 ? labels[labels.length - 2] : labels[0];
    if (name) return titleCase(name);
  }
  return slug ? titleCase(slug.replace(/\d+$/, "") || slug) : host || url;
}

/** Detect ATS + slug for each line, sequentially with a pause (default 1.5 s) between URLs. */
export async function detectMany(
  lines: ImportLine[],
  opts: DetectOptions & { pauseMs?: number; detect?: typeof detectAts } = {},
): Promise<DetectResult[]> {
  const detect = opts.detect ?? detectAts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const out: DetectResult[] = [];
  for (const [i, line] of lines.entries()) {
    if (i > 0) await sleep(opts.pauseMs ?? 1500);
    try {
      const hit = await detect(line.url, opts);
      out.push(
        hit
          ? {
              url: line.url,
              ok: true,
              ats: hit.ats,
              boardSlug: hit.boardSlug,
              ...(hit.unconfirmed ? { unconfirmed: true } : {}),
              company: line.company ?? guessCompany(line.url, hit.boardSlug),
            }
          : {
              url: line.url,
              ok: false,
              company: line.company ?? guessCompany(line.url),
              error:
                "No supported ATS found (Greenhouse, Lever, Ashby, SmartRecruiters, Workable). Workday and custom sites aren't supported.",
            },
      );
    } catch (e) {
      out.push({
        url: line.url,
        ok: false,
        company: line.company ?? guessCompany(line.url),
        error: (e as Error).message,
      });
    }
  }
  return out;
}
