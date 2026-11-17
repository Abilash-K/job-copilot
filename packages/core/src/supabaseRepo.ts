/** Repo backed by Supabase (PostgREST). Works with a user-JWT client (RLS) or a service-role client + userId. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExistingJob } from "./dedupe.js";
import type { JobRow, ProfileData, Repo, ScoreRow } from "./pipeline.js";

const q = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export class SupabaseRepo implements Repo {
  constructor(
    private readonly db: SupabaseClient,
    /** Required with a service-role client (runner); omit with a user client (defaults to auth.uid()). */
    private readonly userId?: string,
  ) {}

  private owned<T extends object>(row: T): T & { user_id?: string } {
    return this.userId ? { ...row, user_id: this.userId } : row;
  }

  async findCandidates(c: {
    url: string;
    jobKey: string;
    fuzzyKey: string;
    pairKey: string;
    companyNorm: string;
  }) {
    const cols = "id,job_key,fuzzy_key,company,title,posted_at,first_seen,description_hash,status";
    const ors = [
      `job_key.eq.${q(c.jobKey)}`,
      `fuzzy_key.eq.${q(c.fuzzyKey)}`,
      `pair_key.eq.${q(c.pairKey)}`,
    ];
    if (c.companyNorm) ors.push(`company_norm.eq.${q(c.companyNorm)}`);
    let urlQ = this.db.from("job_sources").select("job_id").eq("url", c.url);
    let jobsQ = this.db.from("jobs").select(cols).or(ors.join(",")).limit(200);
    if (this.userId) {
      urlQ = urlQ.eq("user_id", this.userId);
      jobsQ = jobsQ.eq("user_id", this.userId);
    }
    // The URL lookup and the key lookup are independent: run them in parallel.
    const [urlRes, jobsRes] = await Promise.all([urlQ, jobsQ]);
    const jobs = must(jobsRes) as Omit<ExistingJob, "urls">[];
    const missing = [
      ...new Set((must(urlRes) as { job_id: string }[]).map((r) => r.job_id)),
    ].filter((id) => !jobs.some((j) => j.id === id));
    if (missing.length)
      jobs.push(
        ...(must(await this.db.from("jobs").select(cols).in("id", missing)) as typeof jobs),
      );
    if (!jobs.length) return [];
    const sightings = must(
      await this.db
        .from("job_sources")
        .select("job_id,url")
        .in(
          "job_id",
          jobs.map((j) => j.id),
        ),
    ) as {
      job_id: string;
      url: string;
    }[];
    return jobs.map((j) => ({
      ...j,
      urls: sightings.filter((s) => s.job_id === j.id).map((s) => s.url),
    }));
  }

  async insertJob(row: Omit<JobRow, "id" | "first_seen">) {
    const r = must(await this.db.from("jobs").insert(this.owned(row)).select("id").single()) as {
      id: string;
    };
    return r.id;
  }
  async addSighting(
    jobId: string,
    s: { source: string; sourceJobId?: string | null; url: string },
  ) {
    must(
      await this.db.from("job_sources").upsert(
        this.owned({
          job_id: jobId,
          source: s.source,
          source_job_id: s.sourceJobId ?? null,
          url: s.url,
        }),
        {
          onConflict: "job_id,source,url",
          ignoreDuplicates: true,
        },
      ),
    );
  }
  async touchJob(jobId: string) {
    must(
      await this.db.from("jobs").update({ last_seen: new Date().toISOString() }).eq("id", jobId),
    );
  }
  async getJob(jobId: string) {
    return must(
      await this.db.from("jobs").select("*").eq("id", jobId).maybeSingle(),
    ) as JobRow | null;
  }
  async updateJob(jobId: string, patch: Partial<JobRow>) {
    must(await this.db.from("jobs").update(patch).eq("id", jobId));
  }
  async latestScore(jobId: string, kind: "triage" | "post_tailor") {
    return must(
      await this.db
        .from("scores")
        .select("*")
        .eq("job_id", jobId)
        .eq("kind", kind)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ) as ScoreRow | null;
  }
  async saveScore(row: ScoreRow) {
    must(await this.db.from("scores").insert(this.owned(row)));
  }
  async getProfile() {
    let profQ = this.db.from("profiles").select("profile_md,master_resume_tex,weights");
    if (this.userId) profQ = profQ.eq("user_id", this.userId);
    const p = must(await profQ.maybeSingle()) as ProfileData | null;
    return p ?? { profile_md: null, master_resume_tex: null, weights: null };
  }
}
