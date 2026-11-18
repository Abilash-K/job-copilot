/**
 * Edge Function "dispatch-run" (spec sections 3, 4.1, 10, 11).
 *   Called by pg_cron (header X-Cron-Secret) or by the app's "Fetch now" (user JWT).
 *   - "watchlist" runs here (plain JSON feeds), in the background after responding.
 *   - every other fetch source, and rank runs, go to the Vercel Function /api/run (RUNNER_URL): one run and
 *     one invocation per source, so each gets its own 5-minute budget. Without RUNNER_URL they fall back to
 *     the GitHub Actions runner (workflow_dispatch).
 *   - tailoring needs LaTeX, so it always goes to GitHub Actions.
 *   - Apify budget is re-checked here before dispatching (the runner checks again per call).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { parseSettings } from "@jc/core";
import { configFromEnv, OpenRouterClient } from "@jc/llm";
import { ALL_SOURCES, APIFY_SOURCES, runForUser, supabaseLedger } from "@jc/runner/orchestrate";
import type { SourceId } from "@jc/sources";

const Body = z.object({
  kind: z.enum(["fetch", "rank", "tailor"]).default("fetch"),
  /** kind=tailor: jobs to tailor (spec 10: workflow_dispatch with kind=tailor and job_ids). */
  job_ids: z.array(z.string().uuid()).min(1).max(10).optional(),
  /** kind=tailor: "cover" regenerates only the cover letter. */
  mode: z.enum(["full", "cover"]).default("full"),
  sources: z.union([z.literal("all"), z.array(z.string())]).default("all"),
  trigger: z.enum(["cron", "manual"]).optional(),
});

type Env = Record<string, string | undefined>;
export interface DispatchResult {
  status: number;
  body: unknown;
  background?: Promise<unknown>;
}

