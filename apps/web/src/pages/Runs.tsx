import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Accordion,
  AccordionItem,
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Chip,
  Progress,
  Tooltip,
} from "@heroui/react";
import { Activity, CloudDownload, Coins, Cpu, RefreshCw } from "lucide-react";
import { parseSettings } from "@jc/core/browser";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ErrorNote, Loading } from "@/components/States";
import { ago } from "@/lib/format";
import {
  fetchNow,
  getApifySpend,
  getLlmUsageToday,
  getSettings,
  listRuns,
  listSourceHealth,
  SOURCE_NAMES,
  useLiveRuns,
  type RunRow,
  type SourceHealth,
} from "@/lib/ops";

const STATUS_COLOR: Record<string, "success" | "warning" | "danger" | "default" | "primary"> = {
  ok: "success",
  degraded: "warning",
  blocked_in_cloud: "danger",
  budget_paused: "warning",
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
  done_with_errors: "Done with errors",
};

function nextMonth(): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + 1, 1);
  return d.toISOString().slice(0, 10);
}

function HealthCard({ h, enabled }: { h: SourceHealth; enabled: boolean }) {
  const status = !enabled ? "disabled" : (h.status ?? "not run");
  const red =
    (h.consecutive_errors ?? 0) >= 2 ||
    (h.consecutive_empty ?? 0) >= 2 ||
    status === "blocked_in_cloud";
  return (
    <Card shadow="sm" className={red ? "border border-danger-200" : ""}>
      <CardBody className="gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-small font-semibold text-foreground">
            {SOURCE_NAMES[h.source] ?? h.source}
          </p>
          <Chip size="sm" variant="flat" color={STATUS_COLOR[status] ?? "default"}>
            {STATUS_LABEL[status] ?? status.replace(/_/g, " ")}
          </Chip>
        </div>
        <p className="text-tiny text-default-500">
          {h.last_success_at ? `Last success ${ago(h.last_success_at)}` : "Never succeeded yet"} ·{" "}
          {h.itemsThisWeek} seen this week
        </p>
        {h.last_error && enabled && (
          <Tooltip content={h.last_error} className="max-w-sm">
            <p className="truncate text-tiny text-danger">{h.last_error}</p>
          </Tooltip>
        )}
        {status === "blocked_in_cloud" && (
          <p className="text-tiny text-default-600">
            Run it from home instead:{" "}
            <code className="text-tiny">pnpm runner fetch --source linkedin</code>
          </p>
        )}
        {h.source.startsWith("apify-") && (h.consecutive_errors ?? 0) >= 2 && (
          <p className="text-tiny text-default-600">
            Output stopped validating? Try swapping the actor in Settings.
          </p>
        )}
      </CardBody>
    </Card>
  );
}

function RunItemTitle({ r }: { r: RunRow }) {
  const s = r.stats ?? {};
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Chip size="sm" variant="flat" color={STATUS_COLOR[r.status] ?? "default"}>
        {STATUS_LABEL[r.status] ?? r.status}
      </Chip>
      <span className="text-small text-foreground">
        {(r.sources ?? []).map((x) => SOURCE_NAMES[x] ?? x).join(", ") || r.kind}
      </span>
      <span className="text-tiny text-default-500">
        {r.trigger} · {ago(r.started_at)}
      </span>
      {r.status !== "queued" && (
        <span className="text-tiny text-default-500">
          · {s.fetched ?? 0} fetched · {s.new ?? 0} new · {s.dupes ?? 0} dupes · {s.filtered ?? 0}{" "}
          filtered · {s.scored ?? 0} scored
          {(s.errors?.length ?? 0) > 0 && (
            <span className="text-danger"> · {s.errors!.length} errors</span>
          )}
        </span>
      )}
    </div>
  );
}

