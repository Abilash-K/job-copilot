import { useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Notice } from "@/components/app/Notice";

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
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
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
            <LinkButton variant="secondary" href={parent}>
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
      <Notice
        key="merged"
        tone="info"
        description="This job was already in your list — the new link was added as another sighting."
      />
    ),
    scoreNote && scoreNote.outcome !== "scored" && scoreNote.outcome !== "cached" && (
      <Notice
        key="score"
        tone="warning"
        title="Not scored yet"
        description={`${scoreNote.reason ?? scoreNote.error ?? scoreNote.outcome}. It's in Inbox → Waiting; use Re-score to try again.`}
      />
    ),
    job.guard_flag && (
      <Notice
        key="guard"
        tone="warning"
        icon={<ShieldAlert size={20} />}
        title="Posting guard"
        description={`${job.guard_flag}. Hidden text was removed before scoring; read the original posting carefully.`}
      />
    ),
    job.status === "skipped" && job.status_reason && (
      <Notice key="skipped" tone="danger" description={job.status_reason} />
    ),
    re.data && re.data.outcome !== "scored" && (
      <Notice key="re" tone="warning" description={re.data.reason ?? re.data.outcome} />
    ),
    re.error && <Notice key="re-err" tone="danger" description={(re.error as Error).message} />,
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
