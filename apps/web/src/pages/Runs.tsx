import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Activity, CircleAlert } from "lucide-react";
import { parseSettings } from "@jc/core/browser";
import { PageHeader } from "@/components/PageHeader";
import { FetchNowButton } from "@/components/FetchNow";
import { EmptyState } from "@/components/EmptyState";
import { ErrorNote, Loading } from "@/components/States";
import { ago } from "@/lib/format";
import {
  getApifySpend,
  getLlmUsageToday,
  getSettings,
  isRed,
  listRuns,
  listSourceHealth,
  RED_AFTER,
  sourceEnabled,
  SOURCE_NAMES,
  useLiveRuns,
  type RunRow,
  type SourceHealth,
} from "@/lib/ops";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tip } from "@/components/app/Tip";

type Variant = "success" | "warning" | "danger" | "secondary" | "info" | "outline";
const STATUS: Record<string, { label: string; variant: Variant }> = {
  ok: { label: "Working", variant: "success" },
  degraded: { label: "Having trouble", variant: "warning" },
  blocked_in_cloud: { label: "Blocked", variant: "danger" },
  budget_paused: { label: "Paused · monthly limit", variant: "warning" },
  schema_mismatch: { label: "Needs a new actor", variant: "danger" },
  standby: { label: "Standby", variant: "outline" },
  disabled: { label: "Off", variant: "outline" },
  "not run": { label: "Not checked yet", variant: "outline" },
  done: { label: "Done", variant: "success" },
  done_with_errors: { label: "Done, some failed", variant: "warning" },
  failed: { label: "Failed", variant: "danger" },
  running: { label: "Running", variant: "info" },
  queued: { label: "Queued", variant: "secondary" },
};
const status = (k: string) => STATUS[k] ?? { label: k.replace(/_/g, " "), variant: "secondary" };

function nextMonth(): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + 1, 1);
  return d.toISOString().slice(0, 10);
}

/** Dashboard stat (shadcn "section cards"): label, big number, one quiet line. */
function Stat({
  label,
  value,
  hint,
  progress,
}: {
  label: string;
  value: string;
  hint?: string;
  progress?: number;
}) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-medium tabular-nums">{value}</CardTitle>
      </CardHeader>
      {(progress !== undefined || hint) && (
        <CardFooter className="flex-col items-stretch gap-2 text-xs text-muted-foreground">
          {progress !== undefined && (
            <Progress value={Math.min(100, progress)} aria-label={label} className="h-1" />
          )}
          {hint}
        </CardFooter>
      )}
    </Card>
  );
}

/** What to do about a red source, in one line. */
function Fix({ h, state }: { h: SourceHealth; state: string }) {
  if (state === "blocked_in_cloud")
    return (
      <>
        The Apify LinkedIn backup takes over if it's on. Or run it from home:{" "}
        <code className="font-mono">pnpm runner fetch --source linkedin</code>
      </>
    );
  if (h.source.startsWith("apify-"))
    return (
      <>
        {state === "schema_mismatch" ? "The actor's output changed. " : "The actor keeps failing. "}
        <Link to="/settings/search" className="text-foreground underline underline-offset-4">
          Swap the actor in Settings
        </Link>
      </>
    );
  return <>No results or errors {RED_AFTER} runs in a row.</>;
}

