/**
 * `pnpm runner tailor --job <id>[,<id>…] [--mode full|cover] [--run-id] [--user]` (spec 8, 10).
 * Needs LaTeX, so it runs in GitHub Actions (workflow_dispatch kind=tailor) or locally.
 * Per job: tailorJob() → upload PDFs (only) to Storage docs/{user}/{job}/v{n}/… → documents rows →
 * post_tailor score → status "tailored". Progress per job is written to runs.progress for the UI.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  docFileName,
  parseSettings,
  SupabaseRepo,
  tailorJob,
  TailorError,
  WeightsSchema,
  DEFAULT_WEIGHTS,
  type Compiler,
  type LlmLike,
  type TailorResult,
} from "@jc/core";
import { readTemplate } from "./latex.js";

export type TailorMode = "full" | "cover";

export interface TailorJobOutcome {
  jobId: string;
  ok: boolean;
  error?: string;
  detail?: string;
  version?: number;
  requests: number;
}

const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

/** Wraps the LLM so every call is reserved against the daily request budget first. */
export function budgetedLlm(llm: LlmLike, reserve: () => Promise<boolean>): LlmLike {
  return {
    async chatJson(task, messages, schema) {
      if (!(await reserve()))
        throw Object.assign(
          new TailorError(
            "Daily LLM request budget reached. Tailoring resumes tomorrow, or raise the budget in Settings → Search & sources.",
          ),
          { budgetExceeded: true },
        );
      return llm.chatJson(task, messages, schema);
    },
  };
}

export async function tailorForUser(opts: {
  db: SupabaseClient;
  userId: string;
  jobIds: string[];
  mode?: TailorMode;
  runId?: string;
  trigger?: "manual" | "local";
  llm: LlmLike;
  compiler: Compiler;
  log?: (line: string) => void;
}): Promise<{ runId: string; results: TailorJobOutcome[] }> {
  const { db, userId } = opts;
  const mode = opts.mode ?? "full";
  const lines: string[] = [];
  const log = (l: string) => {
    lines.push(`${new Date().toISOString()} ${l}`);
    opts.log?.(l);
  };

  let runId = opts.runId;
  if (runId) {
    must(
      await db
        .from("runs")
        .update({ status: "running", started_at: new Date().toISOString(), job_ids: opts.jobIds })
        .eq("id", runId),
    );
  } else {
    runId = (
      must(
        await db
          .from("runs")
          .insert({
            user_id: userId,
            kind: "tailor",
            trigger: opts.trigger ?? "local",
            status: "running",
            started_at: new Date().toISOString(),
            job_ids: opts.jobIds,
          })
          .select("id")
          .single(),
      ) as { id: string }
    ).id;
  }

  const progress: Record<string, { step: string; error?: string; version?: number }> = {};
  const setStep = async (jobId: string, step: string, extra: Record<string, unknown> = {}) => {
    progress[jobId] = { ...progress[jobId], step, ...extra };
    await db.from("runs").update({ progress }).eq("id", runId!);
  };

  const profile = must(
    await db
      .from("profiles")
      .select("master_resume_tex,weights,filters,full_name")
      .eq("user_id", userId)
      .single(),
  ) as {
    master_resume_tex: string | null;
    full_name?: string | null;
    weights: unknown;
    filters: unknown;
  };
  const settings = parseSettings(profile.filters);
  const weights = WeightsSchema.safeParse(profile.weights).success
    ? WeightsSchema.parse(profile.weights)
    : DEFAULT_WEIGHTS;
  const llm = budgetedLlm(opts.llm, async () => {
    const { data, error } = await db.rpc("reserve_llm_requests", {
      p_user: userId,
      p_n: 1,
      p_budget: settings.dailyLlmRequests,
    });
    if (error) throw new Error(error.message);
    return Number(data ?? 0) >= 1;
  });
  const coverTemplate = await readTemplate("cover/cover.tex");
  const repo = new SupabaseRepo(db, userId);

  const results: TailorJobOutcome[] = [];
  for (const jobId of opts.jobIds) {
    await setStep(jobId, "drafting");
    try {
      const job = must(
        await db
          .from("jobs")
          .select("id,title,company,location,description,status")
          .eq("id", jobId)
          .eq("user_id", userId)
          .single(),
      ) as {
        id: string;
        title: string;
        company: string | null;
        location: string | null;
        description: string | null;
        status: string;
      };
      if (!job.description || job.description.length < 50)
        throw new TailorError("This job has no description to tailor against.");
      const triage = await repo.latestScore(jobId, "triage");
      let tailoredCvTex: string | undefined;
      if (mode === "cover") {
        const { data } = await db
          .from("documents")
          .select("tex")
          .eq("job_id", jobId)
          .eq("kind", "cv")
          .order("version", { ascending: false })
          .limit(1)
          .maybeSingle();
        tailoredCvTex = (data?.tex as string | undefined) ?? undefined;
      }

      const result = await tailorJob(
        {
          job: { ...job, description: job.description },
          masterTex: profile.master_resume_tex ?? "",
          coverTemplate,
          weights,
          triage: triage ? { keywords: triage.keywords ?? [], overall: triage.overall } : null,
          mode,
          tailoredCvTex,
        },
        {
          llm,
          compiler: opts.compiler,
          log: (l) => {
            log(`${jobId} ${l}`);
            const step = l.replace(/^tailor: /, "");
            void setStep(jobId, step);
          },
        },
      );

      await setStep(jobId, "saving");
      const version = await store(db, userId, jobId, runId, result, profile.full_name ?? null);
      if (result.postScore) await repo.saveScore(result.postScore);
      if (mode === "full" && ["new", "ranked", "shortlisted"].includes(job.status))
        await db.from("jobs").update({ status: "tailored" }).eq("id", jobId);
      for (const w of result.warnings) log(`${jobId} warning: ${w}`);
      log(
        `${jobId} tailored v${version}: ${result.cv?.edits.length ?? 0} edits, ${result.gaps.length} gaps, coverage ${fmt(result.before.coverage)} → ${fmt(result.after.coverage)}, ${result.requests} LLM requests`,
      );
      await setStep(jobId, "done", { version });
      results.push({ jobId, ok: true, version, requests: result.requests });
    } catch (e) {
      const err = e as Error & { detail?: string; budgetExceeded?: boolean };
      log(`${jobId} FAILED: ${err.message}${err.detail ? `\n${err.detail}` : ""}`);
      await setStep(jobId, "failed", { error: err.message });
      results.push({ jobId, ok: false, error: err.message, detail: err.detail, requests: 0 });
      if (err.budgetExceeded) {
        for (const rest of opts.jobIds.slice(opts.jobIds.indexOf(jobId) + 1)) {
          await setStep(rest, "failed", { error: err.message });
          results.push({ jobId: rest, ok: false, error: err.message, requests: 0 });
        }
        break;
      }
    }
  }

  const failed = results.filter((r) => !r.ok).length;
  await db
    .from("runs")
    .update({
      status: failed === 0 ? "done" : failed === results.length ? "failed" : "done_with_errors",
      finished_at: new Date().toISOString(),
      stats: {
        tailored: results.length - failed,
        failed,
        requests: results.reduce((s, r) => s + r.requests, 0),
        errors: results.filter((r) => r.error).map((r) => `${r.jobId}: ${r.error}`),
      },
      progress,
      log: lines.join("\n").slice(-20_000),
    })
    .eq("id", runId);
  return { runId, results };
}

