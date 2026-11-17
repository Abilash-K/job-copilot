import { useState, type Key } from "react";
import { Alert, Button, Chip, Tab, Tabs } from "@heroui/react";
import { Link as RouterLink } from "react-router-dom";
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
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { JobList, JobRow } from "@/components/JobRow";
import { PAGE_TABS } from "@/components/pageTabs";
import { useRankedInbox } from "@/components/nav";
import { ErrorNote, Loading } from "@/components/States";
import { TRACKER_STATUSES, WAITING_STATUSES, type JobCardRow } from "@/lib/api";
import { todayIso } from "@/lib/format";
import { useCards, useSetStatus } from "@/lib/queries";

type TabKey = "ranked" | "waiting" | "out";

const EMPTY = {
  ranked: { icon: InboxIcon, title: "No ranked jobs yet" },
  waiting: { icon: Hourglass, title: "Nothing waiting" },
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

  const tabTitle = (key: TabKey, label: string, count?: number) => (
    <div className="flex items-center gap-2">
      <span>{label}</span>
      {count !== undefined && (
        <Chip size="sm" variant="flat" color={tab === key ? "primary" : "default"}>
          {count}
        </Chip>
      )}
    </div>
  );

  const triage = (job: JobCardRow) => (
    <>
      <Button
        size="sm"
        color="primary"
        variant="flat"
        startContent={<Star size={14} />}
        onPress={() => set.mutate({ id: job.id, status: "shortlisted" })}
      >
        Shortlist
      </Button>
      <Button
        size="sm"
        variant="light"
        startContent={<X size={14} />}
        onPress={() => set.mutate({ id: job.id, status: "dismissed" })}
      >
        Dismiss
      </Button>
      <LinkButton
        size="sm"
        variant="light"
        isIconOnly
        href={job.url}
        external
        aria-label="Open posting"
      >
        <ExternalLink size={15} />
      </LinkButton>
    </>
  );

  return (
    <>
      <PageHeader title="Inbox" description="New roles, ranked by fit against your resume." />
      {dueFollowUps > 0 && (
        <Alert
          className="mb-4"
          color="warning"
          variant="faded"
          icon={<BellRing size={20} />}
          title={`${dueFollowUps} application${dueFollowUps > 1 ? "s" : ""} due a follow-up`}
          endContent={
            <RouterLink to="/tracker" className="shrink-0 text-small font-medium text-warning-700">
              Open Tracker
            </RouterLink>
          }
        />
      )}
      <Tabs
        aria-label="Inbox view"
        {...PAGE_TABS}
        classNames={{ ...PAGE_TABS.classNames, base: `${PAGE_TABS.classNames.base} mb-4` }}
        selectedKey={tab}
        onSelectionChange={(k: Key) => setTab(k as TabKey)}
      >
        <Tab key="ranked" title={tabTitle("ranked", "Ranked", ranked.data?.length)} />
        <Tab key="waiting" title={tabTitle("waiting", "Waiting", waiting.data?.length)} />
        <Tab key="out" title={tabTitle("out", "Filtered out", out.data?.length)} />
      </Tabs>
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
              <LinkButton
                href="/add"
                color="primary"
                variant="flat"
                startContent={<Plus size={16} />}
              >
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
                  <p className="rounded-medium bg-default-100 px-3 py-1.5 text-small text-default-600">
                    <span className="font-medium text-foreground">
                      {job.skip_kind === "excluded" ? "Excluded: " : "Filtered: "}
                    </span>
                    {job.status_reason}
                  </p>
                }
                actions={
                  <Button
                    size="sm"
                    variant="flat"
                    startContent={<RotateCcw size={14} />}
                    onPress={() =>
                      set.mutate({ id: job.id, status: job.overall === null ? "new" : "ranked" })
                    }
                  >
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
