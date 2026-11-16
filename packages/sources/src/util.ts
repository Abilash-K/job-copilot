import { SourceError, USER_AGENT, type FetchLike } from "./index.js";

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** GET/POST JSON with timeout + exponential backoff (with jitter) on 429/5xx. */
export async function fetchJson<T>(
  url: string,
  opts: {
    fetch?: FetchLike;
    init?: RequestInit;
    retries?: number;
    timeoutMs?: number;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<T> {
  const f = opts.fetch ?? (globalThis.fetch as FetchLike);
  const retries = opts.retries ?? 3;
  const wait = opts.sleep ?? sleep;
  let lastStatus: number | undefined;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30_000);
    let res: Response;
    try {
      res = await f(url, {
        ...opts.init,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          ...(opts.init?.headers ?? {}),
        },
        signal: ctrl.signal,
      });
    } catch (e) {
      clearTimeout(t);
      if ((e as Error).name === "AbortError")
        throw new SourceError("timeout", `Timed out: ${redact(url)}`);
      throw new SourceError("network", `${(e as Error).message}: ${redact(url)}`);
    }
    clearTimeout(t);
    lastStatus = res.status;
    if (res.ok) {
      try {
        return (await res.json()) as T;
      } catch {
        throw new SourceError("bad_response", `Unparsable JSON from ${redact(url)}`, res.status);
      }
    }
    if (res.status === 401 || res.status === 403)
      throw new SourceError("auth", `HTTP ${res.status} from ${redact(url)}`, res.status);
    if (res.status === 404) throw new SourceError("not_found", `HTTP 404 from ${redact(url)}`, 404);
    if (res.status !== 429 && res.status < 500) {
      throw new SourceError(
        "bad_response",
        `HTTP ${res.status} from ${redact(url)}: ${(await res.text()).slice(0, 200)}`,
        res.status,
      );
    }
    if (attempt < retries) await wait(2 ** attempt * 1000 + Math.random() * 500);
  }
  throw new SourceError(
    lastStatus === 429 ? "rate_limited" : "bad_response",
    `HTTP ${lastStatus} after retries: ${redact(url)}`,
    lastStatus,
  );
}

/** Strip credentials from URLs before they reach logs/errors. */
export const redact = (url: string) => url.replace(/((?:app_key|app_id|token)=)[^&]+/gi, "$1***");

export const isoDate = (v: unknown): string | undefined => {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const d = new Date(typeof v === "number" && v < 1e12 ? v * 1000 : v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

export function workModeOf(
  ...texts: (string | undefined | null)[]
): "remote" | "hybrid" | "onsite" | undefined {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  if (/\bhybrid\b/.test(t)) return "hybrid";
  if (/\bremote\b|work from home|\bwfh\b/.test(t)) return "remote";
  if (/\bon-?site\b|in office|in-office/.test(t)) return "onsite";
  return undefined;
}
