/** Phase 5: follow-up reminders, weekly funnel data, CSV export. */
import { weeklyFunnel, type FunnelWeek } from "@jc/core/browser";
import { supabase } from "./supabase";
import type { JobCardRow } from "./api";
import { daysSince } from "./format";

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const plusDays = (days: number) => {
  const d = new Date(Date.now() + 5.5 * 3600_000);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Followed up: record it and remind again in `nextInDays` (null = stop reminding). */
export async function logFollowUp(jobId: string, nextInDays: number | null) {
  check(
    await db().rpc("log_follow_up", {
      p_job_id: jobId,
      p_next: nextInDays === null ? null : plusDays(nextInDays),
    }),
  );
}

/** Not now: push the reminder back without recording a follow-up. */
export async function snoozeFollowUp(jobId: string, days: number) {
  check(
    await db()
      .from("applications")
      .update({ follow_up_on: plusDays(days) })
      .eq("job_id", jobId),
  );
}

/** The last `weeks` IST weeks of the funnel (applications → screens → interviews → offers). */
export async function getFunnel(weeks = 5): Promise<FunnelWeek[]> {
  const since = new Date(Date.now() - (weeks * 7 + 7) * 86_400_000).toISOString();
  const [apps, events] = await Promise.all([
    db().from("applications").select("job_id,applied_at").gte("applied_at", since),
    db().from("status_events").select("job_id,to_status,at").gte("at", since).limit(5000),
  ]);
  return weeklyFunnel(
    check(apps) as { job_id: string; applied_at: string | null }[],
    check(events) as { job_id: string; to_status: string; at: string }[],
    { weeks },
  );
}

// ---------------------------------------------------------------- CSV

const CSV_COLUMNS: [string, (r: JobCardRow) => unknown][] = [
  ["Title", (r) => r.title],
  ["Company", (r) => r.company],
  ["Status", (r) => r.status],
  ["Applied on", (r) => r.applied_at?.slice(0, 10)],
  ["Days since applied", (r) => daysSince(r.applied_at)],
  ["Channel", (r) => r.channel],
  ["Follow-up due", (r) => r.follow_up_on],
  ["Last followed up", (r) => r.followed_up_at?.slice(0, 10)],
  ["Follow-ups sent", (r) => r.follow_up_count ?? 0],
  ["Location", (r) => r.location],
  ["Work mode", (r) => r.work_mode],
  ["Score", (r) => r.overall],
  ["Sources", (r) => (r.sources ?? []).join(" ")],
  ["URL", (r) => r.url],
  ["Notes", (r) => r.application_notes],
];

/** RFC 4180 CSV with a header row. Cells that a spreadsheet would run as a formula are neutralised. */
export function toCsv(rows: JobCardRow[]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    CSV_COLUMNS.map(([h]) => cell(h)).join(","),
    ...rows.map((r) => CSV_COLUMNS.map(([, f]) => cell(f(r))).join(",")),
  ].join("\r\n");
}

/** Save a CSV in the browser (BOM so Excel reads UTF-8 names correctly). */
export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
