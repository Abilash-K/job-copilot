import { useState } from "react";
import { Link } from "react-router-dom";
import { NavBar } from "@/components/NavBar";
import { EmptyState } from "@/components/EmptyState";
import { JobCard } from "@/components/JobCard";
import { Button } from "@/components/Button";
import { Segmented } from "@/components/Segmented";
import { Icon } from "@/components/Icon";
import { ErrorNote, Loading } from "@/components/States";
import { INBOX_STATUSES, WAITING_STATUSES } from "@/lib/api";
import { useCards, useSetStatus } from "@/lib/queries";

type Tab = "ranked" | "waiting" | "out";

export function Inbox() {
  const [tab, setTab] = useState<Tab>("ranked");
  const ranked = useCards("ranked", INBOX_STATUSES);
  const waiting = useCards("waiting", WAITING_STATUSES);
  const out = useCards("out", ["skipped"]);
  const set = useSetStatus();
  const q = tab === "ranked" ? ranked : tab === "waiting" ? waiting : out;

  return (
    <>
      <NavBar
        title="Inbox"
        right={
          <Link to="/add" className="flex min-h-11 items-center gap-1 px-2" aria-label="Add job">
            <Icon name="add" size={16} /> <span className="hidden sm:inline">Add job</span>
          </Link>
        }
      />
      <Segmented
        label="Inbox view"
        value={tab}
        onChange={setTab}
        options={[
          { value: "ranked", label: "Ranked", count: ranked.data?.length },
          { value: "waiting", label: "Waiting", count: waiting.data?.length },
          { value: "out", label: "Filtered out", count: out.data?.length },
        ]}
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} />
      ) : !q.data?.length ? (
        <EmptyState
          icon="inbox"
          title={
            tab === "ranked"
              ? "No ranked jobs yet"
              : tab === "waiting"
                ? "Nothing waiting"
                : "Nothing filtered out"
          }
        >
          {tab === "ranked" ? (
            <>
              Paste a job link or description to score it.{" "}
              <Link className="font-semibold text-highlight" to="/add">
                Add a job
              </Link>
            </>
          ) : tab === "waiting" ? (
            "Jobs waiting for a free-model scoring slot show up here."
          ) : (
            "Jobs removed by your filters or by a failed gate show up here with the reason."
          )}
        </EmptyState>
      ) : (
        <div className="mx-4 mt-4 grid gap-3 md:mx-6 xl:grid-cols-2">
          {q.data.map((job) =>
            tab === "out" ? (
              <JobCard
                key={job.id}
                job={job}
                note={
                  <p className="text-xs leading-5 text-ink-3">
                    {job.skip_kind === "excluded" ? "Excluded: " : "Filtered: "}
                    {job.status_reason}
                  </p>
                }
                actions={
                  <Button
                    variant="secondary"
                    onClick={() =>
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
                    <Button onClick={() => set.mutate({ id: job.id, status: "shortlisted" })}>
                      Shortlist
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => set.mutate({ id: job.id, status: "dismissed" })}
                    >
                      Dismiss
                    </Button>
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center px-3 text-xs font-semibold text-highlight"
                    >
                      Open posting ↗
                    </a>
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
