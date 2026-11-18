import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellRing, Check, Clock, Download, KanbanSquare } from "lucide-react";
import { FunnelCard } from "@/components/FunnelCard";
import { DocLinks } from "@/components/DocLinks";
import { downloadCsv, logFollowUp, snoozeFollowUp, toCsv } from "@/lib/polish";
import type { JobStatus } from "@jc/core/browser";
import { PageHeader } from "@/components/PageHeader";
import { PageTabs } from "@/components/app/PageTabs";
import { SelectField } from "@/components/app/Field";
import { EmptyState } from "@/components/EmptyState";
import { ErrorNote, Loading } from "@/components/States";
import { TRACKER_STATUSES, type JobCardRow } from "@/lib/api";
import { useCards, useSetStatus } from "@/lib/queries";
import { daysSince, todayIso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type Tone = "primary" | "secondary" | "success" | "danger" | "default";
const COLUMNS: { status: JobStatus; label: string; tone: Tone; dot: string }[] = [
  { status: "applied", label: "Applied", tone: "primary", dot: "bg-primary" },
  { status: "screening", label: "Screening call", tone: "primary", dot: "bg-primary/70" },
  { status: "interview", label: "Interview", tone: "secondary", dot: "bg-primary/40" },
  { status: "offer", label: "Offer", tone: "success", dot: "bg-success" },
  { status: "rejected", label: "Rejected", tone: "danger", dot: "bg-destructive" },
  { status: "withdrawn", label: "Withdrawn", tone: "default", dot: "bg-muted-foreground" },
];

/** Due follow-up: record it (next reminder in 7 days), snooze, or stop reminding. */
function FollowUpActions({ job }: { job: JobCardRow }) {
  const qc = useQueryClient();
  const m = useMutation({
    meta: { errorTitle: "Couldn't update the follow-up" },
    mutationFn: (a: "done" | "snooze" | "stop") =>
      a === "done"
        ? logFollowUp(job.id, 7)
        : a === "stop"
          ? logFollowUp(job.id, null)
          : snoozeFollowUp(job.id, 2),
    onSettled: () => qc.invalidateQueries({ queryKey: ["cards"] }),
  });
  return (
    <div className="@container flex flex-col gap-1">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="min-h-11 basis-full sm:min-h-8 @[17rem]:flex-1 @[17rem]:basis-auto"
          loading={m.isPending && m.variables === "done"}
          onClick={() => m.mutate("done")}
        >
          <Check />
          Followed up
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="min-h-11 flex-1 sm:min-h-8 @[17rem]:flex-none"
          aria-label="Remind me in 2 days"
          loading={m.isPending && m.variables === "snooze"}
          onClick={() => m.mutate("snooze")}
        >
          In 2 days
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 flex-1 sm:min-h-8 @[17rem]:flex-none"
          aria-label="Stop reminding"
          loading={m.isPending && m.variables === "stop"}
          onClick={() => m.mutate("stop")}
        >
          Stop
        </Button>
      </div>
    </div>
  );
}

function TrackerCard({ job }: { job: JobCardRow }) {
  const set = useSetStatus();
  const due = job.follow_up_on && job.follow_up_on <= todayIso() && job.status === "applied";
  const days = daysSince(job.applied_at);
  return (
    <Card className="gap-3 py-4 shadow-xs">
      <CardHeader className="gap-1 px-4">
        <CardTitle className="text-sm leading-snug">
          <RouterLink
            to={`/jobs/${job.id}`}
            state={{ from: "/tracker" }}
            className="line-clamp-2 underline-offset-4 hover:underline"
          >
            {job.title}
          </RouterLink>
        </CardTitle>
        <CardDescription className="truncate text-xs">
          {job.company} · {job.channel ?? "—"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3" />
            {days === null ? "?" : days === 0 ? "Applied today" : `${days}d since applied`}
          </span>
          {due && (
            <Badge variant="warning">
              <BellRing />
              Follow up
            </Badge>
          )}
        </div>
        <DocLinks cv={job.cv_pdf_path} cover={job.cover_pdf_path} />
        {due && <FollowUpActions job={job} />}
        {!due && job.status === "applied" && job.follow_up_on && (
          <p className="text-xs text-muted-foreground">
            Follow up on {job.follow_up_on}
            {(job.follow_up_count ?? 0) > 0 && ` · ${job.follow_up_count} sent`}
          </p>
        )}
        <SelectField
          label="Status"
          hideLabel
          size="sm"
          value={job.status}
          onValueChange={(k) =>
            k !== job.status && set.mutate({ id: job.id, status: k as JobStatus })
          }
          options={COLUMNS.map((c) => ({ value: c.status, label: c.label }))}
        />
      </CardContent>
    </Card>
  );
}

export function Tracker() {
  const q = useCards("tracker", TRACKER_STATUSES);
  const [filter, setFilter] = useState<JobStatus>("applied");
  const rows = [...(q.data ?? [])].sort((a, b) =>
    (b.applied_at ?? "").localeCompare(a.applied_at ?? ""),
  );
  const followUps = rows.filter(
    (r) => r.status === "applied" && r.follow_up_on && r.follow_up_on <= todayIso(),
  ).length;
  const count = (s: JobStatus) => rows.filter((r) => r.status === s).length;
  return (
    <>
      <PageHeader
        title="Tracker"
        description="Every application, from sent to signed."
        actions={
          rows.length > 0 && (
            <Button
              variant="secondary"
              onClick={() => downloadCsv(`applications-${todayIso()}.csv`, toCsv(rows))}
            >
              <Download size={16} />
              Export CSV
            </Button>
          )
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : !rows.length ? (
        <EmptyState icon={KanbanSquare} title="No applications yet">
          Mark a job as Applied and it is tracked here.
        </EmptyState>
      ) : (
        <>
          <FunnelCard />
          {followUps > 0 && (
            <Alert className="mb-5">
              <BellRing />
              <AlertTitle>
                {followUps} follow-up{followUps > 1 ? "s" : ""} due
              </AlertTitle>
              <AlertDescription>
                A short, polite check-in a week after applying keeps you on the recruiter's radar.
              </AlertDescription>
            </Alert>
          )}
          {/* Narrow screens: status tabs + list */}
          <div className="lg:hidden">
            <PageTabs
              label="Status"
              className="mb-4"
              value={filter}
              onValueChange={(k) => setFilter(k as JobStatus)}
              items={COLUMNS.map((c) => ({
                value: c.status,
                title: (
                  <span className="flex items-center gap-1.5">
                    {c.label} <span className="text-xs opacity-70">{count(c.status)}</span>
                  </span>
                ),
              }))}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              {rows
                .filter((r) => r.status === filter)
                .map((j) => (
                  <TrackerCard key={j.id} job={j} />
                ))}
            </div>
          </div>
          {/* Wide screens: kanban */}
          <div className="hidden auto-cols-[minmax(13.5rem,1fr)] grid-flow-col items-start gap-3 overflow-x-auto pb-2 lg:grid">
            {COLUMNS.map((c) => (
              <section
                key={c.status}
                aria-label={c.label}
                className="flex min-h-40 min-w-0 flex-col gap-2 rounded-xl border bg-muted/40 p-2"
              >
                <h2 className="flex items-center gap-2 px-2 py-1.5 text-sm font-medium">
                  <span aria-hidden className={`size-2 rounded-full ${c.dot}`} />
                  {c.label}
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                    {count(c.status)}
                  </span>
                </h2>
                {rows
                  .filter((r) => r.status === c.status)
                  .map((j) => (
                    <TrackerCard key={j.id} job={j} />
                  ))}
                {count(c.status) === 0 && (
                  <p className="px-2 py-6 text-center text-xs text-muted-foreground">None yet</p>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
