/*
 * Ported from community-portals `portals/global/freehire-search/cli/src/helpers.ts`
 * (https://github.com/ai-job-search-dev/community-portals).
 * MIT License, Copyright (c) 2026 Mads Lorentzen and the community-portals contributors.
 *
 * Changes from upstream: `fetch`, `sleep` and the base URL are injected (no
 * process.env / globals, so it runs in Node and Deno), failures throw
 * `SourceError` with a contract code, and `parseWorkMode` is lifted from
 * `cli/src/cli.ts`. Reshaping and HTML-cleaning logic is kept verbatim.
 */

// Data source: the freehire.me public REST API (JSON, `{data, meta}` envelope).
// Reads are unauthenticated — no API key — and unlike the HTML-scraping portals
// there is no markup to parse: we fetch JSON and reshape it.

import { SourceError, USER_AGENT, type FetchLike } from "../index.js";

export const DEFAULT_BASE_URL = "https://freehire.me";
export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_RETRIES = 6;

/** Normalise a base URL (trailing slashes dropped), falling back to the hosted API. */
export function normalizeBaseUrl(raw: string | undefined): string {
  return ((raw ?? "").trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

/** The shared API response envelope: {data, meta, error}. */
export interface Envelope<T> {
  data: T;
  meta?: { total?: number; limit?: number; offset?: number };
  error?: string;
}

// The most apiGet sleeps across all retries of one request. Its own backoff
// schedule (500ms doubling to 8s, six retries) stays under it; a Retry-After
// that would push past it fails the request at once instead, so an outage still
// degrades this source quickly rather than outlasting the caller's timeout.
export const RETRY_BUDGET_MS = 30_000;

/**
 * The wait a 429/503 asks for via `Retry-After`, in ms, or null when absent or
 * unreadable. Accepts both RFC 9110 forms: delta-seconds and an HTTP-date.
 */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return null;
  return Math.max(date - now, 0);
}

export interface ApiDeps {
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  baseUrl?: string;
  /** Jitter source in [0, 1); defaults to Math.random. */
  random?: () => number;
}

export const realSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function isTimeoutError(e: unknown): boolean {
  return e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
}

function exhaustedCode(status: number): "rate_limited" | "bad_response" {
  return status === 429 ? "rate_limited" : "bad_response";
}

/**
 * GET a JSON envelope from the freehire API. Retries 429/5xx (transient server
 * states) with backoff, waiting at least as long as a `Retry-After` header asks
 * within a total budget of RETRY_BUDGET_MS; returns `null` on a 404. A
 * connection failure fails fast (SourceError "network", or "timeout" for the
 * 15 s abort) — no retry, so an outage degrades this source quickly rather
 * than hanging the caller (the graceful-degradation contract).
 */
export async function apiGet<T>(path: string, deps: ApiDeps): Promise<Envelope<T> | null> {
  const base = normalizeBaseUrl(deps.baseUrl);
  const url = `${base}${path}`;
  const random = deps.random ?? Math.random;
  let delay = 500;
  let waited = 0;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let response: Response;
    try {
      response = await deps.fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        redirect: "follow",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      // Connection refused / DNS failure / timeout: the API is unreachable.
      const msg = `could not reach the freehire API at ${base} (${e instanceof Error ? e.message : String(e)})`;
      throw new SourceError(isTimeoutError(e) ? "timeout" : "network", msg);
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt === MAX_RETRIES) {
        throw new SourceError(
          exhaustedCode(response.status),
          `freehire API request failed: ${response.status} ${response.statusText}`,
          response.status,
        );
      }
      const backoff = delay + Math.floor(random() * 500);
      const retryAfter = retryAfterMs(response.headers.get("Retry-After"));
      const wait = Math.max(backoff, retryAfter ?? 0);
      if (waited + wait > RETRY_BUDGET_MS) {
        throw new SourceError(
          exhaustedCode(response.status),
          `freehire API request failed: ${response.status} ${response.statusText}; ` +
            `the server asked to retry in ${Math.ceil(wait / 1000)}s, past this CLI's ${RETRY_BUDGET_MS / 1000}s retry budget`,
          response.status,
        );
      }
      await deps.sleep(wait);
      waited += wait;
      delay = Math.min(delay * 2, 8000);
      continue;
    }
    if (response.status === 404) return null;

    // Read the body once, tolerantly: an error response's JSON gives us its
    // `error` message; a 2xx must parse (a malformed one is surfaced, not swallowed).
    const body = (await response.json().catch(() => null)) as Envelope<T> | null;
    if (!response.ok) {
      const code =
        response.status === 401 ? "auth" : response.status === 403 ? "blocked" : "bad_response";
      throw new SourceError(
        code,
        body?.error || `freehire API request failed: ${response.status} ${response.statusText}`,
        response.status,
      );
    }
    if (!body) {
      throw new SourceError(
        "bad_response",
        "freehire API returned an unparseable response body",
        response.status,
      );
    }
    return body;
  }
  // Unreachable in practice; the loop returns or throws on the last attempt.
  throw new SourceError("bad_response", "freehire API request failed after retries");
}

