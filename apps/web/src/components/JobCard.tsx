import { useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, Card, CardBody, CardFooter, Chip, Divider, Tooltip } from "@heroui/react";
import { ChevronDown, CircleCheck, CircleAlert, Flame, MapPin, ShieldAlert } from "lucide-react";
import type { JobCardRow } from "@/lib/api";
import { ago, daysUntil, SOURCE_LABEL } from "@/lib/format";
import { ScoreCircle, VerdictChip } from "./Score";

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
  const where = job.location ?? job.work_mode;
  return (
    <Card as="article" shadow="sm" aria-labelledby={`t-${job.id}`} className="h-full">
      <CardBody className="gap-3 p-4 md:p-5">
        <div className="flex gap-4">
          <ScoreCircle score={job.overall} />
          <div className="min-w-0 flex-1">
            <RouterLink
              to={`/jobs/${job.id}`}
              id={`t-${job.id}`}
              className="line-clamp-2 text-medium leading-snug font-semibold text-foreground transition-colors hover:text-primary"
            >
              {job.title}
            </RouterLink>
            <p className="mt-0.5 flex min-w-0 items-center gap-1 text-small text-default-500">
              <span className="truncate font-medium text-default-700">{job.company}</span>
              {where && (
                <>
                  <MapPin size={13} className="ml-1 shrink-0" />
                  <span className="truncate">{where}</span>
                </>
              )}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {job.verdict &&
                (job.verdict === "Excluded" ? (
                  <Chip size="sm" variant="flat" color="danger">
                    Excluded
                  </Chip>
                ) : (
                  <VerdictChip verdict={job.verdict} />
                ))}
              {hot && (
                <Chip
                  size="sm"
                  variant="flat"
                  color="danger"
                  startContent={<Flame size={12} className="ml-1" />}
                >
                  {due === 0 ? "Closes today" : `${due}d left`}
                </Chip>
              )}
              {job.guard_flag && (
                <Tooltip content={job.guard_flag} className="max-w-xs">
                  <Chip
                    size="sm"
                    variant="flat"
                    color="warning"
                    startContent={<ShieldAlert size={12} className="ml-1" />}
                  >
                    Check text
                  </Chip>
                </Tooltip>
              )}
              {job.sources.map((s) => (
                <Chip
                  key={s}
                  size="sm"
                  variant="bordered"
                  className="border-small text-default-600"
                >
                  {SOURCE_LABEL[s] ?? s}
                </Chip>
              ))}
              <span className="text-tiny text-default-400">
                {ago(job.posted_at ?? job.first_seen)}
              </span>
            </div>
          </div>
        </div>
        {note}
        {(gaps.length > 0 || strengths.length > 0) && (
          <div>
            <Button
              size="sm"
              variant="light"
              color="primary"
              className="-ml-2 px-2"
              aria-expanded={more}
              onPress={() => setMore((m) => !m)}
              endContent={
                <ChevronDown
                  size={14}
                  className={`transition-transform ${more ? "rotate-180" : ""}`}
                />
              }
            >
              {more ? "Hide details" : `Strengths ${strengths.length} · Gaps ${gaps.length}`}
            </Button>
            {more && (
              <div className="mt-2 grid gap-3 text-small sm:grid-cols-2">
                <ul className="flex flex-col gap-1.5 rounded-medium bg-success-50 p-3 dark:bg-success-50/40">
                  {strengths.slice(0, 3).map((s) => (
                    <li key={s} className="flex gap-2 text-success-800 dark:text-success-700">
                      <CircleCheck size={15} className="mt-0.5 shrink-0" />
                      {s}
                    </li>
                  ))}
                </ul>
                <ul className="flex flex-col gap-1.5 rounded-medium bg-danger-50 p-3 dark:bg-danger-50/40">
                  {gaps.slice(0, 3).map((g) => (
                    <li key={g} className="flex gap-2 text-danger-700">
                      <CircleAlert size={15} className="mt-0.5 shrink-0" />
                      {g}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardBody>
      {actions && (
        <>
          <Divider />
          <CardFooter className="flex-wrap gap-2 px-4 py-3 md:px-5">{actions}</CardFooter>
        </>
      )}
    </Card>
  );
}