function SourceRow({ h, enabled, spend }: { h: SourceHealth; enabled: boolean; spend?: number }) {
  const standby = h.source === "apify-linkedin" && enabled && !h.status;
  const state = !enabled ? "disabled" : standby ? "standby" : (h.status ?? "not run");
  const red = enabled && isRed(h);
  const st = status(state);
  return (
    <TableRow data-testid={`source-${h.source}`}>
      <TableCell className="max-w-72 whitespace-normal">
        <div className="font-medium">{SOURCE_NAMES[h.source] ?? h.source}</div>
        {red && (
          <div className="mt-0.5 text-xs text-muted-foreground">
            <Fix h={h} state={state} />
          </div>
        )}
        {standby && (
          <div className="mt-0.5 text-xs text-muted-foreground">
            Used only when LinkedIn blocks us.
          </div>
        )}
      </TableCell>
      <TableCell>
        <Tip content={h.last_error ?? st.label} className="max-w-sm">
          <Badge variant={red && st.variant !== "danger" ? "danger" : st.variant}>
            {red && state === "schema_mismatch"
              ? "Swap actor"
              : red && state === "blocked_in_cloud"
                ? "Blocked"
                : st.label}
          </Badge>
        </Tip>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {h.last_success_at ? ago(h.last_success_at) : "Never"}
      </TableCell>
      <TableCell className="text-right tabular-nums">{h.itemsThisWeek}</TableCell>
      <TableCell className="text-right text-muted-foreground tabular-nums">
        {spend === undefined ? "—" : spend > 0 && spend < 0.005 ? "<$0.01" : `$${spend.toFixed(2)}`}
      </TableCell>
    </TableRow>
  );
}

