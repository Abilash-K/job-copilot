import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { CircleAlert, CircleCheck, Flame, ShieldAlert } from "lucide-react";
import type { JobCardRow } from "@/lib/api";
import { ago, daysUntil } from "@/lib/format";
import { ScoreCircle } from "./Score";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tip } from "@/components/app/Tip";

/** A dense list container for JobRow items (one card, rows divided). */
export function JobList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Card className="gap-0 py-0">
      <ul aria-label={label} className="divide-y divide-divider">
        {children}
      </ul>
    </Card>
  );
}

/**
 * One ranked job: score, title, company · place · age, flags, and the top strength + top gap
 * inline. Sources live on Job detail. `from` is the list route, so detail can return to it.
 */
export function JobRow({
  job,
  from,
  actions,
  note,
}: {
  job: JobCardRow;
  from: string;
  actions?: ReactNode;
  note?: ReactNode;
}) {
  const due = daysUntil(job.deadline);
  const hot = due !== null && due >= 0 && due <= 7;
  const strength = job.strengths?.[0];
  const gap = job.gaps?.[0];
  const where = job.location ?? job.work_mode;
  const age = ago(job.posted_at ?? job.first_seen);
  return (
    <li className="flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-muted/50 md:flex-row md:items-center md:gap-4 md:px-5 dark:hover:bg-muted/40">
      <div className="flex min-w-0 flex-1 gap-3 md:gap-4">
        <ScoreCircle score={job.overall} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <RouterLink
              to={`/jobs/${job.id}`}
              state={{ from }}
              className="truncate text-base leading-snug font-semibold text-foreground hover:text-primary"
            >
              {job.title}
            </RouterLink>
            {hot && (
              <Badge variant="danger" className="shrink-0">
                <Flame size={12} className="ml-1" />
                {due === 0 ? "Closes today" : `${due}d left`}
              </Badge>
            )}
            {job.guard_flag && (
              <Tip content={job.guard_flag} className="max-w-xs">
                <Badge variant="warning" className="shrink-0">
                  <ShieldAlert size={12} className="ml-1" />
                  Check text
                </Badge>
              </Tip>
            )}
          </div>
          <p className="truncate text-sm text-muted-foreground">
            <span className="font-medium text-foreground/85">{job.company}</span>
            {where && ` · ${where}`}
            {age && ` · ${age}`}
          </p>
          {(strength || gap) && (
            <div className="mt-1 flex min-w-0 flex-col gap-0.5 text-sm lg:flex-row lg:gap-4">
              {strength && (
                <span className="flex min-w-0 items-center gap-1.5 text-success dark:text-success">
                  <CircleCheck size={14} className="shrink-0" aria-label="Strength" />
                  <span className="truncate">{strength}</span>
                </span>
              )}
              {gap && (
                <span className="flex min-w-0 items-center gap-1.5 text-destructive dark:text-destructive">
                  <CircleAlert size={14} className="shrink-0" aria-label="Gap" />
                  <span className="truncate">{gap}</span>
                </span>
              )}
            </div>
          )}
          {note && <div className="mt-2">{note}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5 pl-14 md:pl-0">{actions}</div>}
    </li>
  );
}