/**
 * A freehire job — the fields this source reads (the wire shape carries more,
 * e.g. `closed_at`, `metros`, `is_tech`, `reality`; verified live 2026-11-16).
 */
export interface FreehireJob {
  public_slug: string;
  source: string;
  external_id: string;
  url: string;
  title: string;
  company: string;
  company_slug: string;
  location: string;
  description: string;
  skills: string[];
  work_mode?: string | null;
  regions: string[];
  countries: string[];
  cities: string[];
  posted_at: string | null;
  created_at: string | null;
  /** Non-null on a closed posting (served by /jobs/{slug}; documented in url-reference.md). */
  closed_at?: string | null;
  // Always present in the wire shape (an unenriched job serializes it as `{}`);
  // the individual fields are what may be absent.
  enrichment: {
    seniority?: string;
    category?: string;
    employment_type?: string;
    salary_min?: number;
    salary_max?: number;
    salary_currency?: string;
    salary_period?: string; // e.g. "year", "month"
  };
}

/**
 * A search result in the portal-skill contract shape. `id` is the public_slug
 * and `date` is the posting date as `YYYY-MM-DD`; missing values are `null`.
 *
 * `description` is the posting's full text in the format the search asked the API
 * for — the agent search endpoint hydrates it server-side, so it arrives already
 * rendered and is passed through verbatim rather than run through `cleanHtml`.
 */
export interface JobResult {
  id: string;
  title: string;
  company: string | null;
  company_slug: string | null;
  location: string | null;
  date: string | null;
  url: string;
  work_mode: string | null;
  regions: string[];
  countries: string[];
  skills: string[];
  description: string | null;
}

/** A job detail: the search result plus the cleaned description and enrichment. */
export interface JobDetailResult extends JobResult {
  cities: string[];
  seniority: string | null;
  category: string | null;
  employment_type: string | null;
  salary: string | null;
  description: string | null;
}

/**
 * The portal-contract date (`YYYY-MM-DD`) from the API's `posted_at`, which is
 * an ISO timestamp (`2026-07-06T00:00:00Z`). Null when absent or not a date.
 */
export function contractDate(value: string | null | undefined): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value ?? "");
  return m?.[1] ?? null;
}

/**
 * Reshape a freehire job into the contract search-result fields. The title comes
 * from the source ATS as indexed, which can carry HTML entities and stray
 * whitespace ("Intern - Fullstack &amp; AI Innovation "), so it is decoded and trimmed.
 */
export function toResult(j: FreehireJob): JobResult {
  return {
    id: j.public_slug,
    title: decodeHtmlEntities(j.title || "").trim() || "(untitled)",
    company: j.company || null,
    company_slug: j.company_slug || null,
    location: j.location || null,
    date: contractDate(j.posted_at),
    url: j.url,
    work_mode: j.work_mode || null,
    regions: j.regions ?? [],
    countries: j.countries ?? [],
    skills: j.skills ?? [],
    description: j.description ? visibleHtml(j.description) : null,
  };
}

