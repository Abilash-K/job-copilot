import { createContext, useContext, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { Button, Tooltip } from "@heroui/react";
import { CloudDownload } from "lucide-react";
import { fetchNow, listRuns } from "@/lib/ops";
import { ago } from "@/lib/format";

type FetchMutation = UseMutationResult<Awaited<ReturnType<typeof fetchNow>>, Error, void>;
const FetchContext = createContext<FetchMutation | null>(null);

/** One shared "Fetch now" mutation, so the shell button and the Runs page show the same state. */
export function FetchNowProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => fetchNow("all"),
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
    <Tooltip content={m.isSuccess ? "Fetch started — see Runs" : "Fetch now"} placement={placement}>
      <Button
        isIconOnly
        variant="light"
        radius="full"
        aria-label="Fetch now"
        isLoading={m.isPending}
        color={m.isSuccess ? "success" : m.isError ? "danger" : "default"}
        onPress={() => m.mutate()}
      >
        <CloudDownload size={20} />
      </Button>
    </Tooltip>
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
      variant="flat"
      fullWidth
      aria-label="Fetch now"
      isLoading={m.isPending}
      color={m.isSuccess ? "success" : m.isError ? "danger" : "default"}
      className="h-auto justify-start gap-3 px-3 py-2"
      startContent={!m.isPending && <CloudDownload size={18} className="shrink-0" />}
      onPress={() => m.mutate()}
    >
      <span className="flex min-w-0 flex-col items-start">
        <span className="text-small font-medium">Fetch now</span>
        <span aria-hidden className="truncate text-tiny opacity-70">
          {note}
        </span>
      </span>
    </Button>
  );
}

export function FetchNowButton() {
  const m = useFetchNow();
  return (
    <Button
      color="primary"
      startContent={!m.isPending && <CloudDownload size={18} />}
      isLoading={m.isPending}
      onPress={() => m.mutate()}
    >
      Fetch now
    </Button>
  );
}
