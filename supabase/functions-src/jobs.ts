/**
 * Edge Function "jobs" (bundled to supabase/functions/jobs/handler.js by `pnpm build:functions`).
 *   POST {action:"add", url?, text?, title?, company?, location?}  → guard → dedupe → insert/merge → triage score
 *   POST {action:"score", jobId, force?}                           → (re-)score one job
 *   POST {action:"detect_ats", urls:[…≤10]}                        → ATS + board slug per careers URL
 *        (Phase 4 watchlist growth; the browser can't fetch careers pages cross-origin)
 * Runs as the calling user (their JWT), so RLS applies to every read and write.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { addJob, postingGuard, scoreJob, SupabaseRepo } from "@jc/core";
import { configFromEnv, OpenRouterClient } from "@jc/llm";
import { detectMany } from "@jc/sources";
import { checkUrl, fetchPosting } from "./fetchPosting.js";

const AddSchema = z.object({
  action: z.literal("add"),
  url: z
    .string()
    .trim()
    .url()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  text: z.string().trim().max(60_000).optional(),
  title: z.string().trim().max(300).optional(),
  company: z.string().trim().max(200).optional(),
  location: z.string().trim().max(200).optional(),
});
const ScoreSchema = z.object({
  action: z.literal("score"),
  jobId: z.string().uuid(),
  force: z.boolean().optional(),
});
const DetectSchema = z.object({
  action: z.literal("detect_ats"),
  /** "URL" or "Company, URL" lines, already split by the client. Small batches: Edge wall-clock. */
  lines: z
    .array(
      z.object({ url: z.string().trim().min(4).max(500), company: z.string().max(200).optional() }),
    )
    .min(1)
    .max(10),
});
const Body = z.discriminatedUnion("action", [AddSchema, ScoreSchema, DetectSchema]);

type Env = Record<string, string | undefined>;
const json = (body: unknown, status = 200) => ({ status, body });

export async function handle(
  rawBody: unknown,
  db: SupabaseClient,
  env: Env,
  fetchImpl: typeof fetch = fetch,
) {
  const parsed = Body.safeParse(rawBody);
  if (!parsed.success)
    return json({ error: parsed.error.issues.map((i) => i.message).join("; ") }, 400);
  const body = parsed.data;
  const repo = new SupabaseRepo(db);
  const llm = () => new OpenRouterClient({ ...configFromEnv(env), fetchImpl });

  if (body.action === "detect_ats") {
    const safeFetch: typeof fetch = (input, init) => {
      checkUrl(String(input instanceof Request ? input.url : input));
      return fetchImpl(input, init);
    };
    const results = await detectMany(
      body.lines.map((l) => ({
        ...l,
        url: /^https?:\/\//i.test(l.url) ? l.url : `https://${l.url}`,
      })),
      { fetch: safeFetch, pauseMs: 1000 },
    );
    return json({ results });
  }

  if (body.action === "score") {
    const r = await scoreJob(repo, llm(), body.jobId, { force: body.force });
    return json(r, r.outcome === "not_found" ? 404 : 200);
  }

  // ---- add
  let fetched: Awaited<ReturnType<typeof fetchPosting>> | null = null;
  let fetchError: string | null = null;
  if (body.url && !body.text) {
    try {
      fetched = await fetchPosting(body.url, fetchImpl);
    } catch (e) {
      fetchError = (e as Error).message;
    }
  }
  const title = body.title || fetched?.title;
  const company = body.company || fetched?.company;
  const description = body.text || fetched?.descriptionHtml;
  const visibleLength = description ? postingGuard(description, "auto").clean.trim().length : 0;
  if (!title || visibleLength < 200) {
    return json({
      outcome: "needs_text",
      message: fetchError
        ? `Couldn't read that page (${fetchError}). Paste the job description instead.`
        : "Couldn't find the full job description on that page. Paste it below.",
      partial: { title, company, location: body.location || fetched?.location },
    });
  }
  // Pasted JDs get a unique placeholder URL; job_key / pair / fuzzy matching still dedupe them.
  const url = body.url ?? `https://manual.invalid/pasted/${crypto.randomUUID()}`;
  const added = await addJob(repo, {
    source: "manual",
    url,
    title,
    company: company ?? null,
    location: body.location || fetched?.location || null,
    workMode: fetched?.workMode ?? null,
    postedAt: fetched?.postedAt ?? null,
    deadline: fetched?.deadline ?? null,
    employmentType: fetched?.employmentType ?? null,
    salary: fetched?.salary ?? null,
    description,
  });
  if (added.outcome === "invalid") return json({ error: added.error }, 400);
  if (added.outcome === "skipped_applied") return json(added);
  if (added.outcome === "merged" && added.locked) return json(added);
  const score = await scoreJob(repo, llm(), added.jobId).catch((e: Error) => ({
    outcome: "error" as const,
    error: e.message,
  }));
  return json({ ...added, score });
}
