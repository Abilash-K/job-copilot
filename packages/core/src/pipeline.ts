/**
 * Job pipeline shared by the Edge Function (manual add / re-score) and the runner (Phase 2):
 * guard → dedupe (exact + fuzzy) → insert/merge → triage score → keyword coverage → status.
 * Storage is behind `Repo` so the same logic runs against Supabase and an in-memory fake in tests.
 */
import type { ZodType, ZodTypeDef } from "zod";
import {
  canonicalUrl,
  decideIngest,
  normaliseCompany,
  pairOf,
  simhash,
  type ExistingJob,
  type MatchReason,
} from "./dedupe.js";
import { postingGuard } from "./postingGuard.js";
import { DEFAULT_WEIGHTS, WeightsSchema, type Weights } from "./scoring.js";
import { isLocked, type JobStatus } from "./statuses.js";
import {
  buildTriageMessages,
  evaluateTriage,
  RUBRIC_VERSION,
  TriageSchema,
  type Triage,
} from "./triage.js";
import { keywordCoverage, latexToText } from "./coverage.js";
import { SCORE_RUBRIC } from "./generated/prompts.js";

export interface NewJobInput {
  source: string;
  sourceJobId?: string | null;
  url: string;
  title: string;
  company?: string | null;
  location?: string | null;
  workMode?: string | null;
  postedAt?: string | null;
  deadline?: string | null;
  employmentType?: string | null;
  salary?: unknown;
  /** Raw description (HTML or text). Only the guarded clean text is ever stored or sent to an LLM. */
  description?: string | null;
}

export interface JobRow {
  id: string;
  job_key: string;
  fuzzy_key: string;
  pair_key: string;
  company_norm: string;
  title: string;
  company: string | null;
  location: string | null;
  work_mode: string | null;
  url: string;
  description: string | null;
  description_hash: string | null;
  posted_at: string | null;
  deadline: string | null;
  employment_type: string | null;
  salary: unknown;
  status: JobStatus;
  status_reason: string | null;
  skip_kind: "filtered" | "excluded" | null;
  guard_flag: string | null;
  first_seen: string;
}

export interface ScoreRow {
  job_id: string;
  kind: "triage" | "post_tailor";
  technical: number;
  experience: number;
  behavioral: number;
  career: number;
  location_verdict: string;
  language_gate: string;
  eligibility_gate: string;
  overall: number;
  verdict: string;
  strengths: string[];
  gaps: string[];
  keywords: string[];
  reasons: string;
  keyword_coverage: number | null;
  model: string;
  rubric_version: string;
}

export interface ProfileData {
  profile_md: string | null;
  master_resume_tex: string | null;
  weights: unknown;
}

export interface Repo {
  /** Every stored job that could match by url / job_key / fuzzy_key / pair / normalised company. */
  findCandidates(q: {
    url: string;
    jobKey: string;
    fuzzyKey: string;
    pairKey: string;
    companyNorm: string;
  }): Promise<ExistingJob[]>;
  insertJob(row: Omit<JobRow, "id" | "first_seen">): Promise<string>;
  addSighting(
    jobId: string,
    s: { source: string; sourceJobId?: string | null; url: string },
  ): Promise<void>;
  touchJob(jobId: string): Promise<void>;
  getJob(jobId: string): Promise<JobRow | null>;
  updateJob(jobId: string, patch: Partial<JobRow>): Promise<void>;
  latestScore(jobId: string, kind: "triage" | "post_tailor"): Promise<ScoreRow | null>;
  saveScore(row: ScoreRow): Promise<void>;
  getProfile(): Promise<ProfileData>;
}

export interface LlmLike {
  chatJson<T>(
    task: "triage" | "tailor" | "review",
    messages: { role: "system" | "user" | "assistant"; content: string }[],
    schema: ZodType<T, ZodTypeDef, unknown>,
  ): Promise<{ data: T; model: string }>;
}

export type AddResult =
  | { outcome: "inserted"; jobId: string; guardFlag: string | null }
  | { outcome: "merged"; jobId: string; reason: MatchReason; locked: boolean }
  | { outcome: "skipped_applied" }
  | { outcome: "invalid"; error: string };

const pairKeyOf = (company: string | null | undefined, title: string) =>
  pairOf(company, title).replace("\u0000", "|");

