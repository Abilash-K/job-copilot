import { createContext, useContext, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { CloudDownload } from "lucide-react";
import { fetchNow, listRuns } from "@/lib/ops";
import { ago } from "@/lib/format";
import { toast } from "sonner";
import { friendlyError } from "@/lib/errors";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/app/Tip";

type FetchMutation = UseMutationResult<Awaited<ReturnType<typeof fetchNow>>, Error, void>;
const FetchContext = createContext<FetchMutation | null>(null);

/** One shared "Fetch now" mutation, so the shell button and the Runs page show the same state. */
export function FetchNowProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const m = useMutation({
    meta: { errorTitle: "Couldn't start a fetch" },
    mutationFn: async () => {
      const r = await fetchNow("all");
      const started = r.dispatched.flatMap((d) => d.runs);
      const notes = r.dispatched.flatMap((d) => d.notes);
      // The server answers 202 even when the GitHub hand-off failed; nothing started = an error.
      if (!started.length && notes.length) throw new Error(notes.join(" "));
      return r;
    },
    onSuccess: (r) => {
      const notes = r.dispatched.flatMap((d) => d.notes);
      if (notes.length)
        toast.warning("Fetch started, with problems", {
          description: notes.map(friendlyError).join(" "),
        });
      else toast.success("Fetch started", { description: "New jobs appear within a few minutes." });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["runs"] }),
  }) as FetchMutation;
  return <FetchContext.Provider value={m}>{children}</FetchContext.Provider>;
}

export const useFetchNow = () => {
  const m = useContext(FetchContext);
  if (!m) throw new Error("useFetchNow outside FetchNowProvider");
  return m;
};

/**
 * Shell "Fetch now" (icon). Hidden on /runs, where the page shows its own full button, so the
 * page never has two buttons with the same name.
 */
export function FetchNowIconButton({ placement = "right" }: { placement?: "right" | "bottom" }) {
  const m = useFetchNow();
  const { pathname } = useLocation();
  if (pathname.startsWith("/runs")) return null;
  return (
    <Tip content={m.isSuccess ? "Fetch started — see Runs" : "Fetch now"} side={placement}>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Fetch now"
        loading={m.isPending}
        onClick={() => m.mutate()}
        className={cn(
          "size-10 rounded-full",
          m.isSuccess && "text-success hover:text-success",
          m.isError && "text-destructive hover:text-destructive",
        )}
      >
        <CloudDownload size={20} />
      </Button>
    </Tip>
  );
}

/** Expanded desktop sidebar: full-width "Fetch now" with when the last run started. Hidden on /runs. */
export function FetchNowSidebarButton() {
  const m = useFetchNow();
  const { pathname } = useLocation();
  const last = useQuery({ queryKey: ["runs", "latest"], queryFn: () => listRuns(1) });
  if (pathname.startsWith("/runs")) return null;
  const run = last.data?.[0];
  const note = m.isSuccess
    ? "Started — see Runs"
    : m.isError
      ? "Couldn't start"
      : run?.started_at
        ? `Last run ${ago(run.started_at)}`
        : "No runs yet";
  return (
    <Button
      variant="secondary"
      aria-label="Fetch now"
      loading={m.isPending}
      className={cn(
        "h-auto w-full justify-start gap-3 px-3 py-2",
        m.isSuccess && "bg-success/10 text-success",
        m.isError && "bg-destructive/10 text-destructive",
      )}
      onClick={() => m.mutate()}
    >
      {!m.isPending && <CloudDownload size={18} className="shrink-0" />}
      <span className="flex min-w-0 flex-col items-start">
        <span className="text-sm font-medium">Fetch now</span>
        <span aria-hidden className="truncate text-xs opacity-70">
          {note}
        </span>
      </span>
    </Button>
  );
}

export function FetchNowButton() {
  const m = useFetchNow();
  return (
    <Button loading={m.isPending} onClick={() => m.mutate()}>
      {!m.isPending && <CloudDownload size={18} />}
      Fetch now
    </Button>
  );
}
