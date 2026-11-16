import { useState, type ReactNode } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Chip,
  Divider,
  Link,
  Progress,
  ScrollShadow,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@heroui/react";
import {
  CalendarCheck,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Flame,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
} from "lucide-react";
import { isLocked } from "@jc/core/browser";
import { PageHeader } from "@/components/PageHeader";
import { LinkButton } from "@/components/LinkButton";
import { ScoreCircle, scoreTone, VerdictChip } from "@/components/Score";
import { MarkAppliedDialog } from "@/components/MarkAppliedDialog";
import { ErrorNote } from "@/components/States";
import { rescore } from "@/lib/api";
import { useJob, useSetStatus } from "@/lib/queries";
import { ago, daysUntil, SOURCE_LABEL } from "@/lib/format";

const DIMENSIONS = [
  ["technical", "Technical skills", 30],
  ["experience", "Experience", 25],
  ["behavioral", "Behavioral fit", 15],
  ["career", "Career alignment", 30],
] as const;

const gateColor = (v: string) =>
  v === "PASS" ? "success" : v === "FAIL" ? "danger" : ("warning" as const);

function SectionCard({
  title,
  icon,
  children,
  className = "",
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card shadow="sm" className={className}>
      <CardHeader className="gap-2 px-5 pt-5 pb-0">
        {icon}
        <h2 className="text-medium font-semibold text-foreground">{title}</h2>
      </CardHeader>
      <CardBody className="px-5 pt-4 pb-5">{children}</CardBody>
    </Card>
  );
}

