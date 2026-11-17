/** Phase 2 data access: settings, runs, source health, spend, watchlist, "Fetch now". */
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { parseSettings, type AppSettings } from "@jc/core/browser";
import { supabase } from "./supabase";

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export const SOURCE_IDS = [
  "watchlist",
  "linkedin",
  "adzuna",
  "freehire",
  "apify-naukri",
  "apify-indeed",
  "apify-wellfound",
  "apify-linkedin",
] as const;
export type SourceKey = (typeof SOURCE_IDS)[number];

export const SOURCE_NAMES: Record<string, string> = {
  watchlist: "Company career pages",
  linkedin: "LinkedIn",
  adzuna: "Adzuna",
  freehire: "Freehire",
  "apify-naukri": "Naukri",
  "apify-indeed": "Indeed",
  "apify-wellfound": "Wellfound",
  "apify-linkedin": "LinkedIn backup",
  manual: "Added by you",
};

// ---------------------------------------------------------------- settings

export interface SettingsBundle {
  userId: string;
  /** False until search settings have been saved once (onboarding). */
  saved: boolean;
  settings: AppSettings;
  weights: { technical: number; experience: number; behavioral: number; career: number };
}

export async function getSettings(): Promise<SettingsBundle | null> {
  const p = check(await db().from("profiles").select("user_id,filters,weights").maybeSingle()) as {
    user_id: string;
    filters: unknown;
    weights: SettingsBundle["weights"] | null;
  } | null;
  if (!p) return null;
  return {
    userId: p.user_id,
    saved: p.filters !== null && p.filters !== undefined,
    settings: parseSettings(p.filters),
    weights: p.weights ?? { technical: 30, experience: 25, behavioral: 15, career: 30 },
  };
}

export async function saveSettings(
  userId: string,
  settings: AppSettings,
  weights: SettingsBundle["weights"],
) {
  check(
    await db()
      .from("profiles")
      .update({ filters: settings, weights, updated_at: new Date().toISOString() })
      .eq("user_id", userId),
  );
}

// ---------------------------------------------------------------- runs + health

export interface RunRow {
  id: string;
  kind: string;
  trigger: string;
  status: string;
  sources: string[] | null;
  started_at: string | null;
  finished_at: string | null;
  stats: {
    fetched?: number;
    new?: number;
    dupes?: number;
    filtered?: number;
    scored?: number;
    queued?: number;
    errors?: string[];
  } | null;
  progress: Record<
    string,
    {
      fetched: number;
      new: number;
      dupes: number;
      filtered: number;
      errors: string[];
      skipped?: string;
    }
  > | null;
  log: string | null;
}

export async function listRuns(limit = 30): Promise<RunRow[]> {
  return check(
    await db()
      .from("runs")
      .select("id,kind,trigger,status,sources,started_at,finished_at,stats,progress,log")
      .order("started_at", { ascending: false, nullsFirst: false })
      .limit(limit),
  ) as RunRow[];
}

export interface SourceStateRow {
  source: string;
  status: string;
  last_run_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  consecutive_errors: number;
  consecutive_empty: number;
}

export interface SourceHealth extends Partial<SourceStateRow> {
  source: string;
  itemsThisWeek: number;
}

export async function listSourceHealth(): Promise<SourceHealth[]> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [state, seen] = await Promise.all([
    db()
      .from("source_state")
      .select(
        "source,status,last_run_at,last_success_at,last_error,consecutive_errors,consecutive_empty",
      ),
    db().from("job_sources").select("source").gte("seen_at", since).limit(5000),
  ]);
  const rows = check(state) as SourceStateRow[];
  const counts = new Map<string, number>();
  for (const r of check(seen) as { source: string }[])
    counts.set(r.source, (counts.get(r.source) ?? 0) + 1);
  return SOURCE_IDS.map((source) => ({
    source,
    ...rows.find((r) => r.source === source),
    itemsThisWeek: counts.get(source) ?? 0,
  }));
}

export interface Spend {
  month: string;
  spent: number;
  bySource: Record<string, number>;
  projected: number;
}

export async function getApifySpend(): Promise<Spend> {
  const month = new Date().toISOString().slice(0, 7);
  const rows = check(
    await db().from("apify_spend").select("source,cost_usd").eq("month", month),
  ) as {
    source: string;
    cost_usd: number;
  }[];
  const bySource = Object.fromEntries(rows.map((r) => [r.source, Number(r.cost_usd)]));
  const spent = rows.reduce((s, r) => s + Number(r.cost_usd), 0);
  const now = new Date();
  const days = new Date(now.getUTCFullYear(), now.getUTCMonth() + 1, 0).getDate();
  return { month, spent, bySource, projected: (spent / Math.max(1, now.getUTCDate())) * days };
}

