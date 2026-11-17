import { useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Skeleton } from "@heroui/react";
import { SearchX, ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { LinkButton } from "@/components/LinkButton";
import { PageHeader } from "@/components/PageHeader";
import { JobDetailView } from "@/components/JobDetailView";
import { MarkAppliedDialog } from "@/components/MarkAppliedDialog";
import { ErrorNote } from "@/components/States";
import type { FromState } from "@/components/nav";
import { rescore } from "@/lib/api";
import { useJob, useSetStatus } from "@/lib/queries";

export function JobDetail() {
  const { id = "" } = useParams();
  const loc = useLocation() as {
    state?: {
      added?: string;
      score?: { outcome: string; error?: string; reason?: string };
    } & FromState;
  };
  const q = useJob(id);
  const set = useSetStatus();
  const qc = useQueryClient();
  const [applyOpen, setApplyOpen] = useState(false);
  const re = useMutation({
    mutationFn: () => rescore(id),
    onSettled: () => qc.invalidateQueries(),
  });
  const parent = loc.state?.from ?? "/";

  if (q.isLoading)
    return (
      <>
        <PageHeader title="Job" back={parent} />
        <div className="grid gap-4">
          <Skeleton className="h-14 rounded-large" />
          <Skeleton className="h-64 rounded-large" />
        </div>
      </>
    );
  const notFound = (q.error as { code?: string } | null)?.code === "not_found";
  if (notFound)
    return (
      <>
        <PageHeader title="Job" back={parent} />
        <EmptyState
          icon={SearchX}
          title="Job not found"
          action={
            <LinkButton href={parent} color="primary" variant="flat">
              Back
            </LinkButton>
          }
        >
          It may have been removed, or the link is out of date.
        </EmptyState>
      </>
    );
  if (q.error || !q.data)
    return (
      <>
        <PageHeader title="Job" back={parent} />
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      </>
    );
  const { job } = q.data;
  const scoreNote = loc.state?.score;

  const notices = [
    loc.state?.added === "merged" && (
      <Alert
        key="merged"
        color="primary"
        variant="faded"
        description="This job was already in your list — the new link was added as another sighting."
      />
    ),
    scoreNote && scoreNote.outcome !== "scored" && scoreNote.outcome !== "cached" && (
      <Alert
        key="score"
        color="warning"
        variant="faded"
        title="Not scored yet"
        description={`${scoreNote.reason ?? scoreNote.error ?? scoreNote.outcome}. It's in Inbox → Waiting; use Re-score to try again.`}
      />
    ),
    job.guard_flag && (
      <Alert
        key="guard"
        color="warning"
        variant="faded"
        icon={<ShieldAlert size={20} />}
        title="Posting guard"
        description={`${job.guard_flag}. Hidden text was removed before scoring; read the original posting carefully.`}
      />
    ),
    job.status === "skipped" && job.status_reason && (
      <Alert key="skipped" color="danger" variant="faded" description={job.status_reason} />
    ),
    re.data && re.data.outcome !== "scored" && (
      <Alert key="re" color="warning" description={re.data.reason ?? re.data.outcome} />
    ),
    re.error && <Alert key="re-err" color="danger" description={(re.error as Error).message} />,
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        back={parent}
        title={job.title}
        description={[job.company, job.location ?? job.work_mode, job.employment_type]
          .filter(Boolean)
          .join(" · ")}
      />
      <JobDetailView
        data={q.data}
        notices={notices.length > 0 ? notices : undefined}
        actions={{
          manual: job.url.startsWith("https://manual.invalid/"),
          rescoring: re.isPending,
          onApply: () => setApplyOpen(true),
          onShortlist: () => set.mutate({ id, status: "shortlisted" }),
          onRescore: () => re.mutate(),
        }}
      />
      <MarkAppliedDialog jobId={id} open={applyOpen} onClose={() => setApplyOpen(false)} />
    </>
  );
}
