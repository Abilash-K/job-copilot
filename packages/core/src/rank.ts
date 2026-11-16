/**
 * Batch ranking (spec section 7 cost controls): several jobs per LLM call, a daily request budget, and
 * fall back to single-job calls for anything a batch reply missed. Jobs left unscored stay "new" (Waiting).
 */
import type { JobRow, LlmLike, Repo } from "./pipeline.js";
import { applyTriage, scoreJob, scoringContext } from "./pipeline.js";
import { BatchTriageSchema, buildBatchTriageMessages } from "./triage.js";
import { SCORE_RUBRIC } from "./generated/prompts.js";

export interface RankStats {
  scored: number;
  excluded: number;
  queued: number;
  requests: number;
  errors: string[];
}

export async function rankJobs(
  repo: Repo,
  llm: LlmLike,
  jobIds: string[],
  opts: {
    batchSize?: number;
    /** Reserve n LLM requests against today's budget; resolves to how many were granted. */
    reserve: (n: number) => Promise<number>;
    /** Max characters of each description sent in a batch (keeps prompts inside small context windows). */
    maxDescriptionChars?: number;
  },
): Promise<RankStats> {
  const stats: RankStats = { scored: 0, excluded: 0, queued: 0, requests: 0, errors: [] };
  const size = Math.max(1, opts.batchSize ?? 5);
  const cap = opts.maxDescriptionChars ?? 6000;
  const ctx = await scoringContext(repo);

  const jobs: JobRow[] = [];
  for (const id of jobIds) {
    const j = await repo.getJob(id);
    if (j && j.description && j.description.length >= 50 && !(await repo.latestScore(id, "triage")))
      jobs.push(j);
  }

  for (let i = 0; i < jobs.length; i += size) {
    const batch = jobs.slice(i, i + size);
    if ((await opts.reserve(1)) < 1) {
      stats.queued += jobs.length - i;
      break;
    }
    stats.requests++;
    let leftover = batch;
    try {
      const { data, model } = await llm.chatJson(
        "triage",
        buildBatchTriageMessages({
          rubricMd: SCORE_RUBRIC,
          profileMd: ctx.profileMd,
          resumeText: ctx.resumeText,
          jobs: batch.map((j) => ({
            id: j.id,
            title: j.title,
            company: j.company,
            location: j.location,
            cleanDescription: j.description!.slice(0, cap),
          })),
        }),
        BatchTriageSchema,
      );
      const byId = new Map(data.results.map((r) => [r.job_id, r]));
      leftover = [];
      for (const j of batch) {
        const r = byId.get(j.id);
        if (!r) {
          leftover.push(j);
          continue;
        }
        const res = await applyTriage(repo, j, r, model, ctx);
        if (res.vetoed) stats.excluded++;
        else stats.scored++;
      }
    } catch (e) {
      const err = e as Error & { rateLimited?: boolean };
      if (err.rateLimited) {
        stats.queued += jobs.length - i;
        break;
      }
      stats.errors.push(`batch: ${err.message}`);
    }
    // Anything the batch didn't cover: one call each, still within budget.
    for (const j of leftover) {
      if ((await opts.reserve(1)) < 1) {
        stats.queued++;
        continue;
      }
      stats.requests++;
      try {
        const r = await scoreJob(repo, llm, j.id);
        if (r.outcome === "scored") {
          if (r.vetoed) stats.excluded++;
          else stats.scored++;
        } else if (r.outcome === "queued") stats.queued++;
      } catch (e) {
        stats.errors.push(`${j.id}: ${(e as Error).message}`);
      }
    }
  }
  return stats;
}