async function githubDispatch(env: Env, inputs: Record<string, string>, fetchImpl: typeof fetch) {
  if (!env.GITHUB_DISPATCH_TOKEN || !env.GITHUB_REPO)
    throw new Error("GITHUB_DISPATCH_TOKEN / GITHUB_REPO are not set");
  const res = await fetchImpl(
    `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/runner.yml/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "job-copilot-dispatch",
      },
      body: JSON.stringify({ ref: env.GITHUB_REF ?? "main", inputs }),
    },
  );
  if (res.status !== 204)
    throw new Error(
      `GitHub dispatch failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`,
    );
}

/** POST /api/run on the Vercel deployment; it answers 202 and keeps running in the background. */
async function vercelDispatch(env: Env, body: Record<string, string>, fetchImpl: typeof fetch) {
  if (!env.RUNNER_SECRET) throw new Error("RUNNER_SECRET is not set");
  const res = await fetchImpl(`${env.RUNNER_URL!.replace(/\/+$/, "")}/api/run`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RUNNER_SECRET}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status !== 202)
    throw new Error(
      `Runner dispatch failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`,
    );
}

export async function dispatch(opts: {
  raw: unknown;
  /** Service-role client (all writes are scoped by user id explicitly). */
  admin: SupabaseClient;
  /** null for cron calls → every profile. */
  userId: string | null;
  env: Env;
  fetchImpl?: typeof fetch;
}): Promise<DispatchResult> {
  const f = opts.fetchImpl ?? fetch;
  const parsed = Body.safeParse(opts.raw ?? {});
  if (!parsed.success)
    return { status: 400, body: { error: parsed.error.issues.map((i) => i.message).join("; ") } };
  const { kind } = parsed.data;
  if (kind === "tailor") return dispatchTailor({ ...opts, f, body: parsed.data });
  const trigger = opts.userId ? "manual" : (parsed.data.trigger ?? "cron");
  const requested = (parsed.data.sources === "all" ? ALL_SOURCES : parsed.data.sources).filter(
    (s): s is SourceId => ALL_SOURCES.includes(s as SourceId),
  );

  let users: string[];
  if (opts.userId) users = [opts.userId];
  else {
    const { data, error } = await opts.admin.from("profiles").select("user_id");
    if (error) return { status: 500, body: { error: error.message } };
    users = (data ?? []).map((r) => r.user_id as string);
  }

  const out: {
    userId: string;
    runs: { id: string; sources: string[]; via: string }[];
    notes: string[];
  }[] = [];
  const background: Promise<unknown>[] = [];
  const llm: OpenRouterClient | null = (() => {
    try {
      return new OpenRouterClient({ ...configFromEnv(opts.env), fetchImpl: f });
    } catch {
      return null; // no LLM configured: watchlist jobs wait for the runner's ranking
    }
  })();

  for (const userId of users) {
    const notes: string[] = [];
    const runs: { id: string; sources: string[]; via: string }[] = [];
    const { data: profile } = await opts.admin
      .from("profiles")
      .select("filters")
      .eq("user_id", userId)
      .maybeSingle();
    const settings = parseSettings(profile?.filters);

    let toRunner = kind === "rank" ? [] : requested.filter((s) => s !== "watchlist");
    const inline = kind === "fetch" && requested.includes("watchlist");

    // Budget re-check (the runner re-checks per actor call).
    if (toRunner.some((s) => APIFY_SOURCES.includes(s))) {
      const spent = await supabaseLedger(opts.admin, userId, "").spentThisMonth();
      const cap = Math.min(
        Number(opts.env.APIFY_MONTHLY_BUDGET_USD ?? settings.sources.apify.monthlyBudgetUsd),
        settings.sources.apify.monthlyBudgetUsd,
      );
      if (spent >= cap) {
        toRunner = toRunner.filter((s) => !APIFY_SOURCES.includes(s));
        const next = new Date();
        next.setUTCMonth(next.getUTCMonth() + 1, 1);
        notes.push(
          `Apify budget reached ($${spent.toFixed(2)} of $${cap.toFixed(2)}); Naukri/Indeed/Wellfound paused until ${next.toISOString().slice(0, 10)}.`,
        );
      }
    }

    const insertRun = async (sources: string[]) => {
      const { data: run, error } = await opts.admin
        .from("runs")
        .insert({
          user_id: userId,
          kind,
          trigger,
          status: "queued",
          sources,
          started_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      return run.id as string;
    };
    const failRun = (id: string, e: unknown) =>
      opts.admin
        .from("runs")
        .update({
          status: "failed",
          log: (e as Error).message,
          finished_at: new Date().toISOString(),
        })
        .eq("id", id);

    if (opts.env.RUNNER_URL) {
      // One run per source (rank: one run, no sources), all started in parallel.
      const jobs: (string | null)[] = kind === "rank" ? [null] : toRunner;
      try {
        await Promise.all(
          jobs.map(async (source) => {
            const id = await insertRun(source ? [source] : []);
            try {
              await vercelDispatch(
                opts.env,
                {
                  kind,
                  run_id: id,
                  user_id: userId,
                  trigger,
                  ...(source ? { source } : {}),
                },
                f,
              );
              runs.push({ id, sources: source ? [source] : [], via: "vercel" });
            } catch (e) {
              await failRun(id, e);
              notes.push((e as Error).message);
            }
          }),
        );
      } catch (e) {
        return { status: 500, body: { error: (e as Error).message } };
      }
    } else if (toRunner.length || kind === "rank") {
      let id: string;
      try {
        id = await insertRun(toRunner);
      } catch (e) {
        return { status: 500, body: { error: (e as Error).message } };
      }
      try {
        await githubDispatch(
          opts.env,
          { kind, sources: toRunner.join(",") || "all", run_id: id, user_id: userId },
          f,
        );
        runs.push({ id, sources: toRunner, via: "github-actions" });
      } catch (e) {
        await failRun(id, e);
        notes.push((e as Error).message);
      }
    }

    if (inline) {
      const { data: run, error } = await opts.admin
        .from("runs")
        .insert({
          user_id: userId,
          kind: "fetch",
          trigger,
          status: "queued",
          sources: ["watchlist"],
          started_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (error) return { status: 500, body: { error: error.message } };
      runs.push({ id: run.id, sources: ["watchlist"], via: "edge" });
      background.push(
        runForUser({
          db: opts.admin,
          userId,
          sources: ["watchlist"],
          trigger,
          runId: run.id,
          llm,
          env: opts.env,
          fetch: f,
          deadlineMs: 120_000,
        }).catch(async (e) => {
          await opts.admin
            .from("runs")
            .update({
              status: "failed",
              log: String((e as Error).message),
              finished_at: new Date().toISOString(),
            })
            .eq("id", run.id);
        }),
      );
    }
    out.push({ userId, runs, notes });
  }
  return { status: 202, body: { dispatched: out }, background: Promise.allSettled(background) };
}

/** Tailoring needs LaTeX, so it always goes to the GitHub Actions runner (spec 10). User calls only. */
async function dispatchTailor(o: {
  admin: SupabaseClient;
  userId: string | null;
  env: Env;
  f: typeof fetch;
  body: z.infer<typeof Body>;
}): Promise<DispatchResult> {
  if (!o.userId) return { status: 403, body: { error: "tailor runs are started from the app" } };
  const ids = [...new Set(o.body.job_ids ?? [])];
  if (!ids.length) return { status: 400, body: { error: "job_ids is required for kind=tailor" } };
  const { data: owned, error: ownErr } = await o.admin
    .from("jobs")
    .select("id")
    .eq("user_id", o.userId)
    .in("id", ids);
  if (ownErr) return { status: 500, body: { error: ownErr.message } };
  if ((owned ?? []).length !== ids.length) return { status: 404, body: { error: "job not found" } };

  const { data: run, error } = await o.admin
    .from("runs")
    .insert({
      user_id: o.userId,
      kind: "tailor",
      trigger: "manual",
      status: "queued",
      job_ids: ids,
      progress: Object.fromEntries(ids.map((id) => [id, { step: "queued" }])),
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) return { status: 500, body: { error: error.message } };
  try {
    await githubDispatch(
      o.env,
      {
        kind: "tailor",
        sources: "",
        run_id: run.id,
        user_id: o.userId,
        job_ids: ids.join(","),
        mode: o.body.mode,
      },
      o.f,
    );
  } catch (e) {
    await o.admin
      .from("runs")
      .update({
        status: "failed",
        log: (e as Error).message,
        finished_at: new Date().toISOString(),
      })
      .eq("id", run.id);
    return { status: 502, body: { error: (e as Error).message, runId: run.id } };
  }
  return { status: 202, body: { runId: run.id, jobIds: ids, mode: o.body.mode } };
}
