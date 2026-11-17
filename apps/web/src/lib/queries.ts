import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { JobStatus } from "@jc/core/browser";
import { getJobDetail, listCards, setStatus } from "./api";

export const useCards = (key: string, statuses: JobStatus[]) =>
  useQuery({ queryKey: ["cards", key], queryFn: () => listCards(statuses) });
export const useJob = (id: string) =>
  useQuery({ queryKey: ["job", id], queryFn: () => getJobDetail(id) });

const DONE: Partial<Record<JobStatus, string>> = {
  shortlisted: "Shortlisted",
  dismissed: "Dismissed",
  ranked: "Moved to Inbox",
  new: "Restored. It will be scored on the next run.",
  applied: "Moved to Applied",
  screening: "Moved to Screening",
  interview: "Moved to Interview",
  offer: "Moved to Offer",
  rejected: "Marked as rejected",
  withdrawn: "Marked as withdrawn",
};

/**
 * Change a job's status. Success shows a toast (with Undo when `undoTo` is given, e.g. Inbox
 * triage); failure goes through the global error toast.
 */
export function useSetStatus() {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (v: {
      id: string;
      status: JobStatus;
      reason?: string | null;
      undoTo?: JobStatus;
    }) => setStatus(v.id, v.status, v.reason ?? null),
    meta: { errorTitle: "Couldn't update the job" },
    onSuccess: (_d, v) => {
      const msg = DONE[v.status] ?? "Updated";
      if (v.undoTo) {
        const back = v.undoTo;
        toast.success(msg, {
          action: { label: "Undo", onClick: () => m.mutate({ id: v.id, status: back }) },
        });
      } else toast.success(msg);
    },
    onSettled: () => qc.invalidateQueries(),
  });
  return m;
}
