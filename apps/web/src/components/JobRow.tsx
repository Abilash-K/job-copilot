import { Children, Fragment, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { CircleAlert, CircleCheck, Flame, ShieldAlert } from "lucide-react";
import type { JobCardRow } from "@/lib/api";
import { ago, daysUntil } from "@/lib/format";
import { ScoreCircle } from "./Score";
import { Badge } from "@/components/ui/badge";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from "@/components/ui/item";
import { Tip } from "@/components/app/Tip";

/** A bordered shadcn ItemGroup of JobRows, separated. */
export function JobList({ label, children }: { label: string; children: ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <ItemGroup aria-label={label} className="rounded-xl border bg-card shadow-sm">
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 && <ItemSeparator className="my-0" />}
          {row}
        </Fragment>
      ))}
    </ItemGroup>
  );
}

/**
 * One ranked job (shadcn Item): score, title, company · place · age, flags, and the top strength +
 * top gap. Sources live on Job detail. `from` is the list route, so detail can return to it.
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
    <Item role="listitem" className="items-start md:items-center">
      <ItemMedia>
        <ScoreCircle score={job.overall} size="sm" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="w-full min-w-0 text-base">
          <RouterLink
            to={`/jobs/${job.id}`}
            state={{ from }}
            className="truncate underline-offset-4 hover:underline"
          >
            {job.title}
          </RouterLink>
          {hot && (
            <Badge variant="danger" className="shrink-0">
              <Flame />
              {due === 0 ? "Closes today" : `${due}d left`}
            </Badge>
          )}
          {job.guard_flag && (
            <Tip content={job.guard_flag} className="max-w-xs">
              <Badge variant="warning" className="shrink-0">
                <ShieldAlert />
                Check text
              </Badge>
            </Tip>
          )}
        </ItemTitle>
        <ItemDescription className="truncate">
          <span className="font-medium text-foreground">{job.company}</span>
          {where && ` · ${where}`}
          {age && ` · ${age}`}
        </ItemDescription>
        {(strength || gap) && (
          <div className="flex min-w-0 flex-col gap-0.5 text-sm lg:flex-row lg:gap-4">
            {strength && (
              <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                <CircleCheck className="size-3.5 shrink-0 text-success" aria-label="Strength" />
                <span className="truncate">{strength}</span>
              </span>
            )}
            {gap && (
              <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                <CircleAlert className="size-3.5 shrink-0 text-destructive" aria-label="Gap" />
                <span className="truncate">{gap}</span>
              </span>
            )}
          </div>
        )}
        {note && <div className="mt-1">{note}</div>}
      </ItemContent>
      {actions && (
        <ItemActions className="basis-full pl-14 md:basis-auto md:pl-0">{actions}</ItemActions>
      )}
    </Item>
  );
}
