import { SourceError, USER_AGENT, type FetchLike } from "../index.js";

export const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export interface RequestOptions {
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  timeoutMs: number;
  conditional?: { etag?: string | null; lastModified?: string | null };
  accept?: string;
  /** Retries on 429/5xx (default 2), exponential backoff starting at 2 s. */
  retries?: number;
}

export type FetchOutcome<T> =
  | { notModified: true; etag?: string; lastModified?: string }
  | { notModified: false; data: T; etag?: string; lastModified?: string };

function headerOrUndefined(res: Response, name: string): string | undefined {
  const v = res.headers?.get(name);
  return v ? v : undefined;
}

async function rawRequest(url: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: opts.accept ?? "application/json",
  };
  if (opts.conditional?.etag) headers["If-None-Match"] = opts.conditional.etag;
  if (opts.conditional?.lastModified) headers["If-Modified-Since"] = opts.conditional.lastModified;

  const retries = opts.retries ?? 2;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      const init: RequestInit = { headers, redirect: "follow" };
      if (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal) {
        init.signal = AbortSignal.timeout(opts.timeoutMs);
      }
      res = await opts.fetch(url, init);
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        throw new SourceError("timeout", `Timed out after ${opts.timeoutMs} ms: ${url}`);
      }
      throw new SourceError(
        "network",
        `Network error for ${url}: ${(err as Error)?.message ?? err}`,
      );
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < retries) {
      await opts.sleep(2000 * 2 ** attempt);
      continue;
    }
    return res;
  }
}

function errorFor(res: Response, url: string): SourceError {
  const s = res.status;
  if (s === 404) return new SourceError("not_found", `Not found (bad board slug?): ${url}`, s);
  if (s === 401) return new SourceError("auth", `Unauthorized: ${url}`, s);
  if (s === 403) return new SourceError("blocked", `Forbidden: ${url}`, s);
  if (s === 429) return new SourceError("rate_limited", `Rate limited after retries: ${url}`, s);
  if (s >= 500) return new SourceError("network", `Server error ${s}: ${url}`, s);
  return new SourceError("bad_response", `Unexpected HTTP ${s}: ${url}`, s);
}

/** GET a JSON feed with our UA, optional conditional headers, retry on 429/5xx, typed SourceErrors. */
export async function getJson<T = unknown>(
  url: string,
  opts: RequestOptions,
): Promise<FetchOutcome<T>> {
  const res = await rawRequest(url, opts);
  const etag = headerOrUndefined(res, "etag");
  const lastModified = headerOrUndefined(res, "last-modified");
  if (res.status === 304) {
    return {
      notModified: true,
      etag: etag ?? opts.conditional?.etag ?? undefined,
      lastModified: lastModified ?? opts.conditional?.lastModified ?? undefined,
    };
  }
  if (!res.ok) throw errorFor(res, url);
  const text = await res.text();
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    throw new SourceError("bad_response", `Unparsable JSON from ${url}`, res.status);
  }
  return { notModified: false, data, etag, lastModified };
}

/** GET an HTML page (detectAts). Returns null on any non-2xx. */
export async function getText(url: string, opts: RequestOptions): Promise<string | null> {
  const res = await rawRequest(url, { ...opts, accept: "text/html,application/xhtml+xml" });
  if (!res.ok) return null;
  return res.text();
}

/** Spread-able validators (omits undefined keys). */
export function validators(r: { etag?: string; lastModified?: string }): {
  etag?: string;
  lastModified?: string;
} {
  return {
    ...(r.etag ? { etag: r.etag } : {}),
    ...(r.lastModified ? { lastModified: r.lastModified } : {}),
  };
}
