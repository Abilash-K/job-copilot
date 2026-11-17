/**
 * Fetch + rank orchestration (spec sections 4, 7, 10). Runtime-neutral: used by the Node runner
 * (GitHub Actions / local) and by the Edge Function that polls the watchlist.
 * Per source: take a short lease (no double-fetch), apply the recency window, run every query, ingest
 * (dedupe → pre-filter → detail → store), update health; then rank new jobs under the daily LLM budget.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ingestRaw,
  parseSettings,
  rankJobs,
  SupabaseRepo,
  type AppSettings,
  type LlmLike,
} from "@jc/core";
import {
  createAdzunaSource,
  createApifySource,
  createFreehireSource,
  createLinkedInSource,
  createWatchlistSource,
  SourceError,
  type BudgetLedger,
  type FetchLike,
  type JobSource,
  type RawJob,
  type SourceId,
} from "@jc/sources";

export const FREE_SOURCES: SourceId[] = ["linkedin", "adzuna", "freehire"];
export const APIFY_SOURCES: SourceId[] = ["apify-naukri", "apify-indeed", "apify-wellfound"];
export const ALL_SOURCES: SourceId[] = ["watchlist", ...FREE_SOURCES, ...APIFY_SOURCES];

export interface RunEnv {
  ADZUNA_APP_ID?: string;
  ADZUNA_APP_KEY?: string;
  APIFY_TOKEN?: string;
  APIFY_MONTHLY_BUDGET_USD?: string;
}

export interface SourceStats {
  fetched: number;
  new: number;
  dupes: number;
  filtered: number;
  closed: number;
  errors: string[];
  skipped?: string;
}

export interface RunResult {
  runId: string;
  sources: Record<string, SourceStats>;
  rank: {
    scored: number;
    excluded: number;
    queued: number;
    requests: number;
    errors: string[];
  } | null;
}

const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);
const dayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export function supabaseLedger(db: SupabaseClient, userId: string, runId: string): BudgetLedger {
  return {
    async spentThisMonth() {
      const { data, error } = await db
        .from("source_usage")
        .select("cost_usd")
        .eq("user_id", userId)
        .eq("month", monthKey());
      if (error) throw new Error(error.message);
      return (data ?? []).reduce((s, r) => s + Number(r.cost_usd ?? 0), 0);
    },
    async record(e) {
      const { error } = await db.from("source_usage").insert({
        user_id: userId,
        source: e.source,
        run_id: runId,
        provider_run_id: e.providerRunId,
        items: e.items,
        cost_usd: e.costUsd,
        month: monthKey(),
      });
      if (error) throw new Error(error.message);
    },
  };
}

export async function buildSources(
  db: SupabaseClient,
  userId: string,
  runId: string,
  settings: AppSettings,
  env: RunEnv,
  fetchImpl?: FetchLike,
): Promise<Partial<Record<SourceId, JobSource>>> {
  const s = settings.sources;
  const out: Partial<Record<SourceId, JobSource>> = {};
  if (s.linkedin.enabled) out.linkedin = createLinkedInSource({ fetch: fetchImpl });
  if (s.freehire.enabled) out.freehire = createFreehireSource({ fetch: fetchImpl });
  if (s.adzuna.enabled && env.ADZUNA_APP_ID && env.ADZUNA_APP_KEY) {
    out.adzuna = createAdzunaSource({
      appId: env.ADZUNA_APP_ID,
      appKey: env.ADZUNA_APP_KEY,
      fetch: fetchImpl,
    });
  }
  if (s.watchlist.enabled) {
    const { data } = await db
      .from("watchlist")
      .select("id,company,ats,board_slug,last_etag")
      .eq("user_id", userId)
      .eq("enabled", true);
    if (data?.length) {
      out.watchlist = createWatchlistSource(
        data.map((w) => ({
          company: w.company,
          ats: w.ats,
          boardSlug: w.board_slug,
          lastEtag: w.last_etag,
        })),
        {
          titleKeywords: settings.titleRequired.length ? settings.titleRequired : ["analyst"],
          locations: settings.locations,
        },
        {
          fetch: fetchImpl,
          // Persist per-company ETag / last poll / last error (spec 4.3 conditional requests).
          onResult: async (entry, outcome) => {
            const row = data.find(
              (w) => w.company === entry.company && w.board_slug === entry.boardSlug,
            );
            if (!row) return;
            await db
              .from("watchlist")
              .update(
                outcome.ok
                  ? {
                      last_polled: new Date().toISOString(),
                      last_etag: outcome.result.etag ?? row.last_etag,
                      last_error: null,
                    }
                  : {
                      last_polled: new Date().toISOString(),
                      last_error: `${outcome.error.code}: ${outcome.error.message}`.slice(0, 500),
                    },
              )
              .eq("id", row.id);
          },
        },
      );
    }
  }
  const cap = Math.min(
    Number(env.APIFY_MONTHLY_BUDGET_USD ?? s.apify.monthlyBudgetUsd),
    s.apify.monthlyBudgetUsd,
  );
  for (const site of ["naukri", "indeed", "wellfound"] as const) {
    const cfg = s.apify[site];
    if (cfg.enabled && cfg.actorId && env.APIFY_TOKEN) {
      out[`apify-${site}`] = createApifySource({
        token: env.APIFY_TOKEN,
        site,
        config: cfg,
        monthlyCapUsd: cap,
        ledger: supabaseLedger(db, userId, runId),
        fetch: fetchImpl,
      });
    }
  }
  return out;
}

const toInput = (r: RawJob) => ({
  source: r.source,
  sourceJobId: r.sourceJobId ?? null,
  url: r.url,
  title: r.title,
  company: r.company,
  location: r.location ?? null,
  workMode: r.workMode ?? null,
  postedAt: r.postedAt ?? null,
  deadline: r.deadline ?? null,
  employmentType: r.employmentType ?? null,
  salary: r.salary ?? null,
  description: r.description ?? null,
  active: r.active,
});

export async function runForUser(opts: {
  db: SupabaseClient;
  userId: string;
  sources: SourceId[];
  trigger: "cron" | "manual" | "local";
  runId?: string;
  llm: LlmLike | null;
  env: RunEnv;
  fetch?: FetchLike;
  log?: (line: string) => void;
  /** Stop starting new work after this many ms (Edge Function wall-clock). */
  deadlineMs?: number;
}): Promise<RunResult> {
  const { db, userId } = opts;
  const t0 = Date.now();
  const lines: string[] = [];
  const log = (l: string) => {
    lines.push(`${new Date().toISOString()} ${l}`);
    opts.log?.(l);
  };
  const outOfTime = () => opts.deadlineMs !== undefined && Date.now() - t0 > opts.deadlineMs;

  const { data: profile } = await db
    .from("profiles")
    .select("filters")
    .eq("user_id", userId)
    .maybeSingle();
  const settings = parseSettings(profile?.filters);

  // Runs left "running"/"queued" by a crashed or timed-out process are marked failed after 30 minutes.
  await db
    .from("runs")
    .update({
      status: "failed",
      log: "Stale: the process stopped before finishing (timeout or crash).",
      finished_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .in("status", ["running", "queued"])
    .lt("started_at", new Date(Date.now() - 30 * 60_000).toISOString());

  let runId = opts.runId;
  if (runId) {
    await db
      .from("runs")
      .update({ status: "running", started_at: new Date().toISOString(), sources: opts.sources })
      .eq("id", runId);
  } else {
    const { data, error } = await db
      .from("runs")
      .insert({
        user_id: userId,
        kind: "fetch",
        trigger: opts.trigger,
        status: "running",
        started_at: new Date().toISOString(),
        sources: opts.sources,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    runId = data.id as string;
  }

  const repo = new SupabaseRepo(db, userId);
  const available = await buildSources(db, userId, runId, settings, opts.env, opts.fetch);
  const result: RunResult = { runId, sources: {}, rank: null };
  const newIds: string[] = [];

  const progress = async (status = "running") => {
    const total = Object.values(result.sources);
    await db
      .from("runs")
      .update({
        status,
        progress: result.sources,
        stats: {
          fetched: total.reduce((s, x) => s + x.fetched, 0),
          new: total.reduce((s, x) => s + x.new, 0),
          dupes: total.reduce((s, x) => s + x.dupes, 0),
          filtered: total.reduce((s, x) => s + x.filtered, 0),
          scored: result.rank?.scored ?? 0,
          queued: result.rank?.queued ?? 0,
          errors: total.flatMap((x) => x.errors).slice(0, 20),
        },
        log: lines.join("\n").slice(-20000),
        ...(status !== "running" ? { finished_at: new Date().toISOString() } : {}),
      })
      .eq("id", runId);
  };

  for (const id of opts.sources) {
    const st: SourceStats = { fetched: 0, new: 0, dupes: 0, filtered: 0, closed: 0, errors: [] };
    result.sources[id] = st;
    const src = available[id];
    if (!src) {
      st.skipped = "disabled or not configured";
      continue;
    }
    if (outOfTime()) {
      st.skipped = "out of time";
      continue;
    }
    const { data: got } = await db.rpc("claim_source", {
      p_user: userId,
      p_source: id,
      ttl_seconds: 1200,
    });
    if (!got) {
      st.skipped = "another run is fetching this source";
      log(`${id}: locked, skipped`);
      continue;
    }
    const { data: state } = await db
      .from("source_state")
      .select("*")
      .eq("user_id", userId)
      .eq("source", id)
      .single();
    const today = dayIST();
    const runsToday = state?.runs_today_date === today ? (state.runs_today as number) : 0;
    try {
      if (id === "linkedin" && runsToday >= settings.sources.linkedin.maxRunsPerDay) {
        st.skipped = `daily limit (${settings.sources.linkedin.maxRunsPerDay} runs) reached`;
        continue;
      }
      // Recency window: since the last successful run (min 1 day), capped by maxJobAgeDays.
      const since = state?.last_window_end ? Date.parse(state.last_window_end) : 0;
      const days = since
        ? Math.max(1, Math.ceil((Date.now() - since) / 86_400_000))
        : settings.maxJobAgeDays;
      const postedWithinDays = Math.min(days, settings.maxJobAgeDays);

      let blocked = false;
      (src as { resetRun?: () => void }).resetRun?.();
      const queries =
        id === "watchlist"
          ? [{ query: "", location: "", remote: false }]
          : id === "linkedin"
            ? // ≤ 4 queries per run (decision 4): every query for Chennai; remote-India comes from the other sources.
              settings.queries.slice(0, settings.sources.linkedin.maxQueries).map((q) => ({
                query: q,
                location: settings.sources.linkedin.location,
                remote: false,
              }))
            : settings.queries.flatMap((q) =>
                settings.searchLocations.map((l) => ({ query: q, ...l })),
              );
      for (const q of queries) {
        if (outOfTime()) break;
        let raws: RawJob[] = [];
        try {
          raws = await src.search({
            query: q.query,
            location: q.location,
            remote: q.remote,
            postedWithinDays,
            maxResults: 25,
          });
        } catch (e) {
          const err = e as SourceError;
          st.errors.push(`${q.query || id}: ${err.message}`);
          if (err.code === "blocked") blocked = true;
          if (err.code === "budget_exceeded" || err.code === "blocked" || err.code === "auth")
            break;
          continue;
        }
        st.fetched += raws.length;
        for (const raw of raws) {
          const r = await ingestRaw(repo, toInput(raw), {
            filters: settings,
            detail: src.detail ? async () => toInput(await src.detail!(raw)) : undefined,
          }).catch((e: Error) => ({ outcome: "invalid" as const, error: e.message }));
          if (r.outcome === "new") {
            st.new++;
            newIds.push(r.jobId);
          } else if (r.outcome === "duplicate" || r.outcome === "applied") st.dupes++;
          else if (r.outcome === "filtered") st.filtered++;
          else if (r.outcome === "closed") st.closed++;
          else if (r.outcome === "invalid") st.errors.push(r.error);
        }
      }
      const failedAll = st.errors.length > 0 && st.fetched === 0;
      const budget = st.errors.some((e) => e.includes("Apify budget"));
      const empty = st.fetched === 0 && !failedAll;
      const consecutiveEmpty = empty ? (state?.consecutive_empty ?? 0) + 1 : 0;
      const status = budget
        ? "budget_paused"
        : blocked || (id === "linkedin" && consecutiveEmpty >= 2)
          ? "blocked_in_cloud"
          : failedAll || consecutiveEmpty >= 2
            ? "degraded"
            : "ok";
      await db
        .from("source_state")
        .update({
          status,
          last_run_at: new Date().toISOString(),
          ...(failedAll
            ? {}
            : {
                last_success_at: new Date().toISOString(),
                last_window_end: new Date(t0).toISOString(),
              }),
          last_error: st.errors[0] ?? null,
          consecutive_errors: failedAll ? (state?.consecutive_errors ?? 0) + 1 : 0,
          consecutive_empty: consecutiveEmpty,
          runs_today: runsToday + 1,
          runs_today_date: today,
        })
        .eq("user_id", userId)
        .eq("source", id);
      log(
        `${id}: fetched ${st.fetched}, new ${st.new}, dupes ${st.dupes}, filtered ${st.filtered}, errors ${st.errors.length} → ${status}`,
      );
    } finally {
      await db.rpc("release_source", { p_user: userId, p_source: id });
      await progress();
    }
  }

  // Rank: this run's new jobs plus anything still waiting from earlier runs.
  if (opts.llm && !outOfTime()) {
    const { data: waiting } = await db
      .from("jobs")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "new")
      .order("first_seen")
      .limit(200);
    const ids = [...new Set([...newIds, ...(waiting ?? []).map((w) => w.id as string)])];
    if (ids.length) {
      result.rank = await rankJobs(repo, opts.llm, ids, {
        batchSize: settings.llmBatchSize,
        reserve: async (n) => {
          const { data, error } = await db.rpc("reserve_llm_requests", {
            p_user: userId,
            p_n: n,
            p_budget: settings.dailyLlmRequests,
          });
          if (error) throw new Error(error.message);
          return Number(data ?? 0);
        },
      });
      log(
        `rank: scored ${result.rank.scored}, excluded ${result.rank.excluded}, waiting ${result.rank.queued}, requests ${result.rank.requests}`,
      );
    }
  }
  const anyErrors = Object.values(result.sources).some((s) => s.errors.length);
  await progress(anyErrors ? "done_with_errors" : "done");
  return result;
}
