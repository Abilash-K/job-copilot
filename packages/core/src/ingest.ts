/**
 * Ingest one fetched job (spec 4.2 / 6 / 7): dedupe FIRST (no detail cost for known jobs), then the cheap
 * deterministic pre-filter on title/company/location, then fetch details only for survivors, then the
 * full pre-filter (years, keyword overlap) once the description is known.
 */
import { canonicalUrl, decideIngest, normaliseCompany, pairOf } from "./dedupe.js";
import { addJob, type NewJobInput, type Repo } from "./pipeline.js";
import { DEFAULT_FILTERS, prefilter, type Filters } from "./prefilter.js";

export type IngestOutcome =
  | { outcome: "new"; jobId: string }
  | { outcome: "filtered"; jobId: string; rule: string }
  | { outcome: "duplicate"; jobId: string; locked: boolean }
  | { outcome: "closed" }
  | { outcome: "applied" }
  | { outcome: "invalid"; error: string };

export async function ingestRaw(
  repo: Repo,
  input: NewJobInput & { active?: boolean },
  opts: {
    filters?: Filters;
    detail?: () => Promise<
      { description?: string | null; active?: boolean } & Partial<NewJobInput>
    >;
  } = {},
): Promise<IngestOutcome> {
  const filters = opts.filters ?? DEFAULT_FILTERS;
  if (input.active === false) return { outcome: "closed" };

  // 1. Known job? (url / job_key / pair / fuzzy_key) → just record the sighting, no detail fetch.
  const probe = decideIngest({ ...input, description: null }, []);
  if (probe.action === "invalid") return { outcome: "invalid", error: probe.error };
  if (probe.action === "insert") {
    const existing = await repo.findCandidates({
      url: input.url.trim().replace(/#.*$/, "").replace(/\/+$/, ""),
      jobKey: probe.jobKey,
      fuzzyKey: probe.fuzzyKey,
      pairKey: pairOf(input.company, input.title).replace("\u0000", "|"),
      companyNorm: normaliseCompany(input.company),
    });
    const quick = decideIngest({ ...input, description: null }, existing);
    if (quick.action === "skip_applied") return { outcome: "applied" };
    if (quick.action === "merge") {
      // Known job: record the sighting directly (no second lookup, no detail fetch). Status is untouched.
      await repo.addSighting(quick.jobId, {
        source: input.source,
        sourceJobId: input.sourceJobId ?? null,
        url: canonicalUrl(input.url),
      });
      await repo.touchJob(quick.jobId);
      return { outcome: "duplicate", jobId: quick.jobId, locked: quick.locked };
    }
  }

  // 2. Cheap pre-filter before paying for details.
  const early = prefilter(
    {
      title: input.title,
      company: input.company,
      location: input.location,
      workMode: input.workMode,
    },
    filters,
  );
  let job = input;
  if (early.pass && opts.detail && (!input.description || input.description.length < 200)) {
    try {
      const d = await opts.detail();
      if (d.active === false) return { outcome: "closed" };
      job = {
        ...input,
        ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== null)),
      } as typeof input;
    } catch {
      // keep the list data; scoring copes with a shorter description
    }
  }

  // 3. Store (full dedupe again — the description can reveal a cross-source near-duplicate).
  const added = await addJob(repo, job);
  if (added.outcome === "invalid") return { outcome: "invalid", error: added.error };
  if (added.outcome === "skipped_applied") return { outcome: "applied" };
  if (added.outcome === "merged")
    return { outcome: "duplicate", jobId: added.jobId, locked: added.locked };

  // 4. Full pre-filter with the description.
  const verdict = early.pass
    ? prefilter(
        {
          title: job.title,
          company: job.company,
          location: job.location,
          workMode: job.workMode,
          description: job.description,
        },
        filters,
      )
    : early;
  if (!verdict.pass) {
    await repo.updateJob(added.jobId, {
      status: "skipped",
      skip_kind: "filtered",
      status_reason: verdict.reason,
    });
    return { outcome: "filtered", jobId: added.jobId, rule: verdict.rule };
  }
  return { outcome: "new", jobId: added.jobId };
}