export function Runs() {
  useLiveRuns();
  const qc = useQueryClient();
  const runs = useQuery({ queryKey: ["runs"], queryFn: () => listRuns(), refetchInterval: 20_000 });
  const health = useQuery({ queryKey: ["health"], queryFn: listSourceHealth });
  const spend = useQuery({ queryKey: ["spend"], queryFn: getApifySpend });
  const llm = useQuery({ queryKey: ["llm-usage"], queryFn: getLlmUsageToday });
  const settings = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const s = settings.data?.settings ?? parseSettings(null);
  const fetch = useMutation({
    mutationFn: () => fetchNow("all"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["runs"] }),
  });

  const cap = s.sources.apify.monthlyBudgetUsd;
  const spent = spend.data?.spent ?? 0;
  const apifyPaused = spent >= cap || (health.data ?? []).some((h) => h.status === "budget_paused");
  const notes = fetch.data?.dispatched.flatMap((d) => d.notes) ?? [];
  const enabledOf = (id: string) =>
    id === "watchlist"
      ? s.sources.watchlist.enabled
      : id === "linkedin"
        ? s.sources.linkedin.enabled
        : id === "adzuna"
          ? s.sources.adzuna.enabled
          : id === "freehire"
            ? s.sources.freehire.enabled
            : (s.sources.apify[id.replace("apify-", "") as "naukri" | "indeed" | "wellfound"]
                ?.enabled ?? false);

  return (
    <>
      <PageHeader
        title="Runs"
        description="Fetch history, source health and spend. Schedules run on their own; Fetch now runs everything immediately."
        actions={
          <Button
            color="primary"
            startContent={!fetch.isPending && <CloudDownload size={18} />}
            isLoading={fetch.isPending}
            onPress={() => fetch.mutate()}
          >
            Fetch now
          </Button>
        }
      />
      <div className="flex flex-col gap-6">
        {apifyPaused && (
          <Alert color="warning" title="Apify budget reached">
            Naukri, Indeed and Wellfound are paused until {nextMonth()}. Free sources keep running.
          </Alert>
        )}
        {fetch.isSuccess && (
          <Alert color="success" title="Fetch started">
            Results stream in below within a few minutes.{notes.length > 0 && ` ${notes.join(" ")}`}
          </Alert>
        )}
        {fetch.error && (
          <Alert
            color="danger"
            title="Couldn't start a fetch"
            description={(fetch.error as Error).message}
          />
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <Card shadow="sm">
            <CardHeader className="gap-2 px-5 pt-5 pb-0">
              <Coins size={18} className="text-default-500" />
              <h2 className="text-medium font-semibold">Apify spend · {spend.data?.month}</h2>
            </CardHeader>
            <CardBody className="gap-3 px-5 pb-5">
              <Progress
                aria-label="Apify budget used"
                value={Math.min(100, (spent / Math.max(cap, 0.01)) * 100)}
                color={spent / cap > 0.8 ? "warning" : "primary"}
                label={`$${spent.toFixed(2)} of $${cap.toFixed(2)}`}
                showValueLabel
              />
              <p className="text-tiny text-default-500">
                Remaining ${Math.max(0, cap - spent).toFixed(2)} · projected month-end $
                {(spend.data?.projected ?? 0).toFixed(2)}
              </p>
              {Object.keys(spend.data?.bySource ?? {}).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(spend.data!.bySource).map(([k, v]) => (
                    <Chip key={k} size="sm" variant="flat">
                      {SOURCE_NAMES[k] ?? k}: ${v.toFixed(3)}
                    </Chip>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
          <Card shadow="sm">
            <CardHeader className="gap-2 px-5 pt-5 pb-0">
              <Cpu size={18} className="text-default-500" />
              <h2 className="text-medium font-semibold">Free-model requests today</h2>
            </CardHeader>
            <CardBody className="gap-3 px-5 pb-5">
              <Progress
                aria-label="LLM requests used today"
                value={Math.min(100, ((llm.data ?? 0) / s.dailyLlmRequests) * 100)}
                label={`${llm.data ?? 0} of ${s.dailyLlmRequests}`}
                showValueLabel
              />
              <p className="text-tiny text-default-500">
                Jobs are scored {s.llmBatchSize} per request. When the budget runs out, the rest
                wait in Inbox → Waiting until tomorrow.
              </p>
            </CardBody>
          </Card>
        </div>

        <section aria-labelledby="health-h">
          <h2 id="health-h" className="mb-3 text-medium font-semibold">
            Sources
          </h2>
          {health.isLoading ? (
            <Loading />
          ) : health.error ? (
            <ErrorNote error={health.error} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {health.data!.map((h) => (
                <HealthCard key={h.source} h={h} enabled={enabledOf(h.source)} />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="runs-h">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="runs-h" className="text-medium font-semibold">
              History
            </h2>
            <Button
              size="sm"
              variant="light"
              startContent={<RefreshCw size={14} />}
              onPress={() => runs.refetch()}
            >
              Refresh
            </Button>
          </div>
          {runs.isLoading ? (
            <Loading />
          ) : runs.error ? (
            <ErrorNote error={runs.error} />
          ) : !runs.data?.length ? (
            <EmptyState icon={Activity} title="No runs yet">
              Press Fetch now, or wait for the next scheduled run.
            </EmptyState>
          ) : (
            <Card shadow="sm">
              <CardBody className="p-1">
                <Accordion selectionMode="multiple" aria-label="Run history">
                  {runs.data.map((r) => (
                    <AccordionItem
                      key={r.id}
                      aria-label={`Run ${r.id}`}
                      title={<RunItemTitle r={r} />}
                    >
                      <div className="flex flex-col gap-3 px-2 pb-2">
                        {r.progress && Object.keys(r.progress).length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-tiny">
                              <thead className="text-default-500">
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
                                  <tr key={src} className="border-t border-divider">
                                    <td className="py-1">{SOURCE_NAMES[src] ?? src}</td>
                                    <td className="text-right">{p.fetched}</td>
                                    <td className="text-right">{p.new}</td>
                                    <td className="text-right">{p.dupes}</td>
                                    <td className="text-right">{p.filtered}</td>
                                    <td className="pl-3 text-default-500">
                                      {p.skipped ??
                                        (p.errors.length ? (
                                          <span className="text-danger">{p.errors[0]}</span>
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
                          <pre className="max-h-48 overflow-auto rounded-medium bg-default-100 p-2 text-tiny whitespace-pre-wrap">
                            {r.log}
                          </pre>
                        )}
                      </div>
                    </AccordionItem>
                  ))}
                </Accordion>
              </CardBody>
            </Card>
          )}
        </section>
      </div>
    </>
  );
}
