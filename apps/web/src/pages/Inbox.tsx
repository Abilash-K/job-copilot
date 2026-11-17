import { useState } from "react";
import { LinkButton } from "@/components/LinkButton";
import {
  ExternalLink,
  BellRing,
  Filter,
  Hourglass,
  Inbox as InboxIcon,
  Plus,
  RotateCcw,
  Star,
  X,
} from "lucide-react";
import { GettingStarted } from "@/components/GettingStarted";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { JobList, JobRow } from "@/components/JobRow";
import { PageTabs } from "@/components/app/PageTabs";
import { useRankedInbox } from "@/components/nav";
import { ErrorNote, Loading } from "@/components/States";
import { TRACKER_STATUSES, WAITING_STATUSES, type JobCardRow } from "@/lib/api";
import { todayIso } from "@/lib/format";
import { useCards, useSetStatus } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type TabKey = "ranked" | "waiting" | "out";

const EMPTY = {
  ranked: { icon: InboxIcon, title: "No matches yet" },
  waiting: { icon: Hourglass, title: "Nothing being scored" },
  out: { icon: Filter, title: "Nothing filtered out" },
};

export function Inbox() {
  const [tab, setTab] = useState<TabKey>("ranked");
  // "Minimum score shown in Inbox" (Settings → Search & sources) is applied inside the hook.
  const ranked = useRankedInbox();
  const waiting = useCards("waiting", WAITING_STATUSES);
  const out = useCards("out", ["skipped"]);
  const set = useSetStatus();
  const q = tab === "ranked" ? ranked : tab === "waiting" ? waiting : out;
  // Follow-up reminders (Phase 5): applications due for a check-in, surfaced where you start the day.
  const tracker = useCards("tracker", TRACKER_STATUSES);
  const dueFollowUps =
    tracker.data?.filter(
      (r) => r.status === "applied" && r.follow_up_on && r.follow_up_on <= todayIso(),
    ).length ?? 0;

  const tabTitle = (_key: TabKey, label: string, count?: number) => (
    <div className="flex items-center gap-2">
      <span>{label}</span>
      {count !== undefined && (
        <Badge variant="secondary" className="h-5 min-w-5 rounded-full px-1.5 tabular-nums">
          {count}
        </Badge>
      )}
    </div>
  );

  const triage = (job: JobCardRow) => (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => set.mutate({ id: job.id, status: "shortlisted", undoTo: job.status })}
      >
        <Star size={14} />
        Shortlist
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => set.mutate({ id: job.id, status: "dismissed", undoTo: job.status })}
      >
        <X size={14} />
        Dismiss
      </Button>
      <LinkButton variant="ghost" size="icon-sm" href={job.url} external aria-label="Open posting">
        <ExternalLink size={15} />
      </LinkButton>
    </>
  );

  return (
    <>
      <PageHeader title="Inbox" description="New jobs, best matches first." />
      <GettingStarted />
      {dueFollowUps > 0 && (
        <Alert className="mb-4">
          <BellRing />
          <AlertTitle>
            {dueFollowUps} application{dueFollowUps > 1 ? "s" : ""} due a follow-up
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            A short check-in a week after applying keeps you on the recruiter's radar.
            <LinkButton variant="outline" size="sm" href="/tracker">
              Open Tracker
            </LinkButton>
          </AlertDescription>
        </Alert>
      )}
      <PageTabs
        label="Inbox view"
        className="mb-4"
        value={tab}
        onValueChange={(k) => setTab(k as TabKey)}
        items={[
          { value: "ranked", title: tabTitle("ranked", "Matches", ranked.data?.length) },
          { value: "waiting", title: tabTitle("waiting", "Being scored", waiting.data?.length) },
          { value: "out", title: tabTitle("out", "Filtered out", out.data?.length) },
        ]}
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState
          icon={EMPTY[tab].icon}
          title={EMPTY[tab].title}
          action={
            tab === "ranked" && (
              <LinkButton variant="secondary" href="/add">
                <Plus size={16} />
                Add a job
              </LinkButton>
            )
          }
        >
          {tab === "ranked"
            ? "Press Fetch now to pull new jobs from every source, or paste a job link or description to score it. Jobs below your minimum score are hidden (Settings → Search & sources)."
            : tab === "waiting"
              ? "Jobs waiting for a free-model scoring slot show up here."
              : "Jobs removed by your filters or by a failed gate show up here with the reason."}
        </EmptyState>
      ) : (
        <JobList
          label={
            tab === "ranked"
              ? "Ranked jobs"
              : tab === "waiting"
                ? "Waiting jobs"
                : "Filtered-out jobs"
          }
        >
          {q.data.map((job) =>
            tab === "out" ? (
              <JobRow
                key={job.id}
                job={job}
                from="/"
                note={
                  <p className="rounded-md bg-muted px-3 py-1.5 text-sm text-foreground/75">
                    <span className="font-medium text-foreground">
                      {job.skip_kind === "excluded" ? "Excluded: " : "Filtered: "}
                    </span>
                    {job.status_reason}
                  </p>
                }
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      set.mutate({ id: job.id, status: job.overall === null ? "new" : "ranked" })
                    }
                  >
                    <RotateCcw size={14} />
                    Restore
                  </Button>
                }
              />
            ) : (
              <JobRow key={job.id} job={job} from="/" actions={triage(job)} />
            ),
          )}
        </JobList>
      )}
    </>
  );
}
