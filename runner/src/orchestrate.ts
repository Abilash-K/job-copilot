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
  type Repo,
  type AppSettings,
  type LlmLike,
} from "@jc/core";
import {
  createAdzunaSource,
  ApifyActorConfigSchema,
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
/**
 * Automatic backups (Phase 4): when a source ends a cloud run `blocked_in_cloud`, its backup runs in the
 * same run (budget-guarded like every Apify call). Backups are never requested directly.
 */
export const FALLBACKS: Partial<Record<SourceId, SourceId>> = { linkedin: "apify-linkedin" };
/** Runs in a row with 0 results or a total failure before a source is flagged red (spec Phase 4). */
export const RED_AFTER = 2;
/** source_state row used as the ranking lock (not a real source; the UI only lists SOURCE_IDS). */
export const RANK_LEASE = "rank";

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
  /** Set on a backup source: which source it stood in for. */
  fallbackFor?: SourceId;
  /** Health status written for this source at the end of the run. */
  status?: string;
  /** Ran out of time before every query was ingested (the next run picks up the rest). */
  truncated?: boolean;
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

export interface BuiltSources {
  sources: Partial<Record<SourceId, JobSource>>;
  /** Sources whose setup failed (bad settings, DB error): reported per source, never fatal to the run. */
  errors: Partial<Record<SourceId, string>>;
}

export async function buildSources(
  db: SupabaseClient,
  userId: string,
  runId: string,
  settings: AppSettings,
  env: RunEnv,
  fetchImpl?: FetchLike,
): Promise<BuiltSources> {
  const s = settings.sources;
  const out: Partial<Record<SourceId, JobSource>> = {};
  const errors: Partial<Record<SourceId, string>> = {};
  const attempt = async (id: SourceId, make: () => Promise<JobSource | undefined>) => {
    try {
      const src = await make();
      if (src) out[id] = src;
    } catch (e) {
      errors[id] = `setup failed: ${(e as Error).message}`;
    }
  };

  if (s.linkedin.enabled)
    await attempt("linkedin", async () => createLinkedInSource({ fetch: fetchImpl }));
  if (s.freehire.enabled)
    await attempt("freehire", async () => createFreehireSource({ fetch: fetchImpl }));
  if (s.adzuna.enabled && env.ADZUNA_APP_ID && env.ADZUNA_APP_KEY) {
    await attempt("adzuna", async () =>
      createAdzunaSource({
        appId: env.ADZUNA_APP_ID!,
        appKey: env.ADZUNA_APP_KEY!,
        fetch: fetchImpl,
      }),
    );
  }
  if (s.watchlist.enabled) {
    await attempt("watchlist", async () => {
      const { data, error } = await db
        .from("watchlist")
        .select("id,company,ats,board_slug,last_etag")
        .eq("user_id", userId)
        .eq("enabled", true);
      if (error) throw new Error(error.message);
      if (!data?.length) return undefined;
      return createWatchlistSource(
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
    });
  }
  const cap = Math.min(
    Number(env.APIFY_MONTHLY_BUDGET_USD ?? s.apify.monthlyBudgetUsd),
    s.apify.monthlyBudgetUsd,
  );
  for (const site of ["naukri", "indeed", "wellfound", "linkedin"] as const) {
    const cfg = s.apify[site];
    if (cfg.enabled && cfg.actorId && env.APIFY_TOKEN) {
      await attempt(`apify-${site}`, async () =>
        createApifySource({
          token: env.APIFY_TOKEN!,
          site,
          config: ApifyActorConfigSchema.parse(cfg),
          monthlyCapUsd: cap,
          ledger: supabaseLedger(db, userId, runId),
          fetch: fetchImpl,
        }),
      );
    }
  }
  return { sources: out, errors };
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

interface PrevState {
  status?: string | null;
  consecutive_errors?: number | null;
  consecutive_empty?: number | null;
}

/**
 * Health after one run of a source (spec Phase 4): "0 results or errors 2 runs in a row" → red.
 * - consecutive_empty: runs in a row that returned nothing (failed or empty). Not counted for the
 *   watchlist, whose feeds are filtered to BA titles and are legitimately empty most of the time.
 * - consecutive_errors: runs in a row where every query failed.
 * A budget pause is not a failure: counters are left as they were.
 */
export function nextHealth(
  id: SourceId,
  st: SourceStats,
  prev: PrevState | null | undefined,
  codes: Set<string>,
): { status: string; success: boolean; consecutiveErrors: number; consecutiveEmpty: number } {
  const prevErr = prev?.consecutive_errors ?? 0;
  const prevEmpty = prev?.consecutive_empty ?? 0;
  if (codes.has("budget_exceeded") && st.fetched === 0)
    return {
      status: "budget_paused",
      success: false,
      consecutiveErrors: prevErr,
      consecutiveEmpty: prevEmpty,
    };
  const failedAll = st.errors.length > 0 && st.fetched === 0;
  const consecutiveErrors = failedAll ? prevErr + 1 : 0;
  const consecutiveEmpty = id !== "watchlist" && st.fetched === 0 ? prevEmpty + 1 : 0;
  const status = codes.has("schema_mismatch")
    ? "schema_mismatch"
    : codes.has("blocked") || (id === "linkedin" && consecutiveEmpty >= RED_AFTER)
      ? "blocked_in_cloud"
      : failedAll || consecutiveEmpty >= RED_AFTER || consecutiveErrors >= RED_AFTER
        ? "degraded"
        : "ok";
  return { status, success: !failedAll, consecutiveErrors, consecutiveEmpty };
}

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
  /** Stop starting new work after this many ms (Edge Function / Vercel Function wall-clock). */
  deadlineMs?: number;
  /** Job store override (tests use the in-memory repo). */
  repo?: Repo;
  /** Source construction override (tests inject fake sources). */
  makeSources?: () => Promise<BuiltSources>;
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

  const repo = opts.repo ?? new SupabaseRepo(db, userId);
  const built = opts.makeSources
    ? await opts.makeSources()
    : await buildSources(db, userId, runId, settings, opts.env, opts.fetch);
  const available = built.sources;
  const result: RunResult = { runId, sources: {}, rank: null };
  const newIds: string[] = [];
  const today = dayIST();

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

  const linkedinQueries = () =>
    // ≤ 4 queries per run (decision 4): every query for Chennai; remote-India comes from the other sources.
    settings.queries.slice(0, settings.sources.linkedin.maxQueries).map((q) => ({
      query: q,
      location: settings.sources.linkedin.location,
      remote: false,
    }));
  const queriesFor = (id: SourceId) =>
    id === "watchlist"
      ? [{ query: "", location: "", remote: false }]
      : id === "linkedin" || id === "apify-linkedin"
        ? linkedinQueries()
        : settings.queries.flatMap((q) =>
            settings.searchLocations.map((l) => ({ query: q, ...l })),
          );

  /**
   * One source, start to finish: lease → limits → every query → ingest → health. Returns the health
   * status written to source_state, or null when the source was skipped without running.
   */
  const runSource = async (id: SourceId, st: SourceStats): Promise<string | null> => {
    const src = available[id];
    if (!src) {
      st.skipped = built.errors[id] ?? "disabled or not configured";
      if (built.errors[id]) st.errors.push(built.errors[id]!);
      return null;
    }
    if (outOfTime()) {
      st.skipped = "out of time";
      return null;
    }
    const { data: got } = await db.rpc("claim_source", {
      p_user: userId,
      p_source: id,
      ttl_seconds: 1200,
    });
    if (!got) {
      st.skipped = "another run is fetching this source";
      log(`${id}: locked, skipped`);
      return null;
    }
    try {
      const { data: state } = await db
        .from("source_state")
        .select("*")
        .eq("user_id", userId)
        .eq("source", id)
        .maybeSingle();
      const runsToday = state?.runs_today_date === today ? (state.runs_today as number) : 0;
      // LinkedIn already found blocked from the cloud today: don't hammer it again, go to the backup.
      if (
        id === "linkedin" &&
        opts.trigger !== "local" &&
        state?.status === "blocked_in_cloud" &&
        runsToday >= 1
      ) {
        st.skipped = "blocked in the cloud (already checked today)";
        st.status = "blocked_in_cloud";
        return "blocked_in_cloud";
      }
      if (
        (id === "linkedin" || id === "apify-linkedin") &&
        runsToday >= settings.sources.linkedin.maxRunsPerDay
      ) {
        st.skipped = `daily limit (${settings.sources.linkedin.maxRunsPerDay} runs) reached`;
        return null;
      }
      // Recency window: since the last successful run (min 1 day), capped by maxJobAgeDays.
      const since = state?.last_window_end ? Date.parse(state.last_window_end) : 0;
      const days = since
        ? Math.max(1, Math.ceil((Date.now() - since) / 86_400_000))
        : settings.maxJobAgeDays;
      const postedWithinDays = Math.min(days, settings.maxJobAgeDays);

      const codes = new Set<string>();
      // Out of time before every query was ingested: keep the recency window where it was, so the next
      // run covers what this one didn't reach (re-seen jobs just dedupe).
      let truncated = false;
      (src as { resetRun?: () => void }).resetRun?.();
      for (const q of queriesFor(id)) {
        if (outOfTime()) {
          truncated = true;
          break;
        }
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
          if (err.code) codes.add(err.code);
          if (["budget_exceeded", "blocked", "auth", "schema_mismatch"].includes(err.code)) break;
          continue;
        }
        st.fetched += raws.length;
        for (const raw of raws) {
          if (outOfTime()) {
            truncated = true;
            break;
          }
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

      const h = nextHealth(id, st, state, codes);
      st.status = h.status;
      await db
        .from("source_state")
        .update({
          status: h.status,
          last_run_at: new Date().toISOString(),
          ...(h.success && !truncated
            ? {
                last_success_at: new Date().toISOString(),
                last_window_end: new Date(t0).toISOString(),
              }
            : {}),
          last_error: st.errors[0]?.slice(0, 1000) ?? null,
          consecutive_errors: h.consecutiveErrors,
          consecutive_empty: h.consecutiveEmpty,
          runs_today: runsToday + 1,
          runs_today_date: today,
        })
        .eq("user_id", userId)
        .eq("source", id);
      if (truncated) st.truncated = true;
      log(
        `${id}: fetched ${st.fetched}, new ${st.new}, dupes ${st.dupes}, filtered ${st.filtered}, errors ${st.errors.length} → ${h.status}${truncated ? " (out of time; window kept for the next run)" : ""}`,
      );
      return h.status;
    } finally {
      await db.rpc("release_source", { p_user: userId, p_source: id });
    }
  };

  const fresh = (): SourceStats => ({
    fetched: 0,
    new: 0,
    dupes: 0,
    filtered: 0,
    closed: 0,
    errors: [],
  });
  // Every source is isolated: whatever one does (throws, hangs up, runs out of budget), the next one runs.
  for (const id of opts.sources) {
    const st = fresh();
    result.sources[id] = st;
    let status: string | null = null;
    try {
      status = await runSource(id, st);
    } catch (e) {
      st.errors.push(`${id}: ${(e as Error).message}`);
      log(`${id}: crashed: ${(e as Error).message}`);
    }
    const backup = FALLBACKS[id];
    if (backup && status === "blocked_in_cloud" && opts.trigger !== "local") {
      const bst: SourceStats = { ...fresh(), fallbackFor: id };
      result.sources[backup] = bst;
      if (!available[backup]) {
        bst.skipped =
          built.errors[backup] ??
          "backup not configured (Settings → Search & sources → Apify LinkedIn)";
        log(`${id}: blocked in the cloud; no backup configured`);
      } else {
        log(`${id}: blocked in the cloud → running backup ${backup}`);
        try {
          await runSource(backup, bst);
        } catch (e) {
          bst.errors.push(`${backup}: ${(e as Error).message}`);
        }
      }
    }
    await progress().catch(() => {});
  }

  // Rank: this run's new jobs plus anything still waiting from earlier runs. Fetch runs can run in
  // parallel (one Vercel Function per source), so ranking takes a lease: only one run ranks at a time,
  // and anything it doesn't reach waits for the next run.
  const rankLease =
    opts.llm && !outOfTime()
      ? ((await db.rpc("claim_source", { p_user: userId, p_source: RANK_LEASE, ttl_seconds: 900 }))
          .data as boolean)
      : false;
  if (opts.llm && !outOfTime() && !rankLease) log("rank: another run is ranking, skipped");
  if (opts.llm && rankLease)
    try {
      await rank(opts.llm);
    } finally {
      await db.rpc("release_source", { p_user: userId, p_source: RANK_LEASE });
    }
  const anyErrors = Object.values(result.sources).some((s) => s.errors.length);
  await progress(anyErrors ? "done_with_errors" : "done");
  return result;

  async function rank(llm: LlmLike) {
    const { data: waiting } = await db
      .from("jobs")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "new")
      .order("first_seen")
      .limit(200);
    const ids = [...new Set([...newIds, ...(waiting ?? []).map((w) => w.id as string)])];
    if (ids.length) {
      result.rank = await rankJobs(repo, llm, ids, {
        batchSize: settings.llmBatchSize,
        reserve: async (n) => {
          if (outOfTime()) return 0; // the rest stay "new" and are ranked by the next run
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
}
