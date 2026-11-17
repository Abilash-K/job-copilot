import { useState } from "react";
import { Button, Tooltip } from "@heroui/react";
import { Send, Star, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { JobList, JobRow } from "@/components/JobRow";
import { MarkAppliedDialog } from "@/components/MarkAppliedDialog";
import { TailorButton } from "@/components/TailorButton";
import { ErrorNote, Loading } from "@/components/States";
import { SHORTLIST_STATUSES } from "@/lib/api";
import { useCards, useSetStatus } from "@/lib/queries";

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
                  <TailorButton jobId={job.id} />
                  <Button
                    size="sm"
                    color="primary"
                    variant="flat"
                    startContent={<Send size={14} />}
                    aria-label="Mark as applied"
                    onPress={() => setApplying(job.id)}
                  >
                    Applied
                  </Button>
                  <Tooltip content="Back to Inbox">
                    <Button
                      size="sm"
                      variant="light"
                      isIconOnly
                      aria-label="Back to Inbox"
                      onPress={() => set.mutate({ id: job.id, status: "ranked" })}
                    >
                      <Undo2 size={15} />
                    </Button>
                  </Tooltip>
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
