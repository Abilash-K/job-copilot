/**
 * Duplicate removal (spec section 6).
 *
 * 6.1 exact identity — ported from ai-job-search tools/scrape_state.py `identity`/`select` and
 *     rank_state.py `norm` (MIT, © 2026 Mads Lorentzen): skip if the URL was seen under any job,
 *     if the (company, title) pair was seen, if the job_key exists, or if company+role is already
 *     an application; dedupe within the batch.
 * 6.2 cross-source matching (new): fuzzy_key, title-token Jaccard and description SimHash.
 * 6.3 applied lock: a match against a locked job merges the sighting but never resurrects it.
 */
import { makeKey, slugify } from "./jobKey.js";
import { isLocked, type JobStatus } from "./statuses.js";

// ---------------------------------------------------------------- 6.1 exact identity

/** rank_state.norm: lowercase (≈ casefold) + NFC, keep letters/digits/combining marks and "+"/"#". */
export function norm(text: string | null | undefined): string {
  const s = String(text ?? "")
    .toLowerCase()
    .normalize("NFC");
  return Array.from(s)
    .filter((c) => /[\p{L}\p{N}\p{M}+#]/u.test(c))
    .join("");
}

export type Pair = `${string}\u0000${string}`;
export const pairOf = (
  company: string | null | undefined,
  title: string | null | undefined,
): Pair => `${norm(company)}\u0000${norm(title)}`;

/** Canonical URL used for "seen under any key" checks: trimmed, no trailing slash, no fragment. */
export function canonicalUrl(url: string): string {
  const u = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    throw new Error(`job has an invalid posting URL: ${u}`);
  }
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.host) {
    throw new Error(`job has an invalid posting URL: ${u}`);
  }
  return u.replace(/#.*$/, "").replace(/\/+$/, "");
}

export interface IdentityInput {
  url: string;
  title: string;
  company?: string | null;
}

/** scrape_state.identity → [canonical url, (company, title) pair]. Throws on invalid input. */
export function identity(job: IdentityInput): [string, Pair] {
  for (const f of ["title", "url"] as const) {
    if (typeof job[f] !== "string" || !job[f].trim()) throw new Error(`job needs a non-empty ${f}`);
  }
  if (job.company != null && typeof job.company !== "string") {
    throw new Error("job has a non-string company");
  }
  return [canonicalUrl(job.url), pairOf(job.company, job.title)];
}

export interface SeenState {
  urls: Set<string>;
  pairs: Set<Pair>;
  keys: Set<string>;
  /** company+role pairs that are applications (tracker). */
  applied: Set<Pair>;
}

export interface SelectCounts {
  already_seen: number;
  already_applied: number;
  repeated_in_batch: number;
  invalid: { index: number; error: string }[];
}

/** scrape_state.select: filter a fetched batch down to jobs never seen before. */
export function select<T extends IdentityInput>(
  jobs: T[],
  seen: SeenState,
): { selected: T[]; counts: SelectCounts } {
  const counts: SelectCounts = {
    already_seen: 0,
    already_applied: 0,
    repeated_in_batch: 0,
    invalid: [],
  };
  const selected: T[] = [];
  const bUrls = new Set<string>();
  const bPairs = new Set<Pair>();
  const bKeys = new Set<string>();
  jobs.forEach((job, index) => {
    let url: string, pair: Pair;
    try {
      [url, pair] = identity(job);
    } catch (e) {
      counts.invalid.push({ index, error: (e as Error).message });
      return;
    }
    const key = makeKey(job.company ?? null, job.title, job.url);
    if (seen.urls.has(url) || seen.pairs.has(pair) || seen.keys.has(key)) counts.already_seen++;
    else if (seen.applied.has(pair)) counts.already_applied++;
    else if (bUrls.has(url) || bPairs.has(pair) || bKeys.has(key)) counts.repeated_in_batch++;
    else {
      selected.push(job);
      bUrls.add(url);
      bPairs.add(pair);
      bKeys.add(key);
    }
  });
  return { selected, counts };
}

// ---------------------------------------------------------------- 6.2 cross-source matching

const COMPANY_NOISE =
  /\b(?:private|pvt|limited|ltd|llp|llc|inc|incorporated|corp|corporation|co|company|technologies|technology|tech|solutions|services|india|global|the)\b/g;

export function normaliseCompany(company: string | null | undefined): string {
  return String(company ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(COMPANY_NOISE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CITY_WORDS = [
  "chennai",
  "bangalore",
  "bengaluru",
  "hyderabad",
  "mumbai",
  "pune",
  "delhi",
  "new delhi",
  "gurgaon",
  "gurugram",
  "noida",
  "kolkata",
  "coimbatore",
  "india",
  "remote",
  "hybrid",
  "onsite",
  "on-site",
  "wfh",
  "work from home",
  "tamil nadu",
  "karnataka",
];
const CITY_RE = new RegExp(
  `\\b(?:${CITY_WORDS.map((w) => w.replace(/[-\s]/g, "[-\\s]")).join("|")})\\b`,
  "g",
);

export function normaliseTitle(title: string | null | undefined): string {
  let t = String(title ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "");
  t = t
    .replace(/\((?:[^)]*)\)|\[(?:[^\]]*)\]/g, " ") // "(Remote)", "[Hybrid]"
    .replace(/\b(?:req(?:uisition)?|job)\s*(?:id|#|no\.?)?\s*[:#-]?\s*[a-z]*-?\d[\w-]*/g, " ") // requisition ids
    .replace(/\b[a-z]{0,4}-?\d{4,}\b/g, " ") // bare ids like R-123456, 4567890
    .replace(CITY_RE, " ")
    .replace(/\bsr\b\.?/g, "senior")
    .replace(/\bjr\b\.?/g, "junior")
    .replace(/\bassoc\b\.?/g, "associate")
    .replace(/\bb\.?a\b\.?(?=\s|$)/g, "business analyst")
    .replace(/\bbsa\b/g, "business systems analyst")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t;
}

export function normaliseCity(location: string | null | undefined): string {
  const l = String(location ?? "").toLowerCase();
  if (/\bremote\b|work from home|\bwfh\b/.test(l)) return "remote";
  const first = l.split(/[,/|;-]/)[0]?.trim() ?? "";
  if (first === "bengaluru") return "bangalore";
  if (first === "gurugram") return "gurgaon";
  return first;
}

/** fuzzy_key = slug(company) | slug(title) | slug(city) */
export function fuzzyKey(
  company: string | null | undefined,
  title: string | null | undefined,
  location?: string | null,
): string {
  return [
    slugify(normaliseCompany(company)),
    slugify(normaliseTitle(title)),
    slugify(normaliseCity(location)),
  ].join("|");
}

export function titleTokens(title: string | null | undefined): Set<string> {
  return new Set(normaliseTitle(title).split(" ").filter(Boolean));
}

export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size && !b.size) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** FNV-1a 64-bit of a string. */
function fnv64(s: string): bigint {
  let h = 0xcbf29ce484222325n;
  const bytes = new TextEncoder().encode(s);
  for (const b of bytes) {
    h ^= BigInt(b);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h;
}

/** 64-bit SimHash over word 3-shingles of the normalised description. Returned as 16-hex-digit string. */
export function simhash(text: string | null | undefined): string {
  const words = String(text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter(Boolean);
  const v = new Array<number>(64).fill(0);
  const n = Math.max(1, words.length - 2);
  for (let i = 0; i < n; i++) {
    const h = fnv64(words.slice(i, i + 3).join(" "));
    for (let bit = 0; bit < 64; bit++) v[bit]! += (h >> BigInt(bit)) & 1n ? 1 : -1;
  }
  let out = 0n;
  for (let bit = 0; bit < 64; bit++) if (v[bit]! > 0) out |= 1n << BigInt(bit);
  return out.toString(16).padStart(16, "0");
}

export function hamming(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

export const FUZZY_WINDOW_DAYS = 30;
export const JACCARD_MIN = 0.8;
export const SIMHASH_MAX = 3;

export interface ExistingJob {
  id: string;
  job_key: string;
  fuzzy_key: string;
  company: string | null;
  title: string | null;
  posted_at: string | null; // YYYY-MM-DD
  first_seen: string; // ISO
  description_hash: string | null; // simhash hex
  status: JobStatus;
  urls: string[]; // canonical urls of every sighting
}

export interface Candidate {
  url: string;
  title: string;
  company?: string | null;
  location?: string | null;
  postedAt?: string | null;
  description?: string | null;
}

export type MatchReason = "url" | "job_key" | "pair" | "fuzzy_key" | "similar";
export type IngestDecision =
  | { action: "insert"; jobKey: string; fuzzyKey: string; descriptionHash: string | null }
  | { action: "merge"; jobId: string; reason: MatchReason; locked: boolean }
  | { action: "skip_applied"; jobId?: string }
  | { action: "invalid"; error: string };

const dayMs = 86_400_000;
const dateOf = (j: { posted_at: string | null; first_seen: string }) =>
  Date.parse(j.posted_at ?? j.first_seen);

/**
 * Decide what to do with one incoming job against everything already stored (all sources, all runs).
 * Order: exact identity (6.1) first, then cross-source fuzzy matching (6.2).
 */
export function decideIngest(
  c: Candidate,
  existing: ExistingJob[],
  appliedPairs: Set<Pair> = new Set(),
): IngestDecision {
  let url: string, pair: Pair;
  try {
    [url, pair] = identity(c);
  } catch (e) {
    return { action: "invalid", error: (e as Error).message };
  }
  const jobKey = makeKey(c.company ?? null, c.title, c.url);
  const fk = fuzzyKey(c.company, c.title, c.location);
  const descHash =
    c.description && c.description.trim().length >= 80 ? simhash(c.description) : null;
  const merge = (j: ExistingJob, reason: MatchReason): IngestDecision => ({
    action: "merge",
    jobId: j.id,
    reason,
    locked: isLocked(j.status),
  });

  for (const j of existing) if (j.urls.includes(url)) return merge(j, "url");
  for (const j of existing) if (j.job_key === jobKey) return merge(j, "job_key");
  for (const j of existing) if (pairOf(j.company, j.title) === pair) return merge(j, "pair");

  const cDate = Date.parse(c.postedAt ?? "") || Date.now();
  for (const j of existing) {
    if (j.fuzzy_key === fk && Math.abs(dateOf(j) - cDate) <= FUZZY_WINDOW_DAYS * dayMs)
      return merge(j, "fuzzy_key");
  }
  const cCompany = normaliseCompany(c.company);
  const cTokens = titleTokens(c.title);
  for (const j of existing) {
    if (!descHash || !j.description_hash) continue;
    if (normaliseCompany(j.company) !== cCompany) continue;
    if (jaccard(cTokens, titleTokens(j.title)) < JACCARD_MIN) continue;
    if (hamming(descHash, j.description_hash) <= SIMHASH_MAX) return merge(j, "similar");
  }
  if (appliedPairs.has(pair)) return { action: "skip_applied" };
  return { action: "insert", jobKey, fuzzyKey: fk, descriptionHash: descHash };
}
