import { useState } from "react";
import { Send, Star, Undo2 } from "lucide-react";
import { DocLinks } from "@/components/DocLinks";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { JobList, JobRow } from "@/components/JobRow";
import { MarkAppliedDialog } from "@/components/MarkAppliedDialog";
import { TailorButton } from "@/components/TailorButton";
import { ErrorNote, Loading } from "@/components/States";
import { SHORTLIST_STATUSES } from "@/lib/api";
import { useCards, useSetStatus } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/app/Tip";

export function Shortlist() {
  const q = useCards("shortlist", SHORTLIST_STATUSES);
  const set = useSetStatus();
  const [applying, setApplying] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Shortlist" description="Roles you want to apply to next." />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState icon={Star} title="Nothing shortlisted">
          Jobs you shortlist from the Inbox show up here, ready to tailor.
        </EmptyState>
      ) : (
        <JobList label="Shortlisted jobs">
          {q.data.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              from="/shortlist"
              actions={
                <>
                  <DocLinks cv={job.cv_pdf_path} cover={job.cover_pdf_path} />
                  <TailorButton jobId={job.id} />
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label="Mark as applied"
                    onClick={() => setApplying(job.id)}
                  >
                    <Send size={14} />
                    Applied
                  </Button>
                  <Tip content="Back to Inbox">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Back to Inbox"
                      onClick={() => set.mutate({ id: job.id, status: "ranked" })}
                    >
                      <Undo2 size={15} />
                    </Button>
                  </Tip>
                </>
              }
            />
          ))}
        </JobList>
      )}
      {applying && <MarkAppliedDialog jobId={applying} open onClose={() => setApplying(null)} />}
    </>
  );
}
