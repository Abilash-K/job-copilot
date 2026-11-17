import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Activity, Coins, Cpu, RefreshCw } from "lucide-react";
import { parseSettings } from "@jc/core/browser";
import { Meter } from "@/components/app/Meter";
import { PageHeader } from "@/components/PageHeader";
import { FetchNowButton, useFetchNow } from "@/components/FetchNow";
import { SectionCard } from "@/components/SectionCard";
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
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Notice } from "@/components/app/Notice";
import { Tip } from "@/components/app/Tip";
import { badgeVariant, type Tone } from "@/components/app/tone";

const STATUS_COLOR: Record<string, Tone> = {
  ok: "success",
  degraded: "warning",
  blocked_in_cloud: "danger",
  budget_paused: "warning",
  schema_mismatch: "danger",
  standby: "default",
  disabled: "default",
  done: "success",
  done_with_errors: "warning",
  failed: "danger",
  running: "primary",
  queued: "default",
};

const STATUS_LABEL: Record<string, string> = {
  ok: "Healthy",
  degraded: "Degraded",
  blocked_in_cloud: "Blocked in cloud",
  budget_paused: "Budget paused",
  schema_mismatch: "Output changed",
  standby: "Standby",
  done_with_errors: "Done with errors",
};

function nextMonth(): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + 1, 1);
  return d.toISOString().slice(0, 10);
}

