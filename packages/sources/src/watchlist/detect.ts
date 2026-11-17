import type { FetchLike } from "../index.js";
import { defaultSleep, getText } from "./http.js";
import { ADAPTERS, adapterContext } from "./poll.js";
import type { WatchlistAts } from "./types.js";

export interface DetectedAts {
  ats: WatchlistAts;
  boardSlug: string;
  /** The feed didn't answer in time (slow ATS API), so the board couldn't be confirmed. */
  unconfirmed?: boolean;
}

export interface DetectOptions {
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** Skip the confirming feed request (pattern match only). Default false. */
  skipConfirm?: boolean;
}

const SLUG = "([A-Za-z0-9][A-Za-z0-9_.-]*)";

/** Ordered: specific (API / embed) patterns before generic board-URL patterns. */
const PATTERNS: Array<{ ats: WatchlistAts; re: RegExp }> = [
  {
    ats: "greenhouse",
    re: new RegExp(
      `boards(?:-api)?\\.greenhouse\\.io/embed/job_board(?:/js)?\\?(?:[^"'\\s<>]*?&)?for=${SLUG}`,
      "gi",
    ),
  },
  { ats: "greenhouse", re: new RegExp(`boards-api\\.greenhouse\\.io/v1/boards/${SLUG}`, "gi") },
  {
    ats: "greenhouse",
    re: new RegExp(`(?:job-boards|boards)(?:\\.eu)?\\.greenhouse\\.io/(?!embed\\b)${SLUG}`, "gi"),
  },
  { ats: "lever", re: new RegExp(`api\\.lever\\.co/v0/postings/${SLUG}`, "gi") },
  { ats: "lever", re: new RegExp(`jobs\\.lever\\.co/${SLUG}`, "gi") },
  { ats: "ashby", re: new RegExp(`api\\.ashbyhq\\.com/posting-api/job-board/${SLUG}`, "gi") },
  { ats: "ashby", re: new RegExp(`jobs\\.ashbyhq\\.com/(?!api\\b)${SLUG}`, "gi") },
  {
    ats: "smartrecruiters",
    re: new RegExp(`api\\.smartrecruiters\\.com/v1/companies/${SLUG}`, "gi"),
  },
  {
    ats: "smartrecruiters",
    re: new RegExp(
      `(?:careers|jobs)\\.smartrecruiters\\.com/(?!(?:external-referrals|oneclick-ui|ui|static)\\b)${SLUG}`,
      "gi",
    ),
  },
  {
    ats: "workable",
    re: new RegExp(`apply\\.workable\\.com/api/v\\d+/(?:widget/)?accounts/${SLUG}`, "gi"),
  },
  { ats: "workable", re: new RegExp(`apply\\.workable\\.com/(?!(?:api|j)\\b)${SLUG}`, "gi") },
  {
    ats: "workable",
    re: /(?:^|[/"'\s.])(?!(?:www|apply|jobs|api|help|resources|careers|static|blog)\.)([a-z0-9][a-z0-9-]*)\.workable\.com/gi,
  },
];

function cleanSlug(raw: string): string {
  // Trailing dots come from prose/URLs ("jobs.lever.co/acme."), not from real slugs.
  return raw.replace(/[.]+$/, "");
}

/** All ATS references in a URL or HTML blob, in pattern-priority order, de-duplicated. */
export function findAtsReferences(text: string): DetectedAts[] {
  const hay = text.replace(/\\\//g, "/").replace(/&amp;/g, "&");
  const out: DetectedAts[] = [];
  const seen = new Set<string>();
  for (const { ats, re } of PATTERNS) {
    re.lastIndex = 0;
    for (const m of hay.matchAll(re)) {
      const slug = m[1] ? cleanSlug(m[1]) : "";
      if (!slug) continue;
      const key = `${ats}:${slug.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ats, boardSlug: slug });
    }
  }
  return out;
}

function normaliseUrl(input: string): URL | null {
  const s = input.trim();
  if (!s) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
}

/** Confirm a candidate by hitting its feed: must be 200 + parseable (SmartRecruiters: ≥1 posting). */
export async function confirmBoard(
  candidate: DetectedAts,
  opts: DetectOptions = {},
): Promise<{ ok: boolean; total: number; timedOut?: boolean }> {
  const adapter = ADAPTERS[candidate.ats];
  try {
    const ctx = adapterContext(
      { company: candidate.boardSlug, boardSlug: candidate.boardSlug },
      { ...opts, maxPages: 1 },
    );
    const res = await adapter.fetchPostings(ctx);
    // SmartRecruiters answers 200 + totalFound 0 for companies that don't exist.
    if (candidate.ats === "smartrecruiters" && res.total === 0) return { ok: false, total: 0 };
    return { ok: true, total: res.total };
  } catch (e) {
    return { ok: false, total: 0, timedOut: (e as { code?: string }).code === "timeout" };
  }
}

/**
 * Find the ATS + board slug behind a careers URL. Known ATS-hosted URLs are recognised directly;
 * otherwise the page is fetched once and scanned for embedded ATS links/scripts/iframes. The first
 * candidate whose public feed answers is returned (at most 3 candidates are tried).
 */
export async function detectAts(
  careersUrl: string,
  opts: DetectOptions = {},
): Promise<DetectedAts | null> {
  const url = normaliseUrl(careersUrl);
  if (!url) return null;
  const sleep = opts.sleep ?? defaultSleep;

  let candidates = findAtsReferences(`${url.host}${url.pathname}${url.search}`);
  if (!candidates.length) {
    const f = opts.fetch ?? (globalThis.fetch as FetchLike | undefined);
    if (!f) return null;
    let html: string | null;
    try {
      html = await getText(url.toString(), {
        fetch: f,
        sleep,
        timeoutMs: opts.timeoutMs ?? 15_000,
        retries: 0,
      });
    } catch {
      return null;
    }
    if (!html) return null;
    candidates = findAtsReferences(html);
  }
  if (opts.skipConfirm) return candidates[0] ?? null;

  let slow: DetectedAts | null = null;
  for (const [i, c] of candidates.slice(0, 3).entries()) {
    if (i > 0) await sleep(1000);
    const r = await confirmBoard(c, { ...opts, sleep });
    if (r.ok) return c;
    slow ??= r.timedOut ? c : null;
  }
  // A real board whose API is merely slow (Lever can take 30 s+) beats "not found"; the UI says so.
  return slow ? { ...slow, unconfirmed: true } : null;
}
