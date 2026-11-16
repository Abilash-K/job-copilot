#!/usr/bin/env node
/**
 * Runner entry point (section 10). Same code runs in GitHub Actions and locally:
 *   pnpm runner ping               – one OpenRouter free-model test call (Phase 0 acceptance)
 *   pnpm runner models             – list currently available :free models
 *   pnpm runner fetch|rank|tailor  – Phase 1+ (not implemented yet)
 */
import { z } from "zod";
import { configFromEnv, OpenRouterClient } from "@jc/llm";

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

const commands: Record<string, () => Promise<void>> = {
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