export function JobDetail() {
  const { id = "" } = useParams();
  const loc = useLocation() as {
    state?: { added?: string; score?: { outcome: string; error?: string; reason?: string } };
  };
  const q = useJob(id);
  const set = useSetStatus();
  const qc = useQueryClient();
  const [applyOpen, setApplyOpen] = useState(false);
  const re = useMutation({
    mutationFn: () => rescore(id),
    onSettled: () => qc.invalidateQueries(),
  });

  if (q.isLoading)
    return (
      <>
        <PageHeader title="Job" back />
        <div className="grid gap-4">
          <Skeleton className="h-40 rounded-large" />
          <Skeleton className="h-64 rounded-large" />
        </div>
      </>
    );
  if (q.error || !q.data)
    return (
      <>
        <PageHeader title="Job" back />
        <ErrorNote error={q.error} />
      </>
    );
  const { job, score, sightings, application } = q.data;
  const locked = isLocked(job.status);
  const due = daysUntil(job.deadline);
  const scoreNote = loc.state?.score;
  const manual = job.url.startsWith("https://manual.invalid/");

  return (
    <>
      <PageHeader
        back
        title={job.title}
        description={[job.company, job.location ?? job.work_mode, job.employment_type]
          .filter(Boolean)
          .join(" · ")}
      />

      <div className="flex flex-col gap-4">
        {loc.state?.added === "merged" && (
          <Alert
            color="primary"
            variant="faded"
            description="This job was already in your list — the new link was added as another sighting."
          />
        )}
        {scoreNote && scoreNote.outcome !== "scored" && scoreNote.outcome !== "cached" && (
          <Alert
            color="warning"
            variant="faded"
            title="Not scored yet"
            description={`${scoreNote.reason ?? scoreNote.error ?? scoreNote.outcome}. It's in Inbox → Waiting; use Re-score to try again.`}
          />
        )}
        {job.guard_flag && (
          <Alert
            color="warning"
            variant="faded"
            icon={<ShieldAlert size={20} />}
            title="Posting guard"
            description={`${job.guard_flag}. Hidden text was removed before scoring; read the original posting carefully.`}
          />
        )}
        {job.status === "skipped" && job.status_reason && (
          <Alert color="danger" variant="faded" description={job.status_reason} />
        )}

        {/* Overview + actions */}
        <Card shadow="sm">
          <CardBody className="flex-row flex-wrap items-center gap-5 p-5">
            <ScoreCircle score={job.overall} size="lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="text-tiny font-medium tracking-wide text-default-500 uppercase">
                Overall fit
              </p>
              <div className="flex flex-wrap gap-1.5">
                {score && <VerdictChip verdict={score.verdict} size="md" />}
                <Chip
                  variant="dot"
                  color={locked ? "success" : "primary"}
                  className="border-small capitalize"
                >
                  {job.status}
                </Chip>
                {due !== null && due >= 0 && due <= 7 && (
                  <Chip
                    variant="flat"
                    color="danger"
                    startContent={<Flame size={14} className="ml-1" />}
                  >
                    Closes in {due}d
                  </Chip>
                )}
                {job.guard_flag && (
                  <Chip
                    variant="flat"
                    color="warning"
                    startContent={<ShieldAlert size={14} className="ml-1" />}
                  >
                    Guard flag
                  </Chip>
                )}
              </div>
              {score && (
                <p className="text-tiny text-default-400">
                  Scored {ago(score.created_at)} by {score.model}
                </p>
              )}
            </div>
          </CardBody>
          <Divider />
          <CardFooter className="flex-wrap gap-2 px-5 py-3">
            {!locked && (
              <>
                <Button
                  color="primary"
                  className="font-medium"
                  startContent={<Send size={16} />}
                  onPress={() => setApplyOpen(true)}
                >
                  Mark as applied
                </Button>
                {job.status !== "shortlisted" && (
                  <Button
                    variant="flat"
                    color="primary"
                    startContent={<Star size={16} />}
                    onPress={() => set.mutate({ id, status: "shortlisted" })}
                  >
                    Shortlist
                  </Button>
                )}
              </>
            )}
            <Button
              variant="flat"
              isLoading={re.isPending}
              startContent={re.isPending ? null : <RefreshCw size={16} />}
              onPress={() => re.mutate()}
            >
              {re.isPending ? "Scoring…" : "Re-score"}
            </Button>
            {!manual && (
              <LinkButton
                href={job.url}
                external
                variant="light"
                className="sm:ml-auto"
                endContent={<ExternalLink size={16} />}
              >
                Open posting
              </LinkButton>
            )}
          </CardFooter>
        </Card>
        {re.data && re.data.outcome !== "scored" && (
          <Alert color="warning" description={re.data.reason ?? re.data.outcome} />
        )}
        {re.error && <Alert color="danger" description={(re.error as Error).message} />}

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-w-0 flex-col gap-4">
            {score ? (
              <>
                <SectionCard title="Score breakdown">
                  <div className="flex flex-col gap-4">
                    {DIMENSIONS.map(([k, label, w]) => (
                      <Progress
                        key={k}
                        size="sm"
                        radius="full"
                        value={score[k]}
                        color={scoreTone(score[k])}
                        showValueLabel
                        valueLabel={score[k]}
                        label={
                          <span>
                            {label}
                            <span className="ml-1.5 text-tiny text-default-400">{w}%</span>
                          </span>
                        }
                        classNames={{
                          label: "text-small text-default-700",
                          value: "text-small font-semibold text-foreground",
                        }}
                      />
                    ))}
                    {score.keyword_coverage !== null && (
                      <Progress
                        size="sm"
                        radius="full"
                        color="secondary"
                        value={Math.round(score.keyword_coverage * 100)}
                        showValueLabel
                        label="Keyword coverage"
                        classNames={{
                          label: "text-small text-default-700",
                          value: "text-small font-semibold text-foreground",
                        }}
                      />
                    )}
                  </div>
                  <Divider className="my-4" />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 text-small text-default-500">Gates</span>
                    {(
                      [
                        ["Eligibility", score.eligibility_gate],
                        ["Language", score.language_gate],
                        ["Location", score.location_verdict],
                      ] as const
                    ).map(([name, v]) => (
                      <Chip key={name} size="sm" variant="flat" color={gateColor(v)}>
                        {name} {v}
                      </Chip>
                    ))}
                  </div>
                  {score.reasons && (
                    <p className="mt-4 text-small leading-6 text-default-700">{score.reasons}</p>
                  )}
                </SectionCard>

                <div className="grid gap-4 md:grid-cols-2">
                  <SectionCard
                    title="Strengths"
                    icon={<CircleCheck size={18} className="text-success" />}
                  >
                    <ul className="flex flex-col gap-2 text-small leading-5 text-default-700">
                      {score.strengths.map((s) => (
                        <li key={s} className="flex gap-2">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-success" />
                          {s}
                        </li>
                      ))}
                    </ul>
                  </SectionCard>
                  <SectionCard
                    title="Gaps"
                    icon={<CircleAlert size={18} className="text-danger" />}
                  >
                    <ul className="flex flex-col gap-2 text-small leading-5 text-default-700">
                      {score.gaps.map((g) => (
                        <li key={g} className="flex gap-2">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-danger" />
                          {g}
                        </li>
                      ))}
                    </ul>
                  </SectionCard>
                </div>
              </>
            ) : (
              <Alert color="default" variant="faded" title="Not scored yet." />
            )}

            <SectionCard title="Job description">
              <p className="-mt-2 mb-3 text-tiny text-default-400">Cleaned text used for scoring</p>
              <ScrollShadow className="max-h-[32rem]">
                <div className="text-small leading-6 break-words whitespace-pre-wrap text-default-700">
                  {job.description ?? "—"}
                </div>
              </ScrollShadow>
            </SectionCard>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {application && (
              <SectionCard
                title="Application"
                icon={<CalendarCheck size={18} className="text-success" />}
              >
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-small">
                  <dt className="text-default-500">Applied</dt>
                  <dd className="text-foreground">{ago(application.applied_at)}</dd>
                  <dt className="text-default-500">Channel</dt>
                  <dd className="text-foreground">{application.channel ?? "—"}</dd>
                  {application.follow_up_on && (
                    <>
                      <dt className="text-default-500">Follow up</dt>
                      <dd className="text-foreground">{application.follow_up_on}</dd>
                    </>
                  )}
                </dl>
                {application.notes && (
                  <p className="mt-3 rounded-medium bg-default-100 p-3 text-small whitespace-pre-wrap text-default-700">
                    {application.notes}
                  </p>
                )}
              </SectionCard>
            )}

            {score?.keywords && score.keywords.length > 0 && (
              <SectionCard title="Keywords">
                <div className="flex flex-wrap gap-1.5">
                  {score.keywords.map((k) => (
                    <Chip key={k} size="sm" variant="flat">
                      {k}
                    </Chip>
                  ))}
                </div>
              </SectionCard>
            )}

            <SectionCard title="Seen on">
              <Table
                aria-label="Sightings"
                removeWrapper
                hideHeader
                classNames={{ td: "px-0 py-2 align-top" }}
              >
                <TableHeader>
                  <TableColumn>Source</TableColumn>
                  <TableColumn>Link</TableColumn>
                </TableHeader>
                <TableBody emptyContent="No sightings recorded.">
                  {sightings.map((s) => (
                    <TableRow key={s.url + s.source}>
                      <TableCell className="w-px pr-3 whitespace-nowrap">
                        <Chip size="sm" variant="bordered" className="border-small">
                          {SOURCE_LABEL[s.source] ?? s.source}
                        </Chip>
                      </TableCell>
                      <TableCell className="w-full max-w-0">
                        {s.url.startsWith("https://manual.invalid/") ? (
                          <span className="text-small text-default-400">Pasted text</span>
                        ) : (
                          <Link
                            href={s.url}
                            isExternal
                            size="sm"
                            className="block truncate"
                            title={s.url}
                          >
                            {s.url.replace(/^https?:\/\/(www\.)?/, "")}
                          </Link>
                        )}
                        <span className="block text-tiny text-default-400">{ago(s.seen_at)}</span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </SectionCard>
          </div>
        </div>
      </div>

      <MarkAppliedDialog jobId={id} open={applyOpen} onClose={() => setApplyOpen(false)} />
    </>
  );
}