function RunDetails({ r, onClose }: { r: RunRow | null; onClose: () => void }) {
  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        {r && (
          <>
            <DialogHeader>
              <DialogTitle>Fetch details</DialogTitle>
              <DialogDescription>
                {status(r.status).label} · {r.trigger} · {ago(r.started_at)}
              </DialogDescription>
            </DialogHeader>
            {r.progress && Object.keys(r.progress).length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Found</TableHead>
                    <TableHead className="text-right">New</TableHead>
                    <TableHead className="text-right">Already seen</TableHead>
                    <TableHead className="text-right">Filtered out</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Object.entries(r.progress).map(([src, p]) => (
                    <TableRow key={src}>
                      <TableCell className="whitespace-normal">
                        {SOURCE_NAMES[src] ?? src}
                        {(p.skipped || p.errors.length > 0) && (
                          <div
                            className={`text-xs ${p.errors.length ? "text-destructive" : "text-muted-foreground"}`}
                          >
                            {p.skipped ?? p.errors[0]}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{p.fetched}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.new}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.dupes}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.filtered}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {r.log && (
              <pre className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                {r.log}
              </pre>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function Runs() {
  useLiveRuns();
  const runs = useQuery({ queryKey: ["runs"], queryFn: () => listRuns(), refetchInterval: 20_000 });
  const health = useQuery({ queryKey: ["health"], queryFn: listSourceHealth });
  const spend = useQuery({ queryKey: ["spend"], queryFn: getApifySpend });
  const llm = useQuery({ queryKey: ["llm-usage"], queryFn: getLlmUsageToday });
  const settings = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const s = settings.data?.settings ?? parseSettings(null);
  const [open, setOpen] = useState<RunRow | null>(null);

  const cap = s.sources.apify.monthlyBudgetUsd;
  const spent = spend.data?.spent ?? 0;
  const apifyPaused = spent >= cap || (health.data ?? []).some((h) => h.status === "budget_paused");
  const enabledOf = (id: string) => sourceEnabled(s, id);
  const enabled = (health.data ?? []).filter((h) => enabledOf(h.source));
  const red = enabled.filter(isRed);
  const last = runs.data?.[0];

  return (
    <>
      <PageHeader
        title="Sources"
        description="Where your jobs come from, and recent fetches."
        actions={<FetchNowButton />}
      />
      <div className="flex flex-col gap-6">
        {(red.length > 0 || apifyPaused) && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>
              {red.length > 0
                ? `${red.length} ${red.length > 1 ? "sources need" : "source needs"} attention`
                : "Apify budget reached"}
            </AlertTitle>
            <AlertDescription>
              {red.length > 0 &&
                `${red.map((h) => SOURCE_NAMES[h.source] ?? h.source).join(", ")}. Other sources keep running.`}
              {apifyPaused && ` Naukri, Indeed and Wellfound are paused until ${nextMonth()}.`}
            </AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat
            label={`Paid sources · ${spend.data?.month ? new Date(`${spend.data.month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "long", timeZone: "UTC" }) : ""}`}
            value={`$${spent.toFixed(2)} of $${cap.toFixed(2)}`}
            progress={(spent / Math.max(cap, 0.01)) * 100}
            hint={`Projected $${(spend.data?.projected ?? 0).toFixed(2)} this month`}
          />
          <Stat
            label="AI scoring today"
            value={`${llm.data ?? 0} of ${s.dailyLlmRequests}`}
            progress={((llm.data ?? 0) / s.dailyLlmRequests) * 100}
            hint="Extra jobs are scored tomorrow"
          />
          <Stat
            label="Working sources"
            value={`${enabled.length - red.length} of ${enabled.length}`}
            hint={red.length ? `${red.length} need attention` : "All good"}
          />
          <Stat
            label="Last fetch"
            value={last?.started_at ? ago(last.started_at) : "—"}
            hint={
              last
                ? `${last.stats?.new ?? 0} new jobs · ${status(last.status).label}`
                : "Nothing fetched yet"
            }
          />
        </div>

        <Card className="gap-0 pb-0">
          <CardHeader className="pb-4">
            <CardTitle>
              <h2>Sources</h2>
            </CardTitle>
            <CardDescription>
              A source turns red if it finds nothing or fails {RED_AFTER} times in a row.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {health.isLoading ? (
              <div className="px-6 pb-6">
                <Loading rows={2} />
              </div>
            ) : health.error ? (
              <div className="px-6 pb-6">
                <ErrorNote error={health.error} onRetry={() => void health.refetch()} />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Source</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last success</TableHead>
                    <TableHead className="text-right">Jobs this week</TableHead>
                    <TableHead className="pr-6 text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="[&_td:first-child]:pl-6 [&_td:last-child]:pr-6">
                  {health.data!.map((h) => (
                    <SourceRow
                      key={h.source}
                      h={h}
                      enabled={enabledOf(h.source)}
                      spend={
                        h.source.startsWith("apify-")
                          ? (spend.data?.bySource[h.source] ?? 0)
                          : undefined
                      }
                    />
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="gap-0 pb-0">
          <CardHeader className="pb-4">
            <CardTitle>
              <h2>Recent fetches</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {runs.isLoading ? (
              <div className="px-6 pb-6">
                <Loading rows={2} />
              </div>
            ) : runs.error ? (
              <div className="px-6 pb-6">
                <ErrorNote error={runs.error} onRetry={() => void runs.refetch()} />
              </div>
            ) : !runs.data?.length ? (
              <div className="px-6 pb-6">
                <EmptyState icon={Activity} title="Nothing fetched yet">
                  Press Fetch now, or wait for the next scheduled run.
                </EmptyState>
              </div>
            ) : (
              <Table aria-label="Recent fetches">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">When</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Sources</TableHead>
                    <TableHead className="text-right">Found</TableHead>
                    <TableHead className="text-right">New</TableHead>
                    <TableHead className="pr-6 text-right">
                      <span className="sr-only">Details</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.data.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="pl-6">
                        {ago(r.started_at)}
                        <div className="text-xs text-muted-foreground">{r.trigger}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={status(r.status).variant}>{status(r.status).label}</Badge>
                      </TableCell>
                      <TableCell className="hidden max-w-64 truncate text-muted-foreground md:table-cell">
                        {(r.sources ?? []).map((x) => SOURCE_NAMES[x] ?? x).join(", ") || r.kind}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.stats?.fetched ?? 0}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.stats?.new ?? 0}</TableCell>
                      <TableCell className="pr-6 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Fetch ${r.id} details`}
                          onClick={() => setOpen(r)}
                        >
                          Details
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
      <RunDetails r={open} onClose={() => setOpen(null)} />
    </>
  );
}
