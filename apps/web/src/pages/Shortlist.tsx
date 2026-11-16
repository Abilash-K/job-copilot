import { useState } from "react";
import { NavBar } from "@/components/NavBar";
import { EmptyState } from "@/components/EmptyState";
import { JobCard } from "@/components/JobCard";
import { Button } from "@/components/Button";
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
      <NavBar title="Shortlist" />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} />
      ) : !q.data?.length ? (
        <EmptyState icon="star-outlined" title="Nothing shortlisted">
          Jobs you shortlist from the Inbox show up here. Tailoring arrives in Phase 3.
        </EmptyState>
      ) : (
        <div className="mx-4 mt-4 grid gap-3 md:mx-6 xl:grid-cols-2">
          {q.data.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              actions={
                <>
                  <Button onClick={() => setApplying(job.id)}>Mark as applied</Button>
                  <Button
                    variant="secondary"
                    onClick={() => set.mutate({ id: job.id, status: "ranked" })}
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
