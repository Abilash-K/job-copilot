import { useState } from "react";
import { Link } from "react-router-dom";
import type { JobStatus } from "@jc/core/browser";
import { NavBar } from "@/components/NavBar";
import { EmptyState } from "@/components/EmptyState";
import { Tag } from "@/components/Tag";
import { ErrorNote, Loading } from "@/components/States";
import { TRACKER_STATUSES, type JobCardRow } from "@/lib/api";
import { useCards, useSetStatus } from "@/lib/queries";
import { daysSince, todayIso } from "@/lib/format";

const COLUMNS: { status: JobStatus; label: string }[] = [
  { status: "applied", label: "Applied" },
  { status: "interview", label: "Interview" },
  { status: "offer", label: "Offer" },
  { status: "rejected", label: "Rejected" },
  { status: "withdrawn", label: "Withdrawn" },
];

function TrackerCard({ job }: { job: JobCardRow }) {
  const set = useSetStatus();
  const due = job.follow_up_on && job.follow_up_on <= todayIso() && job.status === "applied";
  return (
    <article className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
      <Link to={`/jobs/${job.id}`} className="text-sm font-bold text-ink hover:text-highlight">
        {job.title}
      </Link>
      <p className="text-xs text-ink-3">
        {job.company} · {job.channel ?? "—"}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-ink-4">
          {daysSince(job.applied_at) ?? "?"} days since applied
        </span>
        {due && <Tag variant="warn">Follow up due</Tag>}
      </div>
      <label className="sr-only" htmlFor={`st-${job.id}`}>
        Status
      </label>
      <select
        id={`st-${job.id}`}
        value={job.status}
        onChange={(e) => set.mutate({ id: job.id, status: e.target.value as JobStatus })}
        className="h-11 rounded-kit border border-line bg-white px-3 text-xs"
      >
        {COLUMNS.map((c) => (
          <option key={c.status} value={c.status}>
            {c.label}
          </option>
        ))}
      </select>
    </article>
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
  return (
    <>
      <NavBar title="Tracker" />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} />
      ) : !rows.length ? (
        <EmptyState icon="check" title="No applications yet">
          Mark a job as Applied and it is tracked here.
        </EmptyState>
      ) : (
        <>
          {followUps > 0 && (
            <p className="mx-4 mb-3 rounded-kit bg-[#fff4e4] p-3 text-xs text-[#a35a00] md:mx-6">
              {followUps} follow-up{followUps > 1 ? "s" : ""} due today
            </p>
          )}
          {/* Mobile: status filter + list */}
          <div className="md:hidden">
            <div
              className="mx-4 flex gap-1 overflow-x-auto pb-2"
              role="tablist"
              aria-label="Status"
            >
              {COLUMNS.map((c) => {
                const n = rows.filter((r) => r.status === c.status).length;
                return (
                  <button
                    key={c.status}
                    role="tab"
                    aria-selected={filter === c.status}
                    onClick={() => setFilter(c.status)}
                    className={`min-h-11 shrink-0 rounded-kit px-3 text-xs font-semibold ${filter === c.status ? "bg-highlight text-white" : "bg-highlight-lightest text-highlight"}`}
                  >
                    {c.label} {n}
                  </button>
                );
              })}
            </div>
            <div className="mx-4 grid gap-3">
              {rows
                .filter((r) => r.status === filter)
                .map((j) => (
                  <TrackerCard key={j.id} job={j} />
                ))}
            </div>
          </div>
          {/* Desktop: kanban columns */}
          <div className="mx-6 hidden gap-3 md:grid md:grid-cols-5">
            {COLUMNS.map((c) => (
              <section key={c.status} aria-label={c.label} className="flex min-w-0 flex-col gap-3">
                <h2 className="text-xs font-bold text-ink-3 uppercase">
                  {c.label}{" "}
                  <span className="text-ink-4">
                    {rows.filter((r) => r.status === c.status).length}
                  </span>
                </h2>
                {rows
                  .filter((r) => r.status === c.status)
                  .map((j) => (
                    <TrackerCard key={j.id} job={j} />
                  ))}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
