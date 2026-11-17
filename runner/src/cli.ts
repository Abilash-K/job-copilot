#!/usr/bin/env node
/**
 * Runner entry point (section 10). Same code runs in GitHub Actions and locally:
 *   pnpm runner ping               – one OpenRouter free-model test call (Phase 0 acceptance)
 *   pnpm runner models             – list currently available :free models
 *   pnpm runner fetch|rank         – fetch sources and/or rank new jobs (Phase 2)
 *   pnpm runner tailor --job <id>[,<id>] [--mode full|cover] [--run-id] [--user]  – Phase 3
 */
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { configFromEnv, OpenRouterClient } from "@jc/llm";
import type { SourceId } from "@jc/sources";
import { ALL_SOURCES, runForUser } from "./orchestrate.js";
import { createLatexCompiler } from "./latex.js";
import { tailorForUser, type TailorMode } from "./tailor.js";

const [cmd = "help", ...rest] = process.argv.slice(2).filter((a) => a !== "--");

async function ping(): Promise<void> {
  const cfg = configFromEnv();
  if (!cfg.models.triage.length) cfg.models.triage = rest.length ? rest : [];
  if (!cfg.models.triage.length) {
    throw new Error(
      "Set MODEL_TRIAGE (comma-separated :free models) or pass one: pnpm runner ping <model:free>",
    );
  }
  const client = new OpenRouterClient(cfg);
  const started = Date.now();
  const { data, model } = await client.chatJson(
    "triage",
    [
      { role: "system", content: "You reply with JSON only." },
      { role: "user", content: 'Return exactly {"pong": true, "sum": <2+3>}.' },
    ],
    z.object({ pong: z.literal(true), sum: z.number() }),
  );
  console.log(`OK  model=${model}  reply=${JSON.stringify(data)}  ${Date.now() - started}ms`);
}

async function models(): Promise<void> {
  const client = new OpenRouterClient({
    apiKey: process.env.OPENROUTER_API_KEY ?? "",
    models: { triage: [], tailor: [], review: [] },
  });
  const list = await client.listFreeModels();
  for (const m of list) {
    const json = m.supported_parameters?.includes("response_format") ? "json" : "    ";
    console.log(`${json}  ${String(m.context_length ?? "?").padStart(7)}  ${m.id}`);
  }
  console.log(`\n${list.length} free models`);
}

function flag(name: string): string | undefined {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
}

function serviceClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for fetch/rank/tailor",
    );
  return createClient(url, key, { auth: { persistSession: false } });
}

/** fetch [--source a,b|free|apify|all] [--trigger cron|manual|local] [--run-id <uuid>] [--user <uuid>] */
async function fetchCmd(rankOnly = false): Promise<void> {
  const db = serviceClient();
  const which = flag("source") ?? "all";
  const groups: Record<string, SourceId[]> = {
    all: ALL_SOURCES,
    free: ["linkedin", "adzuna", "freehire"],
    apify: ["apify-naukri", "apify-indeed", "apify-wellfound"],
  };
  const sources = rankOnly
    ? []
    : (groups[which] ?? (which.split(",").filter(Boolean) as SourceId[]));
  const bad = sources.filter((s) => !ALL_SOURCES.includes(s));
  if (bad.length) throw new Error(`unknown source(s): ${bad.join(", ")}`);
  const trigger = (flag("trigger") ?? (process.env.GITHUB_ACTIONS ? "cron" : "local")) as
    "cron" | "manual" | "local";
  let llm: OpenRouterClient | null = null;
  try {
    llm = new OpenRouterClient(configFromEnv());
  } catch (e) {
    console.warn(`LLM disabled: ${(e as Error).message}`);
  }
  const runId = flag("run-id");
  let users: string[];
  if (flag("user")) users = [flag("user")!];
  else if (runId) {
    const { data } = await db.from("runs").select("user_id").eq("id", runId).single();
    users = data ? [data.user_id as string] : [];
  } else {
    const { data, error } = await db.from("profiles").select("user_id");
    if (error) throw new Error(error.message);
    users = (data ?? []).map((r) => r.user_id as string);
  }
  if (!users.length) console.log("No users yet — sign in once to create a profile.");
  for (const userId of users) {
    const r = await runForUser({
      db,
      userId,
      sources,
      trigger,
      runId,
      llm,
      env: process.env,
      log: (l) => console.log(l),
    });
    console.log(
      `run ${r.runId}: ${JSON.stringify(Object.fromEntries(Object.entries(r.sources).map(([k, v]) => [k, v.skipped ?? `+${v.new}/${v.fetched}`])))} rank=${JSON.stringify(r.rank)}`,
    );
  }
}

/** tailor --job <id>[,<id>…] [--mode full|cover] [--run-id <uuid>] [--user <uuid>] */
async function tailorCmd(): Promise<void> {
  const db = serviceClient();
  const jobIds = (flag("job") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!jobIds.length) throw new Error("usage: pnpm runner tailor --job <id>[,<id>…]");
  const mode = (flag("mode") ?? "full") as TailorMode;
  if (mode !== "full" && mode !== "cover") throw new Error("--mode must be full or cover");
  let userId = flag("user");
  if (!userId) {
    const { data, error } = await db.from("jobs").select("user_id").eq("id", jobIds[0]!).single();
    if (error) throw new Error(`job ${jobIds[0]}: ${error.message}`);
    userId = data.user_id as string;
  }
  const { results, runId } = await tailorForUser({
    db,
    userId,
    jobIds,
    mode,
    runId: flag("run-id"),
    trigger: process.env.GITHUB_ACTIONS ? "manual" : "local",
    llm: new OpenRouterClient(configFromEnv()),
    compiler: createLatexCompiler(),
    log: (l) => console.log(l),
  });
  const failed = results.filter((r) => !r.ok);
  console.log(`run ${runId}: ${results.length - failed.length}/${results.length} tailored`);
  if (failed.length) process.exitCode = 1;
}

const commands: Record<string, () => Promise<void>> = {
  tailor: tailorCmd,
  fetch: () => fetchCmd(false),
  rank: () => fetchCmd(true),
  ping,
  models,
  help: async () => console.log("usage: pnpm runner <ping|models|fetch|rank|tailor>"),
};

const run =
  commands[cmd] ??
  (async () => {
    console.error(`"${cmd}" is not implemented yet (arrives in a later phase).`);
    process.exitCode = 2;
  });

run().catch((e: unknown) => {
  console.error(`FAIL  ${(e as Error).message}`);
  const attempts = (e as { attempts?: unknown[] }).attempts;
  if (attempts) console.error(JSON.stringify(attempts, null, 2));
  process.exitCode = 1;
});
