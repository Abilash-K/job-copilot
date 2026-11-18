import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";
import { funnelSummary, type FunnelWeek } from "@jc/core/browser";
import { getSettings } from "@/lib/ops";
import { getFunnel } from "@/lib/polish";
import { ErrorNote } from "./States";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const pct = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);
const weekLabel = (w: string) =>
  new Date(`${w}T00:00:00Z`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** Weekly funnel vs the 30-day plan (Phase 5): three numbers against target, then the last 4 weeks. */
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
    <Card className="mb-6" aria-busy={funnel.isLoading}>
      <CardHeader>
        <CardTitle>
          <h2>This week vs your plan</h2>
        </CardTitle>
        <CardDescription>
          {sum.screenRate === null
            ? "Screen and interview rates show once you've applied"
            : sum.interviewRate === null
              ? `Last 4 weeks: ${pct(sum.screenRate)} of applications got a screen`
              : `Last 4 weeks: ${pct(sum.screenRate)} of applications got a screen, ${pct(sum.interviewRate)} of screens an interview`}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <RouterLink to="/settings/search#plan">Edit targets</RouterLink>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="grid gap-6 sm:grid-cols-3">
          {tiles.map((t) => (
            <div key={t.label} className="grid gap-2">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">{t.label}</span>
                <span className="text-sm tabular-nums">
                  <span className="text-2xl font-medium">{t.value}</span>
                  <span className="text-muted-foreground"> / {t.target}</span>
                </span>
              </div>
              <Progress
                aria-label={`${t.label}: ${t.value} of ${t.target} this week`}
                value={t.target ? Math.min(100, (t.value / t.target) * 100) : 0}
                className="h-1.5"
              />
            </div>
          ))}
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Week of</TableHead>
              <TableHead className="text-right">Applied</TableHead>
              <TableHead className="text-right">Screens</TableHead>
              <TableHead className="text-right">Interviews</TableHead>
              <TableHead className="text-right">Offers</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {[...last4].reverse().map((w, i) => (
              <TableRow key={w.week}>
                <TableCell className="text-muted-foreground">
                  {i === 0 ? "This week" : weekLabel(w.week)}
                </TableCell>
                <TableCell className="text-right">{w.applied}</TableCell>
                <TableCell className="text-right">{w.screening}</TableCell>
                <TableCell className="text-right">{w.interview}</TableCell>
                <TableCell className="text-right">{w.offer}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
