import type { JobStatus } from "@jc/core/browser";
import { supabase } from "./supabase";

export interface JobCardRow {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  work_mode: string | null;
  url: string;
  posted_at: string | null;
  deadline: string | null;
  first_seen: string;
  status: JobStatus;
  status_reason: string | null;
  skip_kind: "filtered" | "excluded" | null;
  guard_flag: string | null;
  overall: number | null;
  verdict: string | null;
  technical: number | null;
  experience: number | null;
  behavioral: number | null;
  career: number | null;
  strengths: string[] | null;
  gaps: string[] | null;
  keyword_coverage: number | null;
  sources: string[];
  applied_at: string | null;
  channel: string | null;
  follow_up_on: string | null;
  /** Phase 5 (absent until the phase5 migration is applied). */
  followed_up_at?: string | null;
  follow_up_count?: number | null;
  application_notes?: string | null;
  /** PDFs attached to the application (else the latest generated). */
  cv_pdf_path?: string | null;
  cover_pdf_path?: string | null;
}

export interface ScoreDetail {
  technical: number;
  experience: number;
  behavioral: number;
  career: number;
  overall: number;
  verdict: string;
  eligibility_gate: string;
  language_gate: string;
  location_verdict: string;
  strengths: string[];
  gaps: string[];
  keywords: string[] | null;
  reasons: string;
  keyword_coverage: number | null;
  model: string;
  created_at: string;
}

export interface JobDetail {
  job: JobCardRow & { description: string | null; employment_type: string | null };
  score: ScoreDetail | null;
  sightings: { source: string; url: string; seen_at: string }[];
  application: {
    applied_at: string;
    channel: string | null;
    notes: string | null;
    follow_up_on: string | null;
  } | null;
}

export interface Profile {
  user_id: string;
  full_name: string | null;
  master_resume_tex: string | null;
  weights: Record<string, number> | null;
}

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export const INBOX_STATUSES: JobStatus[] = ["ranked"];
export const WAITING_STATUSES: JobStatus[] = ["new"];
export const SHORTLIST_STATUSES: JobStatus[] = ["shortlisted", "tailored"];
export const TRACKER_STATUSES: JobStatus[] = [
  "applied",
  "screening",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
];

/** Rank: overall desc, then nearer deadline, then newer posting (spec 7 step 5). */
export function rankCards(rows: JobCardRow[]): JobCardRow[] {
  const t = (d: string | null, fallback: number) => (d ? Date.parse(d) : fallback);
  return [...rows].sort(
    (a, b) =>
      (b.overall ?? -1) - (a.overall ?? -1) ||
      t(a.deadline, Infinity) - t(b.deadline, Infinity) ||
      t(b.posted_at ?? b.first_seen, 0) - t(a.posted_at ?? a.first_seen, 0),
  );
}

export async function listCards(statuses: JobStatus[]): Promise<JobCardRow[]> {
  const rows = check(
    await db().from("job_cards").select("*").in("status", statuses).limit(500),
  ) as JobCardRow[];
  return rankCards(rows);
}

export async function getJobDetail(id: string): Promise<JobDetail> {
  const c = db();
  const [card, desc, score, sightings, application] = await Promise.all([
    c.from("job_cards").select("*").eq("id", id).single(),
    c.from("jobs").select("description,employment_type").eq("id", id).single(),
    c
      .from("scores")
      .select("*")
      .eq("job_id", id)
      .eq("kind", "triage")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    c.from("job_sources").select("source,url,seen_at").eq("job_id", id).order("seen_at"),
    c
      .from("applications")
      .select("applied_at,channel,notes,follow_up_on")
      .eq("job_id", id)
      .maybeSingle(),
  ]);
  // PGRST116 = zero rows for .single(); 22P02 = malformed uuid in the URL. Both mean "no such job".
  const code = (card.error as { code?: string } | null)?.code;
  if (code === "PGRST116" || code === "22P02")
    throw Object.assign(new Error("Job not found"), { code: "not_found" });
  return {
    job: {
      ...(check(card) as JobCardRow),
      ...(check(desc) as { description: string | null; employment_type: string | null }),
    },
    score: check(score) as ScoreDetail | null,
    sightings: check(sightings) as JobDetail["sightings"],
    application: check(application) as JobDetail["application"],
  };
}

export async function setStatus(id: string, status: JobStatus, reason: string | null = null) {
  check(
    await db()
      .from("jobs")
      .update({
        status,
        status_reason: reason,
        ...(status === "ranked" || status === "new" ? { skip_kind: null } : {}),
      })
      .eq("id", id),
  );
}

export async function markApplied(
  id: string,
  a: { appliedAt: string; channel: string; notes: string; followUpOn: string },
) {
  check(
    await db().rpc("mark_applied", {
      p_job_id: id,
      p_applied_at: new Date(`${a.appliedAt}T12:00:00`).toISOString(),
      p_channel: a.channel || null,
      p_notes: a.notes || null,
      p_follow_up_on: a.followUpOn || null,
    }),
  );
}

export type AddJobResponse =
  | {
      outcome: "inserted" | "merged";
      jobId: string;
      locked?: boolean;
      reason?: string;
      score?: { outcome: string; error?: string; reason?: string };
    }
  | { outcome: "skipped_applied" }
  | {
      outcome: "needs_text";
      message: string;
      partial: { title?: string; company?: string; location?: string };
    };

async function invokeJobs<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke("jobs", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx
      ? ((await ctx.json().catch(() => null)) as { error?: string } | null)?.error
      : null;
    throw new Error(msg ?? error.message);
  }
  return data as T;
}

export const addJob = (b: {
  url?: string;
  text?: string;
  title?: string;
  company?: string;
  location?: string;
}) => invokeJobs<AddJobResponse>({ action: "add", ...b });
export const rescore = (jobId: string) =>
  invokeJobs<{ outcome: string; reason?: string }>({ action: "score", jobId, force: true });

export async function getProfile(): Promise<Profile | null> {
  return check(
    await db().from("profiles").select("user_id,full_name,master_resume_tex,weights").maybeSingle(),
  ) as Profile | null;
}
export async function saveProfile(userId: string, patch: Partial<Omit<Profile, "user_id">>) {
  check(
    await db()
      .from("profiles")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("user_id", userId),
  );
}
