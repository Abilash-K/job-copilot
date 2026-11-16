/** Server-side fetch of a job URL for "manual add" (never called on links found inside descriptions). */
import { extractPosting, type ExtractedPosting } from "@jc/core";

const UA = "JobHuntCopilot/0.1 (personal job tracker; manual add)";
const PRIVATE_HOST =
  /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?f[cd][0-9a-f]{2}:)/i;

export function checkUrl(raw: string): URL {
  const u = new URL(raw);
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Only http(s) URLs are supported");
  if (PRIVATE_HOST.test(u.hostname)) throw new Error("That address is not allowed");
  return u;
}

async function get(url: string, fetchImpl: typeof fetch): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      signal: ctrl.signal,
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`The site answered HTTP ${res.status}`);
    const text = await res.text();
    return text.slice(0, 3_000_000);
  } finally {
    clearTimeout(t);
  }
}

const pick = (html: string, re: RegExp) =>
  html
    .match(re)?.[1]
    ?.replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim() || undefined;

/** LinkedIn public guest detail endpoint (full port of the linkedin-search connector lands in Phase 2). */
async function linkedin(id: string, fetchImpl: typeof fetch): Promise<ExtractedPosting> {
  const html = await get(
    `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`,
    fetchImpl,
  );
  return {
    title: pick(html, /<h2[^>]*top-card-layout__title[^>]*>([\s\S]*?)<\/h2>/i),
    company: pick(html, /<a[^>]*topcard__org-name-link[^>]*>([\s\S]*?)<\/a>/i),
    location: pick(html, /<span[^>]*topcard__flavor--bullet[^>]*>([\s\S]*?)<\/span>/i),
    descriptionHtml: html.match(
      /<div[^>]*show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/i,
    )?.[1],
    via: "meta",
  };
}

export async function fetchPosting(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ExtractedPosting> {
  const u = checkUrl(rawUrl);
  const li =
    u.hostname.endsWith("linkedin.com") &&
    (u.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d{6,})/)?.[1] ??
      u.searchParams.get("currentJobId"));
  if (li) return linkedin(li, fetchImpl);
  return extractPosting(await get(u.toString(), fetchImpl));
}
