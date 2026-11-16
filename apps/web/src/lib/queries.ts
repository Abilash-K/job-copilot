import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { JobStatus } from "@jc/core/browser";
import { getJobDetail, listCards, setStatus } from "./api";

export const useCards = (key: string, statuses: JobStatus[]) =>
  useQuery({ queryKey: ["cards", key], queryFn: () => listCards(statuses) });
export const useJob = (id: string) =>
  useQuery({ queryKey: ["job", id], queryFn: () => getJobDetail(id) });

export function useSetStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: JobStatus; reason?: string | null }) =>
      setStatus(v.id, v.status, v.reason ?? null),
    onSettled: () => qc.invalidateQueries(),
  });
}
