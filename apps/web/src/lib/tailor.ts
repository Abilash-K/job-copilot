/** Phase 3 data access: start tailoring, watch its run, read documents, signed PDF links, cover text. */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export interface AuditedEdit {
  id: string;
  zone: string;
  old: string;
  new: string;
  reason: string;
  source_fact: string;
  problems: string[];
  llm?: { verdict: "GROUNDED" | "UNGROUNDED"; reason: string };
}
export interface Gap {
  text: string;
  why: string;
}
export interface TailorReport {
  before?: { coverage: number | null; overall: number | null };
  after?: { coverage: number | null; overall: number | null };
  coverage?: { present: string[]; missing: string[] } | null;
  gaps?: Gap[];
  warnings?: string[];
  models?: string[];
  requests?: number;
}
export interface DocumentRow {
  id: string;
  kind: "cv" | "cover_letter";
  version: number;
  created_at: string;
  pdf_path: string | null;
  tex_path: string | null;
  body_text: string | null;
  edits: AuditedEdit[] | null;
  grounding_report: { dropped?: AuditedEdit[]; gaps?: Gap[]; removed?: Gap[] } | null;
  layout_report: { pages?: number; trims?: number; words?: number } | null;
  ats_report: { ok: boolean; problems: string[]; warnings: string[] } | null;
  report: TailorReport | null;
}
export interface TailorRun {
  id: string;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  progress: Record<string, { step: string; error?: string; version?: number }> | null;
  log: string | null;
}

export async function startTailor(jobIds: string[], mode: "full" | "cover" = "full") {
  const { data, error } = await db().functions.invoke("dispatch-run", {
    body: { kind: "tailor", job_ids: jobIds, mode },
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx
      ? ((await ctx.json().catch(() => null)) as { error?: string } | null)?.error
      : null;
    throw new Error(msg ?? error.message);
  }
  return data as { runId: string; jobIds: string[]; mode: string };
}

/** Latest CV and cover letter for a job (each may come from a different version). */
export async function getDocuments(jobId: string) {
  const rows = check(
    await db()
      .from("documents")
      .select(
        "id,kind,version,created_at,pdf_path,tex_path,body_text,edits,grounding_report,layout_report,ats_report,report",
      )
      .eq("job_id", jobId)
      .order("version", { ascending: false })
      .limit(20),
  ) as DocumentRow[];
  return {
    cv: rows.find((r) => r.kind === "cv") ?? null,
    cover: rows.find((r) => r.kind === "cover_letter") ?? null,
  };
}

/** Latest tailor run touching this job (queued/running/finished). */
export async function getTailorRun(jobId: string): Promise<TailorRun | null> {
  return check(
    await db()
      .from("runs")
      .select("id,status,started_at,finished_at,progress,log")
      .eq("kind", "tailor")
      .contains("job_ids", [jobId])
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as TailorRun | null;
}

/** Short-lived link to a private Storage file. `download` sets Content-Disposition. */
export async function signedUrl(path: string, download?: string) {
  const r = await db()
    .storage.from("docs")
    .createSignedUrl(path, 600, download ? { download } : undefined);
  if (r.error) throw new Error(r.error.message);
  return r.data.signedUrl;
}

export async function saveCoverText(docId: string, text: string) {
  check(await db().from("documents").update({ body_text: text }).eq("id", docId));
}

export const ACTIVE = ["queued", "running"];

export function useTailor(jobId: string) {
  const qc = useQueryClient();
  const docs = useQuery({ queryKey: ["docs", jobId], queryFn: () => getDocuments(jobId) });
  const run = useQuery({ queryKey: ["tailor-run", jobId], queryFn: () => getTailorRun(jobId) });
  useEffect(() => {
    if (!supabase) return;
    const ch = supabase
      .channel(`tailor-${jobId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "runs" }, () => {
        qc.invalidateQueries({ queryKey: ["tailor-run", jobId] });
        qc.invalidateQueries({ queryKey: ["docs", jobId] });
        qc.invalidateQueries({ queryKey: ["job", jobId] });
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(ch);
    };
  }, [jobId, qc]);
  return { docs, run, active: !!run.data && ACTIVE.includes(run.data.status) };
}
