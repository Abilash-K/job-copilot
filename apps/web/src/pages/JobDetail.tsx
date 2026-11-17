import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Filter, SearchX, ShieldAlert } from "lucide-react";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";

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
    meta: { errorTitle: "Couldn't re-score" },
    mutationFn: () => rescore(id),
    onSuccess: (r) =>
      r.outcome === "scored"
        ? toast.success("Re-scored")
        : toast.warning("Not re-scored", { description: r.reason ?? r.outcome }),
    onSettled: () => qc.invalidateQueries(),
  });
  const parent = loc.state?.from ?? "/";

  // One-off messages from Add job arrive as toasts, once.
  const added = loc.state?.added;
  const scoreNote = loc.state?.score;
  useEffect(() => {
    if (added === "merged")
      toast.info("Already in your list", {
        description: "The new link was added as another sighting.",
      });
    if (scoreNote && scoreNote.outcome !== "scored" && scoreNote.outcome !== "cached")
      toast.warning("Not scored yet", {
        description: `${scoreNote.reason ?? scoreNote.error ?? scoreNote.outcome}. It's in Inbox → Waiting; Re-score to try again.`,
      });
  }, [added, scoreNote]);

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

  const notices = [
    job.guard_flag && (
      <Alert key="guard">
        <ShieldAlert />
        <AlertTitle>Check this posting</AlertTitle>
        <AlertDescription>
          {job.guard_flag}. Hidden text was removed before scoring; read the original carefully.
        </AlertDescription>
      </Alert>
    ),
    job.status === "skipped" && job.status_reason && (
      <Alert key="skipped">
        <Filter />
        <AlertTitle>Filtered out</AlertTitle>
        <AlertDescription>{job.status_reason}</AlertDescription>
      </Alert>
    ),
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