/** Reshape a freehire job into the detail result (adds cleaned description + enrichment). */
export function toDetail(j: FreehireJob): JobDetailResult {
  const e = j.enrichment ?? {};
  return {
    ...toResult(j),
    cities: j.cities ?? [],
    seniority: e.seniority || null,
    category: e.category || null,
    employment_type: e.employment_type || null,
    salary: formatSalary(e),
    description: cleanHtml(j.description),
  };
}

/**
 * Human-readable salary line from the enrichment fields, or null when absent.
 * The period is kept when freehire records one ("INR 300000–300000/year"):
 * without it a yearly figure is indistinguishable from a monthly one.
 */
function formatSalary(e: FreehireJob["enrichment"]): string | null {
  if (e.salary_min == null && e.salary_max == null) return null;
  const cur = e.salary_currency ? `${e.salary_currency} ` : "";
  const per = e.salary_period ? `/${e.salary_period}` : "";
  if (e.salary_min != null && e.salary_max != null)
    return `${cur}${e.salary_min}–${e.salary_max}${per}`;
  return `${cur}${e.salary_min ?? e.salary_max}${per}`;
}

function numericEntity(cp: number): string {
  return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec: string) => numericEntity(parseInt(dec, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hex: string) => numericEntity(parseInt(hex, 16)))
    .replace(/&nbsp;/g, " ");
}

/**
 * Characters a reader of the posting never sees but a model reading this
 * output does: C0/C1 controls other than tab, newline and carriage return, the
 * soft hyphen, bidi marks/embeddings/overrides/isolates, zero-width characters
 * and invisible operators, the BOM, variation selectors, and Unicode tag
 * characters (U+E0000-E007F), which can spell out a whole hidden instruction.
 */
const INVISIBLE_CHARS =
  // Variation selectors are matched one by one on purpose (they are what we strip).
  // eslint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

/** Strip INVISIBLE_CHARS from every string in a result, recursively: the source's output boundary. */
export function stripInvisible<T>(value: T): T {
  if (typeof value === "string") return value.replace(INVISIBLE_CHARS, "") as T;
  if (Array.isArray(value)) return value.map(stripInvisible) as T;
  if (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripInvisible(v)])) as T;
  }
  return value;
}

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

/** Whether an opening tag's attributes keep it from rendering: `hidden`, or an inline style that hides it. */
function isHiddenTag(attrs: string): boolean {
  for (const m of attrs.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = (m[1] ?? "").toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    if (name === "hidden") return true;
    if (
      name === "style" &&
      /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)\b/i.test(value)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Drop markup a browser never renders - comments (including Word's
 * conditional ones), <script>/<style>/<template> blocks, and elements marked
 * hidden - before tags are stripped. A plain tag strip keeps their text, which
 * hands the model words the posting's reader never saw. CSS-only tricks
 * (off-screen, zero font size) need a renderer and are not caught here.
 */
export function visibleHtml(html: string): string {
  const src = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "");
  // One pass, collecting what is kept: slicing the string per hidden element
  // would make a page full of them quadratic.
  // Quote-aware, so a `>` or a close tag inside a quoted attribute is not markup.
  const tags = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[\s/](?:[^>"']|"[^"]*"|'[^']*')*)?)>/g;
  const kept: string[] = [];
  let from = 0;
  let m: RegExpExecArray | null;
  while ((m = tags.exec(src)) !== null) {
    if (m[1] || !m[3] || !isHiddenTag(m[3])) continue;
    const tag = (m[2] ?? "").toLowerCase();
    let end = tags.lastIndex;
    // HTML ignores `/>` on a non-void element, so it opens one like `>` does.
    if (!VOID_TAGS.has(tag)) {
      // Skip to the matching close tag, counting nested same-name elements. An
      // unclosed hidden element runs to the end: failing closed drops visible
      // text, failing open would leak the hidden text.
      end = src.length;
      let depth = 1;
      let s: RegExpExecArray | null;
      while ((s = tags.exec(src)) !== null) {
        if ((s[2] ?? "").toLowerCase() !== tag) continue;
        depth += s[1] ? -1 : 1;
        if (depth === 0) {
          end = tags.lastIndex;
          break;
        }
      }
    }
    kept.push(src.slice(from, m.index));
    from = end;
    tags.lastIndex = end;
  }
  kept.push(src.slice(from));
  return kept.join("");
}

/**
 * Strip a freehire description's HTML into readable prose: block/line-break tags
 * become newlines, entities are decoded, tags removed. Null for empty input.
 */
export function cleanHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  const withBreaks = visibleHtml(html)
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|ul|ol|div|h\d)>/gi, "\n");
  const text = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text || null;
}

