import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";
import { TrendingUp } from "lucide-react";
import { funnelSummary, type FunnelWeek } from "@jc/core/browser";
import { getSettings } from "@/lib/ops";
import { getFunnel } from "@/lib/polish";
import { ErrorNote } from "./States";
import { Meter } from "./app/Meter";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const pct = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);
const weekLabel = (w: string) =>
  new Date(`${w}T00:00:00Z`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/**
 * Weekly funnel vs the 30-day plan (Phase 5). Not a chart: three headline numbers against their
 * weekly targets (meters), then the last weeks as a table, so it reads the same on a 360 px phone.
 */
export function FunnelCard() {
  const funnel = useQuery({ queryKey: ["funnel"], queryFn: () => getFunnel(5) });
  const settings = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const plan = settings.data?.settings.plan ?? {
    weeklyApplications: 15,
    weeklyScreens: 3,
    weeklyInterviews: 1,
  };
  if (funnel.error) return <ErrorNote error={funnel.error} onRetry={() => void funnel.refetch()} />;
  const weeks: FunnelWeek[] = funnel.data ?? [];
  const now = weeks.at(-1);
  const last4 = weeks.slice(-4);
  const sum = funnelSummary(last4);
  const tiles = [
    { label: "Applications", value: now?.applied ?? 0, target: plan.weeklyApplications },
    { label: "Screens", value: now?.screening ?? 0, target: plan.weeklyScreens },
    { label: "Interviews", value: now?.interview ?? 0, target: plan.weeklyInterviews },
  ];

  return (
    <Card className="gap-0 py-0 mb-5" aria-busy={funnel.isLoading}>
      <CardHeader className="flex items-center p-3 flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-0">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <TrendingUp size={18} className="text-primary" /> This week vs your plan
        </h2>
        <RouterLink to="/settings/search#plan" className="text-xs text-primary">
          Edit targets
        </RouterLink>
      </CardHeader>
      <CardContent className="flex flex-col p-3 gap-5 px-5 pb-5">
        <div className="grid gap-4 sm:grid-cols-3">
          {tiles.map((t) => (
            <div key={t.label} className="flex flex-col gap-1.5">
              <p className="text-xs text-muted-foreground">{t.label}</p>
              <p className="text-2xl font-semibold text-foreground tabular-nums">
                {t.value}
                <span className="text-sm font-normal text-muted-foreground"> / {t.target}</span>
              </p>
              <Meter
                aria-label={`${t.label}: ${t.value} of ${t.target} this week`}
                value={t.target ? Math.min(100, (t.value / t.target) * 100) : 0}
                tone={t.target && t.value >= t.target ? "success" : "primary"}
              />
            </div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Funnel by week (Monday start, IST)</caption>
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="py-1 text-left font-medium">Week of</th>
                <th className="text-right font-medium">Applied</th>
                <th className="text-right font-medium">Screens</th>
                <th className="text-right font-medium">Interviews</th>
                <th className="text-right font-medium">Offers</th>
              </tr>
            </thead>
            <tbody>
              {[...last4].reverse().map((w, i) => (
                <tr key={w.week} className="border-t border-border">
                  <td className="py-1.5 text-foreground/75">
                    {i === 0 ? "This week" : weekLabel(w.week)}
                  </td>
                  <td className="text-right">{w.applied}</td>
                  <td className="text-right">{w.screening}</td>
                  <td className="text-right">{w.interview}</td>
                  <td className="text-right">{w.offer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Last 4 weeks: {sum.applied} applied → {plural(sum.screening, "screen")} (
          {pct(sum.screenRate)}) → {plural(sum.interview, "interview")} ({pct(sum.interviewRate)} of
          screens). 30-day plan: {plural(plan.weeklyApplications * 4, "application")},{" "}
          {plural(plan.weeklyScreens * 4, "screen")},{" "}
          {plural(plan.weeklyInterviews * 4, "interview")}.
        </p>
      </CardContent>
    </Card>
  );
}
