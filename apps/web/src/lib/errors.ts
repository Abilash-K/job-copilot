/**
 * One place that turns any error (fetch, Supabase/PostgREST, Edge Function, our own) into a short,
 * human message, and one way to show it: a toast. Raw details go to the console for debugging.
 */
import { toast } from "sonner";

type AnyErr =
  { message?: string; code?: string; status?: number; name?: string } | null | undefined;

export function friendlyError(e: unknown): string {
  const err = e as AnyErr;
  const msg = (err?.message ?? (typeof e === "string" ? e : "")).trim();
  const code = err?.code ?? "";
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (/GITHUB_DISPATCH_TOKEN|GITHUB_REPO/.test(msg))
    return "Fetching isn't set up yet: the GitHub token (GITHUB_DISPATCH_TOKEN) is missing in Supabase.";
  if (/GitHub dispatch failed: HTTP 40[13]/.test(msg))
    return "GitHub rejected the request. The dispatch token needs Actions: Read and write on this repo.";
  if (/GitHub dispatch failed: HTTP 404/.test(msg))
    return "GitHub couldn't find the runner workflow. Check GITHUB_REPO and that runner.yml is on main.";
  if (/Apify budget reached/.test(msg)) return msg;
  if (offline || /failed to fetch|networkerror|load failed|network request failed/i.test(msg))
    return "Can't reach the server. Check your connection and try again.";
  if (
    /jwt expired|invalid jwt|not authenticated|unauthorized|401/i.test(msg) ||
    code === "PGRST301"
  )
    return "Your session has expired. Sign in again.";
  if (code === "42501" || /row-level security|permission denied/i.test(msg))
    return "You don't have permission to do that.";
  if (code === "23505" || /duplicate key/i.test(msg)) return "That already exists.";
  if (code === "not_found" || code === "PGRST116") return "Not found. It may have been removed.";
  if (/rate limit|429|too many requests/i.test(msg))
    return "Too many requests. Wait a minute and try again.";
  if (/timeout|timed out/i.test(msg)) return "That took too long. Try again.";
  if (/^5\d\d\b|internal server error|edge function returned a non-2xx/i.test(msg))
    return "The server had a problem. Try again in a moment.";
  return msg || "Something went wrong. Try again.";
}

/** Show an error toast. `title` says what failed ("Couldn't save settings"); the description says why. */
export function notifyError(e: unknown, title = "Something went wrong") {
  console.error(title, e);
  toast.error(title, { description: friendlyError(e), id: `${title}:${friendlyError(e)}` });
}

/** Per-mutation copy for the global handlers (TanStack Query `meta`). */
export interface MutationMeta extends Record<string, unknown> {
  /** Toast title when the mutation fails. Default "Something went wrong". */
  errorTitle?: string;
  /** Toast shown when it succeeds (omit for none). */
  success?: string;
  /** Don't toast errors (the caller shows them in context, e.g. a form field). */
  silentError?: boolean;
}
