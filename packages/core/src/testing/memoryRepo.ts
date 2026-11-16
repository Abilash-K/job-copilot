/** In-memory Repo for tests: same semantics the Supabase repo implements. */
import type { ExistingJob } from "../dedupe.js";
import type { JobRow, ProfileData, Repo, ScoreRow } from "../pipeline.js";

export class MemoryRepo implements Repo {
  jobs = new Map<string, JobRow & { last_seen: string }>();
  sightings: { job_id: string; source: string; source_job_id: string | null; url: string }[] = [];
  scores: (ScoreRow & { created_at: number })[] = [];
  profile: ProfileData = { profile_md: "", master_resume_tex: "", weights: null };
  private seq = 0;

  async findCandidates(q: {
    url: string;
    jobKey: string;
    fuzzyKey: string;
    pairKey: string;
    companyNorm: string;
  }) {
    const byUrl = new Set(
      this.sightings.filter((s) => s.url.replace(/\/+$/, "") === q.url).map((s) => s.job_id),
    );
    return [...this.jobs.values()]
      .filter(
        (j) =>
          byUrl.has(j.id) ||
          j.job_key === q.jobKey ||
          j.fuzzy_key === q.fuzzyKey ||
          j.pair_key === q.pairKey ||
          (!!q.companyNorm && j.company_norm === q.companyNorm),
      )
      .map((j): ExistingJob => ({
        id: j.id,
        job_key: j.job_key,
        fuzzy_key: j.fuzzy_key,
        company: j.company,
        title: j.title,
        posted_at: j.posted_at,
        first_seen: j.first_seen,
        description_hash: j.description_hash,
        status: j.status,
        urls: this.sightings
          .filter((s) => s.job_id === j.id)
          .map((s) => s.url.replace(/#.*$/, "").replace(/\/+$/, "")),
      }));
  }
  async insertJob(row: Omit<JobRow, "id" | "first_seen">) {
    if ([...this.jobs.values()].some((j) => j.job_key === row.job_key))
      throw new Error("unique (user_id, job_key) violated");
    const id = `job-${++this.seq}`;
    const now = new Date().toISOString();
    this.jobs.set(id, { ...row, id, first_seen: now, last_seen: now });
    return id;
  }
  async addSighting(
    jobId: string,
    s: { source: string; sourceJobId?: string | null; url: string },
  ) {
    if (
      !this.sightings.some((x) => x.job_id === jobId && x.source === s.source && x.url === s.url)
    ) {
      this.sightings.push({
        job_id: jobId,
        source: s.source,
        source_job_id: s.sourceJobId ?? null,
        url: s.url,
      });
    }
  }
  async touchJob(jobId: string) {
    const j = this.jobs.get(jobId);
    if (j) j.last_seen = new Date().toISOString();
  }
  async getJob(jobId: string) {
    return this.jobs.get(jobId) ?? null;
  }
  async updateJob(jobId: string, patch: Partial<JobRow>) {
    const j = this.jobs.get(jobId);
    if (j) Object.assign(j, patch);
  }
  async latestScore(jobId: string, kind: "triage" | "post_tailor") {
    return this.scores.filter((s) => s.job_id === jobId && s.kind === kind).at(-1) ?? null;
  }
  async saveScore(row: ScoreRow) {
    this.scores.push({ ...row, created_at: Date.now() });
  }
  async getProfile() {
    return this.profile;
  }
}
