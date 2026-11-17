import { useState } from "react";
import { Button } from "@heroui/react";
import { Send, Star, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { JobCard } from "@/components/JobCard";
import { MarkAppliedDialog } from "@/components/MarkAppliedDialog";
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
        <ErrorNote error={q.error} />
      ) : !q.data?.length ? (
        <EmptyState icon={Star} title="Nothing shortlisted">
          Jobs you shortlist from the Inbox show up here. Tailoring arrives in Phase 3.
        </EmptyState>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {q.data.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              actions={
                <>
                  <Button
                    size="sm"
                    color="primary"
                    startContent={<Send size={14} />}
                    onPress={() => setApplying(job.id)}
                  >
                    Mark as applied
                  </Button>
                  <Button
                    size="sm"
                    variant="flat"
                    startContent={<Undo2 size={14} />}
                    onPress={() => set.mutate({ id: job.id, status: "ranked" })}
                  >
                    Back to Inbox
                  </Button>
                </>
              }
            />
          ))}
        </div>
      )}
      {applying && <MarkAppliedDialog jobId={applying} open onClose={() => setApplying(null)} />}
    </>
  );
}
