import { useState, type Key } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSettings } from "@/lib/ops";
import { Button, Chip, Tab, Tabs } from "@heroui/react";
import { LinkButton } from "@/components/LinkButton";
import {
  ExternalLink,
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
import { JobCard } from "@/components/JobCard";
import { ErrorNote, Loading } from "@/components/States";
import { INBOX_STATUSES, WAITING_STATUSES } from "@/lib/api";
import { useCards, useSetStatus } from "@/lib/queries";

type TabKey = "ranked" | "waiting" | "out";

const EMPTY = {
  ranked: { icon: InboxIcon, title: "No ranked jobs yet" },
  waiting: { icon: Hourglass, title: "Nothing waiting" },
  out: { icon: Filter, title: "Nothing filtered out" },
};

export function Inbox() {
  const [tab, setTab] = useState<TabKey>("ranked");
  const rankedAll = useCards("ranked", INBOX_STATUSES);
  const settings = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const minScore = settings.data?.settings.minScoreInInbox ?? 0;
  // "Minimum score shown in Inbox" (Settings → Search & sources); lower-scored jobs stay out of Ranked.
  const ranked = {
    ...rankedAll,
    data: rankedAll.data?.filter((j) => (j.overall ?? 0) >= minScore),
  };
  const waiting = useCards("waiting", WAITING_STATUSES);
  const out = useCards("out", ["skipped"]);
  const set = useSetStatus();
  const q = tab === "ranked" ? ranked : tab === "waiting" ? waiting : out;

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

  return (
    <>
      <PageHeader
        title="Inbox"
        description="New roles, scored against your facts bank and ranked by fit."
        actions={
          <LinkButton
            href="/add"
            color="primary"
            aria-label="Add job"
            className="min-w-10 px-0 font-medium sm:px-4"
            startContent={<Plus size={18} />}
          >
            <span className="hidden sm:inline">Add job</span>
          </LinkButton>
        }
      />
      <Tabs
        aria-label="Inbox view"
        variant="underlined"
        color="primary"
        selectedKey={tab}
        onSelectionChange={(k: Key) => setTab(k as TabKey)}
        classNames={{
          base: "mb-5 w-full border-b border-divider",
          tabList: "gap-6 p-0",
          tab: "h-11 max-w-fit px-0",
          cursor: "w-full",
        }}
      >
        <Tab key="ranked" title={tabTitle("ranked", "Ranked", ranked.data?.length)} />
        <Tab key="waiting" title={tabTitle("waiting", "Waiting", waiting.data?.length)} />
        <Tab key="out" title={tabTitle("out", "Filtered out", out.data?.length)} />
      </Tabs>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} />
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
            ? "Paste a job link or description to score it."
            : tab === "waiting"
              ? "Jobs waiting for a free-model scoring slot show up here."
              : "Jobs removed by your filters or by a failed gate show up here with the reason."}
        </EmptyState>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {q.data.map((job) =>
            tab === "out" ? (
              <JobCard
                key={job.id}
                job={job}
                note={
                  <p className="rounded-medium bg-default-100 px-3 py-2 text-small text-default-600">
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
              <JobCard
                key={job.id}
                job={job}
                actions={
                  <>
                    <Button
                      size="sm"
                      color="primary"
                      startContent={<Star size={14} />}
                      onPress={() => set.mutate({ id: job.id, status: "shortlisted" })}
                    >
                      Shortlist
                    </Button>
                    <Button
                      size="sm"
                      variant="flat"
                      startContent={<X size={14} />}
                      onPress={() => set.mutate({ id: job.id, status: "dismissed" })}
                    >
                      Dismiss
                    </Button>
                    <LinkButton
                      size="sm"
                      variant="light"
                      href={job.url}
                      external
                      className="ml-auto"
                      endContent={<ExternalLink size={14} />}
                    >
                      Open posting
                    </LinkButton>
                  </>
                }
              />
            ),
          )}
        </div>
      )}
    </>
  );
}
