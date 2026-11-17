/**
 * Weekly funnel (spec Phase 5): applications → screens → interviews (→ offers), per IST week (Mon–Sun),
 * compared with the owner's 30-day plan targets (Settings → plan).
 * A job counts once per stage, in the week it FIRST reached that stage or any later one (jumping
 * straight from applied to interview still counts as a screen). Rejected/withdrawn don't advance it.
 */
export const FUNNEL_STAGES = ["applied", "screening", "interview", "offer"] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

export interface StatusEvent {
  job_id: string;
  to_status: string;
  at: string;
}
export interface AppliedRow {
  job_id: string;
  applied_at: string | null;
}

export interface FunnelWeek {
  /** Monday of the IST week, YYYY-MM-DD. */
  week: string;
  applied: number;
  screening: number;
  interview: number;
  offer: number;
}

const IST_MS = 5.5 * 3600_000;
/** Monday (YYYY-MM-DD) of the IST week containing `iso`. */
export function weekStartIST(iso: string | number | Date): string {
  const d = new Date(new Date(iso).getTime() + IST_MS);
  const dow = (d.getUTCDay() + 6) % 7; // Mon = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

const rank = (s: string) => FUNNEL_STAGES.indexOf(s as FunnelStage);

/** The last `weeks` IST weeks, oldest first; the current week is last. */
export function weeklyFunnel(
  apps: AppliedRow[],
  events: StatusEvent[],
  opts: { weeks?: number; now?: Date } = {},
): FunnelWeek[] {
  const n = opts.weeks ?? 5;
  const now = opts.now ?? new Date();
  const weeks: FunnelWeek[] = [];
  for (let i = n - 1; i >= 0; i--) {
    weeks.push({
      week: weekStartIST(now.getTime() - i * 7 * 86_400_000),
      applied: 0,
      screening: 0,
      interview: 0,
      offer: 0,
    });
  }
  const byWeek = new Map(weeks.map((w) => [w.week, w]));

  // First time each job reached each stage (or a later one).
  const first = new Map<string, Partial<Record<FunnelStage, string>>>();
  const reach = (job: string, stage: FunnelStage, at: string) => {
    const m = first.get(job) ?? {};
    if (!m[stage] || at < m[stage]!) m[stage] = at;
    first.set(job, m);
  };
  for (const a of apps) if (a.applied_at) reach(a.job_id, "applied", a.applied_at);
  for (const e of [...events].sort((x, y) => x.at.localeCompare(y.at))) {
    const r = rank(e.to_status);
    if (r < 0) continue;
    for (let k = r; k >= 1; k--) reach(e.job_id, FUNNEL_STAGES[k]!, e.at);
    // Applied date comes from the application row (it can be back-dated); events only fill gaps.
    if (!apps.some((a) => a.job_id === e.job_id && a.applied_at)) reach(e.job_id, "applied", e.at);
  }
  for (const stages of first.values()) {
    for (const [stage, at] of Object.entries(stages) as [FunnelStage, string][]) {
      const w = byWeek.get(weekStartIST(at));
      if (w) w[stage]++;
    }
  }
  return weeks;
}

export interface PlanTargets {
  weeklyApplications: number;
  weeklyScreens: number;
  weeklyInterviews: number;
}

/** Totals over the window plus conversion rates (null when there's nothing to divide by). */
export function funnelSummary(weeks: FunnelWeek[]) {
  const t = weeks.reduce(
    (s, w) => ({
      applied: s.applied + w.applied,
      screening: s.screening + w.screening,
      interview: s.interview + w.interview,
      offer: s.offer + w.offer,
    }),
    { applied: 0, screening: 0, interview: 0, offer: 0 },
  );
  const rate = (a: number, b: number) => (b ? a / b : null);
  return {
    ...t,
    screenRate: rate(t.screening, t.applied),
    interviewRate: rate(t.interview, t.screening),
  };
}
