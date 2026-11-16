import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { JobCardRow } from "@/lib/api";
import { ago, daysUntil, SOURCE_LABEL } from "@/lib/format";
import { ScoreRing } from "./ScoreRing";
import { Tag } from "./Tag";
import { Icon } from "./Icon";

/** Figma kit: Horizontal Card (surface fill, 16px radius/padding, H4 title + 12px subtitle). */
export function JobCard({
  job,
  actions,
  note,
}: {
  job: JobCardRow;
  actions?: ReactNode;
  note?: ReactNode;
}) {
  const [more, setMore] = useState(false);
  const due = daysUntil(job.deadline);
  const hot = due !== null && due >= 0 && due <= 7;
  const gaps = job.gaps ?? [];
  const strengths = job.strengths ?? [];
  return (
    <article
      className="flex flex-col gap-3 rounded-2xl bg-surface p-4"
      aria-labelledby={`t-${job.id}`}
    >
      <div className="flex gap-4">
        <ScoreRing score={job.overall} />
        <div className="min-w-0 flex-1">
          <Link
            to={`/jobs/${job.id}`}
            id={`t-${job.id}`}
            className="line-clamp-2 text-sm font-bold text-ink hover:text-highlight"
          >
            {job.title}
          </Link>
          <p className="mt-1 truncate text-xs text-ink-3">
            {[job.company, job.location ?? job.work_mode].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {hot && <Tag variant="danger">🔥 {due === 0 ? "closes today" : `${due}d left`}</Tag>}
            {job.guard_flag && (
              <Tag variant="warn" title={job.guard_flag}>
                ⚠ check text
              </Tag>
            )}
            {job.verdict && (
              <Tag variant={job.verdict === "Excluded" ? "danger" : "default"}>{job.verdict}</Tag>
            )}
            {job.sources.map((s) => (
              <Tag key={s} variant="neutral">
                {SOURCE_LABEL[s] ?? s}
              </Tag>
            ))}
            <span className="self-center text-[10px] text-ink-4">
              {ago(job.posted_at ?? job.first_seen)}
            </span>
          </div>
        </div>
      </div>
      {note}
      {(gaps.length > 0 || strengths.length > 0) && (
        <div>
          <button
            onClick={() => setMore((m) => !m)}
            aria-expanded={more}
            className="flex min-h-11 items-center gap-1 text-xs font-semibold text-highlight"
          >
            {more ? "Less" : `Strengths & gaps (${strengths.length}/${gaps.length})`}
            <Icon name={more ? "arrow-up" : "arrow-down"} size={12} />
          </button>
          {more && (
            <div className="grid gap-3 text-xs leading-5 md:grid-cols-2">
              <div>
                <p className="text-[10px] font-bold text-ink-3 uppercase">Strengths</p>
                <ul className="list-disc pl-4 text-ink-2">
                  {strengths.slice(0, 3).map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-bold text-error-dark uppercase">Gaps</p>
                <ul className="list-disc pl-4 text-error-dark">
                  {gaps.slice(0, 3).map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </article>
  );
}