export async function getLlmUsageToday(): Promise<number> {
  const day = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const r = check(await db().from("llm_usage").select("requests").eq("day", day).maybeSingle()) as {
    requests: number;
  } | null;
  return r?.requests ?? 0;
}

export async function fetchNow(sources: "all" | string[] = "all") {
  const { data, error } = await db().functions.invoke("dispatch-run", {
    body: { kind: "fetch", sources },
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx
      ? ((await ctx.json().catch(() => null)) as { error?: string } | null)?.error
      : null;
    throw new Error(msg ?? error.message);
  }
  return data as {
    dispatched: { runs: { id: string; sources: string[]; via: string }[]; notes: string[] }[];
  };
}

/** Live updates: refresh run/health queries whenever runs or source_state change (Supabase Realtime). */
export function useLiveRuns() {
  const qc = useQueryClient();
  useEffect(() => {
    if (!supabase) return;
    const ch = supabase
      .channel("runs-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "runs" }, () => {
        qc.invalidateQueries({ queryKey: ["runs"] });
        qc.invalidateQueries({ queryKey: ["cards"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "source_state" }, () =>
        qc.invalidateQueries({ queryKey: ["health"] }),
      )
      .subscribe();
    return () => {
      supabase?.removeChannel(ch);
    };
  }, [qc]);
}

// ---------------------------------------------------------------- watchlist

export interface WatchRow {
  id: string;
  company: string;
  ats: "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable";
  board_slug: string;
  careers_url: string | null;
  enabled: boolean;
  last_polled: string | null;
  last_error: string | null;
}

export async function listWatchlist(): Promise<WatchRow[]> {
  return check(
    await db()
      .from("watchlist")
      .select("id,company,ats,board_slug,careers_url,enabled,last_polled,last_error")
      .order("company"),
  ) as WatchRow[];
}
export async function addWatch(
  w: Pick<WatchRow, "company" | "ats" | "board_slug"> & { careers_url?: string },
) {
  check(
    await db()
      .from("watchlist")
      .insert({ ...w, enabled: true }),
  );
}
export async function updateWatch(id: string, patch: Partial<WatchRow>) {
  check(await db().from("watchlist").update(patch).eq("id", id));
}
export async function deleteWatch(id: string) {
  check(await db().from("watchlist").delete().eq("id", id));
}

// ---------------------------------------------------------------- watchlist growth (Phase 4)

export interface DetectedRow {
  url: string;
  ok: boolean;
  ats?: WatchRow["ats"];
  boardSlug?: string;
  /** The ATS feed was too slow to confirm the board. */
  unconfirmed?: boolean;
  company: string;
  error?: string;
}

/** Detect ATS + board slug for careers URLs (server-side; ≤ 10 per call, so callers batch). */
export async function detectAts(
  lines: { url: string; company?: string }[],
): Promise<DetectedRow[]> {
  const { data, error } = await db().functions.invoke("jobs", {
    body: { action: "detect_ats", lines },
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx
      ? ((await ctx.json().catch(() => null)) as { error?: string } | null)?.error
      : null;
    throw new Error(msg ?? error.message);
  }
  return (data as { results: DetectedRow[] }).results;
}

// ---------------------------------------------------------------- health alerts (Phase 4)

/** Runs in a row with 0 results or a total failure before a source turns red. */
export const RED_AFTER = 2;

/** Red badge: 0 results or errors 2 runs in a row, blocked in the cloud, or actor output broken. */
export function isRed(h: Partial<SourceStateRow>): boolean {
  return (
    (h.consecutive_errors ?? 0) >= RED_AFTER ||
    (h.consecutive_empty ?? 0) >= RED_AFTER ||
    h.status === "blocked_in_cloud" ||
    h.status === "schema_mismatch"
  );
}

export function sourceEnabled(s: AppSettings, id: string): boolean {
  if (id === "watchlist") return s.sources.watchlist.enabled;
  if (id === "linkedin") return s.sources.linkedin.enabled;
  if (id === "adzuna") return s.sources.adzuna.enabled;
  if (id === "freehire") return s.sources.freehire.enabled;
  const site = id.replace("apify-", "") as "naukri" | "indeed" | "wellfound" | "linkedin";
  return Boolean(s.sources.apify[site]?.enabled && s.sources.apify[site]?.actorId);
}