export async function addJob(repo: Repo, input: NewJobInput): Promise<AddResult> {
  const guarded = input.description ? postingGuard(input.description, "auto") : null;
  const clean = guarded?.clean.trim() || null;
  const candidate = { ...input, description: clean };
  let probe;
  try {
    probe = decideIngest(candidate, []);
  } catch (e) {
    return { outcome: "invalid", error: (e as Error).message };
  }
  if (probe.action === "invalid") return { outcome: "invalid", error: probe.error };
  if (probe.action !== "insert") throw new Error("unreachable");

  const existing = await repo.findCandidates({
    url: canonicalUrl(input.url),
    jobKey: probe.jobKey,
    fuzzyKey: probe.fuzzyKey,
    pairKey: pairKeyOf(input.company, input.title),
    companyNorm: normaliseCompany(input.company),
  });
  const decision = decideIngest(candidate, existing);
  const sighting = {
    source: input.source,
    sourceJobId: input.sourceJobId ?? null,
    url: canonicalUrl(input.url),
  };

  switch (decision.action) {
    case "invalid":
      return { outcome: "invalid", error: decision.error };
    case "skip_applied":
      return { outcome: "skipped_applied" };
    case "merge":
      // Merge: new sighting + last_seen. Status is untouched, so a locked (applied/dismissed) job stays hidden.
      await repo.addSighting(decision.jobId, sighting);
      await repo.touchJob(decision.jobId);
      return {
        outcome: "merged",
        jobId: decision.jobId,
        reason: decision.reason,
        locked: decision.locked,
      };
    case "insert": {
      const guardFlag = guarded?.flagged ? guarded.verdict : null;
      const jobId = await repo.insertJob({
        job_key: decision.jobKey,
        fuzzy_key: decision.fuzzyKey,
        pair_key: pairKeyOf(input.company, input.title),
        company_norm: normaliseCompany(input.company),
        title: input.title.trim(),
        company: input.company?.trim() || null,
        location: input.location ?? null,
        work_mode: input.workMode ?? null,
        url: input.url.trim(),
        description: clean,
        description_hash: clean && clean.length >= 80 ? simhash(clean) : null,
        posted_at: input.postedAt ?? null,
        deadline: input.deadline ?? null,
        employment_type: input.employmentType ?? null,
        salary: input.salary ?? null,
        status: "new",
        status_reason: null,
        skip_kind: null,
        guard_flag: guardFlag,
      });
      await repo.addSighting(jobId, sighting);
      return { outcome: "inserted", jobId, guardFlag };
    }
  }
}

export type ScoreResult =
  | { outcome: "scored"; score: ScoreRow; status: JobStatus; vetoed: boolean }
  | { outcome: "cached"; score: ScoreRow }
  | { outcome: "queued"; reason: string }
  | { outcome: "not_found" }
  | { outcome: "no_description" };

/** Statuses a (re-)score may move. Anything the user has acted on keeps its status. */
export const SCORABLE: JobStatus[] = ["new", "ranked", "skipped"];

export async function scoreJob(
  repo: Repo,
  llm: LlmLike,
  jobId: string,
  opts: { force?: boolean } = {},
): Promise<ScoreResult> {
  const job = await repo.getJob(jobId);
  if (!job) return { outcome: "not_found" };
  if (!job.description || job.description.length < 50) return { outcome: "no_description" };
  const prev = await repo.latestScore(jobId, "triage");
  if (prev && !opts.force) return { outcome: "cached", score: prev }; // never re-score unless forced (rank_state rule)

  const ctx = await scoringContext(repo);
  const messages = buildTriageMessages({
    rubricMd: SCORE_RUBRIC,
    profileMd: ctx.profileMd,
    resumeText: ctx.resumeText,
    job: {
      title: job.title,
      company: job.company,
      location: job.location,
      cleanDescription: job.description,
    },
  });

  let data: Triage, model: string;
  try {
    ({ data, model } = await llm.chatJson("triage", messages, TriageSchema));
  } catch (e) {
    const err = e as Error & { rateLimited?: boolean };
    if (err.rateLimited)
      return {
        outcome: "queued",
        reason: "All free models are rate-limited; will retry on the next run.",
      };
    throw e;
  }
  const r = await applyTriage(repo, job, data, model, ctx);
  return { outcome: "scored", ...r };
}

export interface ScoringContext {
  weights: Weights;
  resumeText: string;
  profileMd: string;
}

export async function scoringContext(repo: Repo): Promise<ScoringContext> {
  const profile = await repo.getProfile();
  return {
    weights: WeightsSchema.safeParse(profile.weights).success
      ? (profile.weights as Weights)
      : DEFAULT_WEIGHTS,
    resumeText: profile.master_resume_tex ? latexToText(profile.master_resume_tex) : "",
    profileMd: profile.profile_md ?? "",
  };
}

/** Turn a validated triage reply into a stored score + status change (shared by single and batch scoring). */
export async function applyTriage(
  repo: Repo,
  job: JobRow,
  data: Triage,
  model: string,
  ctx: ScoringContext,
): Promise<{ score: ScoreRow; status: JobStatus; vetoed: boolean }> {
  const outcome = evaluateTriage(data, ctx.weights);
  const coverage =
    data.keywords.length && ctx.resumeText
      ? keywordCoverage(data.keywords, ctx.resumeText).coverage
      : null;
  const score: ScoreRow = {
    job_id: job.id,
    kind: "triage",
    ...data.scores,
    location_verdict: data.location,
    language_gate: data.language_gate,
    eligibility_gate: data.eligibility_gate,
    overall: outcome.overall,
    verdict: outcome.vetoed ? "Excluded" : outcome.verdict,
    strengths: data.strengths,
    gaps: data.gaps,
    keywords: data.keywords,
    reasons: data.one_line_reason,
    keyword_coverage: coverage,
    model,
    rubric_version: RUBRIC_VERSION,
  };
  await repo.saveScore(score);

  const patch: Partial<JobRow> = {};
  if (!job.deadline && data.deadline) patch.deadline = data.deadline;
  if (!job.employment_type && data.employment_type) patch.employment_type = data.employment_type;
  let status = job.status;
  if (SCORABLE.includes(job.status) && !isLocked(job.status)) {
    status = outcome.vetoed ? "skipped" : "ranked";
    patch.status = status;
    patch.skip_kind = outcome.vetoed ? "excluded" : null;
    patch.status_reason = outcome.vetoReason;
  }
  if (Object.keys(patch).length) await repo.updateJob(job.id, patch);
  return { score, status, vetoed: outcome.vetoed };
}