function HealthCard({
  h,
  enabled,
  spend,
}: {
  h: SourceHealth;
  enabled: boolean;
  /** Apify spend this month for this source (Apify sources only). */
  spend?: number;
}) {
  const standby = h.source === "apify-linkedin" && enabled && !h.status;
  const status = !enabled ? "disabled" : standby ? "standby" : (h.status ?? "not run");
  const red = enabled && isRed(h);
  const bad = Math.max(h.consecutive_errors ?? 0, h.consecutive_empty ?? 0);
  return (
    <Card
      className={`gap-0 py-0 ${red ? "border border-destructive/50" : ""}`}
      data-testid={`source-${h.source}`}
    >
      <CardContent className="flex flex-col p-3 gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-semibold text-foreground">
            {SOURCE_NAMES[h.source] ?? h.source}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            {red && (
              <Badge variant="destructive" aria-label="Needs attention">
                {status === "schema_mismatch"
                  ? "Swap actor"
                  : status === "blocked_in_cloud"
                    ? "Blocked"
                    : `${bad} bad runs`}
              </Badge>
            )}
            <Badge variant={badgeVariant(STATUS_COLOR[status] ?? "default")}>
              {STATUS_LABEL[status] ?? status.replace(/_/g, " ")}
            </Badge>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">Last success</dt>
          <dd className="text-right text-foreground">
            {h.last_success_at ? ago(h.last_success_at) : "never"}
          </dd>
          <dt className="text-muted-foreground">Items this week</dt>
          <dd className="text-right text-foreground">{h.itemsThisWeek}</dd>
          {spend !== undefined && (
            <>
              <dt className="text-muted-foreground">Apify spend (month)</dt>
              <dd className="text-right text-foreground">${spend.toFixed(3)}</dd>
            </>
          )}
        </dl>
        {h.last_error && enabled && (
          <Tip content={h.last_error} className="max-w-sm">
            <p className="truncate text-xs text-destructive">{h.last_error}</p>
          </Tip>
        )}
        {standby && (
          <p className="text-xs text-foreground/75">
            Runs automatically when LinkedIn is blocked from the cloud.
          </p>
        )}
        {status === "blocked_in_cloud" && (
          <p className="text-xs text-foreground/75">
            The Apify LinkedIn backup takes over automatically (if switched on). Or run it from
            home: <code className="text-xs">pnpm runner fetch --source linkedin</code>
          </p>
        )}
        {h.source.startsWith("apify-") && (status === "schema_mismatch" || red) && (
          <p className="text-xs text-foreground/75">
            {status === "schema_mismatch"
              ? "This actor's output no longer matches. "
              : "This actor keeps failing. "}
            <Link to="/settings/search" className="text-primary underline">
              Swap the actor in Settings
            </Link>{" "}
            (see docs/apify-actor-report.md for the runner-up).
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function RunItemTitle({ r }: { r: RunRow }) {
  const s = r.stats ?? {};
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={badgeVariant(STATUS_COLOR[r.status] ?? "default")}>
        {STATUS_LABEL[r.status] ?? r.status}
      </Badge>
      <span className="text-sm text-foreground">
        {(r.sources ?? []).map((x) => SOURCE_NAMES[x] ?? x).join(", ") || r.kind}
      </span>
      <span className="text-xs text-muted-foreground">
        {r.trigger} · {ago(r.started_at)}
      </span>
      {r.status !== "queued" && (
        <span className="text-xs text-muted-foreground">
          · {s.fetched ?? 0} fetched · {s.new ?? 0} new · {s.dupes ?? 0} dupes · {s.filtered ?? 0}{" "}
          filtered · {s.scored ?? 0} scored
          {(s.errors?.length ?? 0) > 0 && (
            <span className="text-destructive"> · {s.errors!.length} errors</span>
          )}
        </span>
      )}
    </div>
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
  // Shared with the shell's Fetch now button, so a fetch started elsewhere is reported here too.
  const fetch = useFetchNow();

  const cap = s.sources.apify.monthlyBudgetUsd;
  const spent = spend.data?.spent ?? 0;
  const apifyPaused = spent >= cap || (health.data ?? []).some((h) => h.status === "budget_paused");
  const notes = fetch.data?.dispatched.flatMap((d) => d.notes) ?? [];
  const enabledOf = (id: string) => sourceEnabled(s, id);
  const red = (health.data ?? []).filter((h) => enabledOf(h.source) && isRed(h));

  return (
    <>
      <PageHeader
        title="Runs"
        description="Fetch history, source health and spend."
        actions={<FetchNowButton />}
      />
      <div className="flex flex-col gap-6">
        {apifyPaused && (
          <Notice tone="warning" title="Apify budget reached">
            Naukri, Indeed and Wellfound are paused until {nextMonth()}. Free sources keep running.
          </Notice>
        )}
        {red.length > 0 && (
          <Notice
            tone="danger"
            title={`${red.length} ${red.length > 1 ? "sources need" : "source needs"} attention`}
          >
            {red.map((h) => SOURCE_NAMES[h.source] ?? h.source).join(", ")}: no results or errors{" "}
            {RED_AFTER} runs in a row, blocked, or the actor's output changed. Other sources keep
            running.
          </Notice>
        )}
        {fetch.isSuccess && (
          <Notice tone="success" title="Fetch started">
            Results stream in below within a few minutes.{notes.length > 0 && ` ${notes.join(" ")}`}
          </Notice>
        )}
        {fetch.error && (
          <Notice
            tone="danger"
            title="Couldn't start a fetch"
            description={(fetch.error as Error).message}
          />
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <SectionCard
            icon={<Coins size={18} />}
            title={`Apify spend · ${spend.data?.month ?? ""}`}
          >
            <Meter
              size="md"
              aria-label="Apify budget used"
              value={Math.min(100, (spent / Math.max(cap, 0.01)) * 100)}
              tone={spent / cap > 0.8 ? "warning" : "primary"}
              label={`$${spent.toFixed(2)} of $${cap.toFixed(2)}`}
              valueLabel={`${Math.round(Math.min(100, (spent / Math.max(cap, 0.01)) * 100))}%`}
            />
            <p className="text-xs text-muted-foreground">
              Remaining ${Math.max(0, cap - spent).toFixed(2)} · projected month-end $
              {(spend.data?.projected ?? 0).toFixed(2)}
            </p>
            {Object.keys(spend.data?.bySource ?? {}).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {Object.entries(spend.data!.bySource).map(([k, v]) => (
                  <Badge variant="secondary" key={k}>
                    {SOURCE_NAMES[k] ?? k}: ${v.toFixed(3)}
                  </Badge>
                ))}
              </div>
            )}
          </SectionCard>
          <SectionCard icon={<Cpu size={18} />} title="Free-model requests today">
            <Meter
              size="md"
              aria-label="LLM requests used today"
              value={Math.min(100, ((llm.data ?? 0) / s.dailyLlmRequests) * 100)}
              label={`${llm.data ?? 0} of ${s.dailyLlmRequests}`}
              valueLabel={`${Math.round(Math.min(100, ((llm.data ?? 0) / s.dailyLlmRequests) * 100))}%`}
            />
            <p className="text-xs text-muted-foreground">
              Jobs are scored {s.llmBatchSize} per request. When the budget runs out, the rest wait
              in Inbox → Waiting until tomorrow.
            </p>
          </SectionCard>
        </div>

        <section aria-labelledby="health-h">
          <h2 id="health-h" className="mb-3 text-base font-semibold">
            Sources
          </h2>
          <p className="-mt-2 mb-3 text-xs text-muted-foreground">
            A source turns red after {RED_AFTER} runs in a row with no results or errors. One source
            failing never stops the others.
          </p>
          {health.isLoading ? (
            <Loading />
          ) : health.error ? (
            <ErrorNote error={health.error} onRetry={() => void health.refetch()} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {health.data!.map((h) => (
                <HealthCard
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
            </div>
          )}
        </section>

        <section aria-labelledby="runs-h">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="runs-h" className="text-base font-semibold">
              History
            </h2>
            <Button variant="ghost" size="sm" onClick={() => runs.refetch()}>
              <RefreshCw size={14} />
              Refresh
            </Button>
          </div>
          {runs.isLoading ? (
            <Loading />
          ) : runs.error ? (
            <ErrorNote error={runs.error} onRetry={() => void runs.refetch()} />
          ) : !runs.data?.length ? (
            <EmptyState icon={Activity} title="No runs yet">
              Press Fetch now, or wait for the next scheduled run.
            </EmptyState>
          ) : (
            <Card className="gap-0 py-0">
              <CardContent className="flex flex-col p-3 p-1">
                <Accordion type="multiple" aria-label="Run history" className="px-3">
                  {runs.data.map((r) => (
                    <AccordionItem key={r.id} value={r.id}>
                      <AccordionTrigger aria-label={`Run ${r.id}`} className="hover:no-underline">
                        <RunItemTitle r={r} />
                      </AccordionTrigger>
                      <AccordionContent className="flex flex-col gap-3 px-1">
                        {r.progress && Object.keys(r.progress).length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead className="text-muted-foreground">
                                <tr>
                                  <th className="py-1 text-left font-medium">Source</th>
                                  <th className="text-right font-medium">Fetched</th>
                                  <th className="text-right font-medium">New</th>
                                  <th className="text-right font-medium">Dupes</th>
                                  <th className="text-right font-medium">Filtered</th>
                                  <th className="pl-3 text-left font-medium">Notes</th>
                                </tr>
                              </thead>
                              <tbody>
                                {Object.entries(r.progress).map(([src, p]) => (
                                  <tr key={src} className="border-t border-border">
                                    <td className="py-1">{SOURCE_NAMES[src] ?? src}</td>
                                    <td className="text-right">{p.fetched}</td>
                                    <td className="text-right">{p.new}</td>
                                    <td className="text-right">{p.dupes}</td>
                                    <td className="text-right">{p.filtered}</td>
                                    <td className="pl-3 text-muted-foreground">
                                      {p.skipped ??
                                        (p.errors.length ? (
                                          <span className="text-destructive">{p.errors[0]}</span>
                                        ) : (
                                          ""
                                        ))}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {r.log && (
                          <pre className="max-h-48 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">
                            {r.log}
                          </pre>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </CardContent>
            </Card>
          )}
        </section>
      </div>
    </>
  );
}
