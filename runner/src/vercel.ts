/**
 * Vercel Function entry for fetch/rank runs: POST /api/run. Bundled into api/run.js by
 * `pnpm build:functions` (Vercel can't compile the workspace's TS-source packages itself).
 *
 * Called by the Supabase Edge Function `dispatch-run`, one invocation per source so every source gets
 * its own time budget and a slow one can't starve the rest. Answers 202 straight away and runs in
 * waitUntil; progress and results land in the `runs` row like any other run.
 * Tailoring needs LaTeX, so it stays on the GitHub Actions runner.
 */
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { getDeadline, waitUntil } from "@vercel/functions";
import { configFromEnv, OpenRouterClient } from "@jc/llm";
import type { SourceId } from "@jc/sources";
import { ALL_SOURCES, runForUser } from "./orchestrate.js";

/** Hobby caps a function at 300 s; leave room for the final progress write. */
const DEFAULT_MAX_MS = 300_000;
const MARGIN_MS = 40_000;

const Body = z.object({
  kind: z.enum(["fetch", "rank"]),
  /** kind=fetch: exactly one source per invocation. */
  source: z
    .string()
    .refine((s) => ALL_SOURCES.includes(s as SourceId), "unknown source")
    .optional(),
  run_id: z.string().uuid(),
  user_id: z.string().uuid(),
  trigger: z.enum(["cron", "manual"]).default("cron"),
});

function authorized(header: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  const a = Buffer.from(header ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** How long this run may keep starting new work. */
export function budgetMs(env: Record<string, string | undefined>, now = Date.now()): number {
  const override = Number(env.RUNNER_DEADLINE_MS);
  if (override > 0) return override;
  const deadline = getDeadline()?.getTime();
  const left = deadline ? deadline - now : DEFAULT_MAX_MS;
  return Math.max(10_000, left - MARGIN_MS);
}

export async function handle(
  req: Request,
  env: Record<string, string | undefined> = process.env,
  run: typeof runForUser = runForUser,
): Promise<{ response: Response; work?: Promise<unknown> }> {
  if (!authorized(req.headers.get("authorization"), env.RUNNER_SECRET))
    return { response: Response.json({ error: "unauthorized" }, { status: 401 }) };
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return {
      response: Response.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 },
      ),
    };
  const b = parsed.data;
  if (b.kind === "fetch" && !b.source)
    return {
      response: Response.json({ error: "source is required for kind=fetch" }, { status: 400 }),
    };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
    return {
      response: Response.json(
        { error: "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set" },
        { status: 500 },
      ),
    };

  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  let llm: OpenRouterClient | null = null;
  try {
    llm = new OpenRouterClient(configFromEnv(env));
  } catch (e) {
    console.warn(`LLM disabled: ${(e as Error).message}`);
  }
  const work = run({
    db,
    userId: b.user_id,
    sources: b.kind === "rank" ? [] : [b.source as SourceId],
    trigger: b.trigger,
    runId: b.run_id,
    llm,
    env,
    deadlineMs: budgetMs(env),
    log: (l) => console.log(`[${b.run_id}] ${l}`),
  }).catch(async (e: unknown) => {
    console.error(`[${b.run_id}] ${(e as Error).message}`);
    await db
      .from("runs")
      .update({
        status: "failed",
        log: (e as Error).message,
        finished_at: new Date().toISOString(),
      })
      .eq("id", b.run_id);
  });
  return { response: Response.json({ accepted: true, runId: b.run_id }, { status: 202 }), work };
}

export async function POST(req: Request): Promise<Response> {
  const { response, work } = await handle(req);
  if (work) waitUntil(work);
  return response;
}
