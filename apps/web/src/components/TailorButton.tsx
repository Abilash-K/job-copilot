/** Phase 3: "Tailor" action. Dispatches a tailor run, then opens the job's Tailored tab. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Wand2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ACTIVE, getTailorRun, startTailor } from "@/lib/tailor";
import { Button } from "@/components/ui/button";

export function TailorButton({ jobId, size = "sm" }: { jobId: string; size?: "sm" | "md" }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const run = useQuery({
    queryKey: ["tailor-run", jobId],
    queryFn: () => getTailorRun(jobId),
    refetchInterval: (q) => (q.state.data && ACTIVE.includes(q.state.data.status) ? 5000 : false),
  });
  const start = useMutation({
    meta: {
      errorTitle: "Couldn't start tailoring",
      success: "Tailoring started. This takes 3–5 minutes.",
    },
    mutationFn: () => startTailor([jobId]),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tailor-run", jobId] });
      navigate(`/jobs/${jobId}?tab=tailored`);
    },
  });
  const busy = start.isPending || (!!run.data && ACTIVE.includes(run.data.status));
  return (
    <Button
      variant="outline"
      size={size === "sm" ? "sm" : "default"}
      loading={busy}
      disabled={busy}
      onClick={() => start.mutate()}
    >
      {busy ? null : <Wand2 />}
      {busy ? "Tailoring…" : "Tailor"}
    </Button>
  );
}