const fmt = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);

async function upload(db: SupabaseClient, path: string, body: Uint8Array, type: string) {
  const { error } = await db.storage.from("docs").upload(path, body, {
    contentType: type,
    upsert: true,
  });
  if (error) throw new Error(`Storage upload ${path}: ${error.message}`);
}

/**
 * Uploads PDFs only (owner's rule) to docs/{user}/{job}/v{n}/FirstName_LastName_Resume.pdf and
 * …_Cover_Letter.pdf, so the name is right whether the file is previewed or saved, and inserts
 * documents rows (the LaTeX source stays in documents.tex for the next tailoring round).
 */
async function store(
  db: SupabaseClient,
  userId: string,
  jobId: string,
  runId: string,
  r: TailorResult,
  fullName: string | null,
): Promise<number> {
  const { data: prev } = await db
    .from("documents")
    .select("version")
    .eq("job_id", jobId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const n = Number(prev?.version ?? 0) + 1;
  const base = `${userId}/${jobId}/v${n}`;
  const cvPath = `${base}/${docFileName(fullName, "cv")}`;
  const coverPath = `${base}/${docFileName(fullName, "cover_letter")}`;
  const report = {
    before: r.before,
    after: r.after,
    coverage: r.coverage,
    gaps: r.gaps,
    warnings: r.warnings,
    models: r.models,
    requests: r.requests,
  };
  const rows: Record<string, unknown>[] = [];
  if (r.cv) {
    await upload(db, cvPath, r.cv.pdf, "application/pdf");
    rows.push({
      job_id: jobId,
      user_id: userId,
      kind: "cv",
      version: n,
      run_id: runId,
      tex: r.cv.tex,
      pdf_path: cvPath,
      tex_path: null,
      edits: r.cv.edits,
      grounding_report: { dropped: r.cv.dropped, gaps: r.gaps },
      layout_report: { pages: r.cv.pages, trims: r.cv.trims },
      ats_report: r.cv.ats,
      report,
    });
  }
  await upload(db, coverPath, r.cover.pdf, "application/pdf");
  rows.push({
    job_id: jobId,
    user_id: userId,
    kind: "cover_letter",
    version: n,
    run_id: runId,
    tex: r.cover.tex,
    body_text: r.cover.bodyText,
    pdf_path: coverPath,
    tex_path: null,
    grounding_report: { removed: r.cover.removed },
    layout_report: { pages: r.cover.pages, words: r.cover.words },
    report: r.cv ? report : { warnings: r.warnings, models: r.models, requests: r.requests },
  });
  must(await db.from("documents").insert(rows));
  return n;
}