const FREEHIRE_HOST = /(^|\.)freehire\.me$/i;

/** True for freehire.me, any of its subdomains, or the configured self-hosted base URL's host. */
function isFreehireHost(host: string, baseUrl: string): boolean {
  if (FREEHIRE_HOST.test(host)) return true;
  try {
    const self = new URL(baseUrl).hostname.toLowerCase();
    return host === self || host.endsWith(`.${self}`);
  } catch {
    return false;
  }
}

/**
 * Extract a freehire public slug from a bare slug or a freehire `/jobs/<slug>` URL.
 *
 * A URL on any other host is rejected: a freehire search result's own `url` is
 * the employer's apply link (e.g. Greenhouse), and reducing it to its last path
 * segment would ask the API for a slug that never existed. URLs are parsed for
 * real, so look-alike hosts (freehire.me.evil.io) and userinfo tricks
 * (freehire.me@evil.io) fall on the reject side; the self-hosted base URL's
 * host (upstream: FREEHIRE_API_URL) is accepted.
 */
export function normalizeSlug(input: string, baseUrl: string = DEFAULT_BASE_URL): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const hasScheme = /^https?:\/\//i.test(trimmed);
  if (hasScheme || /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(hasScheme ? trimmed : `https://${trimmed}`);
    } catch {
      return null;
    }
    if (!isFreehireHost(parsed.hostname.toLowerCase(), normalizeBaseUrl(baseUrl))) return null;
    const m = parsed.pathname.match(/^\/jobs\/([a-z0-9][a-z0-9-]*)\/?$/i);
    return m?.[1] ?? null;
  }
  // A bare slug: lowercase alphanumerics and hyphens (no path/scheme).
  if (/^[a-z0-9][a-z0-9-]*$/i.test(trimmed)) return trimmed;
  return null;
}

const WORK_MODES = ["remote", "hybrid", "onsite"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

/**
 * Map a work-mode request to the `work_mode` facet (upstream cli.ts `parseWorkMode`).
 * `true` is the documented "remote" shortcut. Comma-separated values are OR: each
 * item is normalised (`on-site` -> `onsite`) and re-joined. An unknown item is
 * rejected (the API treats it as a filter that matches nothing) and `bad` names it.
 */
export function parseWorkMode(raw: string | boolean | undefined): { value?: string; bad?: string } {
  if (raw === undefined || raw === false) return {};
  if (raw === true) return { value: "remote" };
  if (!raw.trim()) return { bad: raw };
  const modes: WorkMode[] = [];
  for (const item of raw.split(",")) {
    const token = item.trim();
    if (!token) continue;
    switch (token.toLowerCase()) {
      case "remote":
        modes.push("remote");
        break;
      case "hybrid":
        modes.push("hybrid");
        break;
      case "onsite":
      case "on-site":
        modes.push("onsite");
        break;
      default:
        return { bad: token };
    }
  }
  return modes.length > 0 ? { value: modes.join(",") } : { bad: raw.trim() };
}

/** Narrow a wire `work_mode` to the RawJob union, or undefined. */
export function asWorkMode(value: string | null | undefined): WorkMode | undefined {
  const v = (value ?? "").toLowerCase();
  return (WORK_MODES as readonly string[]).includes(v) ? (v as WorkMode) : undefined;
}
