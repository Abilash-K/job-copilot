import type { ReactElement } from "react";
import {
  ExternalLink,
  Flame,
  MoreHorizontal,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
} from "lucide-react";
import type { JobDetail } from "@/lib/api";
import { daysUntil } from "@/lib/format";
import { LinkButton } from "./LinkButton";
import { ScoreCircle, VerdictChip } from "./Score";
import { TailorButton } from "./TailorButton";
import { useIsDesktop } from "./useMediaQuery";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface JobActions {
  locked: boolean;
  /** Pasted-text jobs have no posting to open. */
  manual: boolean;
  rescoring: boolean;
  onApply: () => void;
  onShortlist: () => void;
  onRescore: () => void;
}

/** Score ring, verdict, status and deadline/guard flags in one line. */
export function JobSummary({ data, locked }: { data: JobDetail; locked: boolean }) {
  const { job, score } = data;
  const due = daysUntil(job.deadline);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ScoreCircle score={job.overall} size="sm" />
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {score && <VerdictChip verdict={score.verdict} />}
        <Badge variant={locked ? "success" : "info"} className="capitalize">
          {job.status}
        </Badge>
        {due !== null && due >= 0 && due <= 7 && (
          <Badge variant="danger">
            <Flame size={12} className="ml-1" />
            Closes in {due}d
          </Badge>
        )}
        {job.guard_flag && (
          <Badge variant="warning">
            <ShieldAlert size={12} className="ml-1" />
            Guard flag
          </Badge>
        )}
      </div>
    </div>
  );
}

/**
 * Job detail actions. Desktop: a bar pinned to the top while scrolling (with the summary).
 * Mobile: the summary stays inline and the actions sit in a bar pinned above the bottom tabs,
 * with secondary actions in a "More" menu. Only one variant is rendered, so names stay unique.
 */
export function JobActionBar({ data, a }: { data: JobDetail; a: JobActions }) {
  const desktop = useIsDesktop();
  const { job } = data;
  const canShortlist = !a.locked && job.status !== "shortlisted" && job.status !== "tailored";

  if (desktop)
    return (
      <div className="sticky top-0 z-20 -mx-8 mb-4 flex items-center gap-4 border-b border-border bg-muted/60 px-8 py-3 backdrop-blur-lg dark:bg-background/90">
        <JobSummary data={data} locked={a.locked} />
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          {!a.locked && (
            <Button className="font-medium" onClick={a.onApply}>
              <Send size={16} />
              Mark as applied
            </Button>
          )}
          {!a.locked && <TailorButton jobId={job.id} size="md" />}
          {canShortlist && (
            <Button variant="secondary" onClick={a.onShortlist}>
              <Star size={16} />
              Shortlist
            </Button>
          )}
          <Button variant="secondary" loading={a.rescoring} onClick={a.onRescore}>
            {a.rescoring ? null : <RefreshCw size={16} />}
            {a.rescoring ? "Scoring…" : "Re-score"}
          </Button>
          {!a.manual && (
            <LinkButton variant="ghost" href={job.url} external>
              Open posting
              <ExternalLink size={16} />
            </LinkButton>
          )}
        </div>
      </div>
    );

  const more = [
    canShortlist && { key: "shortlist", label: "Shortlist", icon: <Star size={16} /> },
    { key: "rescore", label: a.rescoring ? "Scoring…" : "Re-score", icon: <RefreshCw size={16} /> },
    !a.manual && { key: "open", label: "Open posting", icon: <ExternalLink size={16} /> },
  ].filter(Boolean) as { key: string; label: string; icon: ReactElement }[];

  return (
    <>
      <div className="mb-3">
        <JobSummary data={data} locked={a.locked} />
      </div>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 border-t border-border bg-background/90 px-4 py-2 backdrop-blur-lg">
        {!a.locked && (
          <Button className="flex-1 font-medium" onClick={a.onApply}>
            <Send size={16} />
            Mark as applied
          </Button>
        )}
        {!a.locked && <TailorButton jobId={job.id} size="md" />}
        {a.locked && !a.manual && (
          <LinkButton variant="secondary" href={job.url} external className="flex-1">
            Open posting
            <ExternalLink size={16} />
          </LinkButton>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="icon" aria-label="More actions" loading={a.rescoring}>
              <MoreHorizontal size={18} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" aria-label="More actions">
            {(a.locked ? more.filter((m) => m.key !== "open") : more).map((m) => (
              <DropdownMenuItem
                key={m.key}
                onSelect={() => {
                  if (m.key === "shortlist") a.onShortlist();
                  else if (m.key === "rescore") a.onRescore();
                  else if (m.key === "open") window.open(job.url, "_blank", "noopener,noreferrer");
                }}
              >
                {m.icon}
                {m.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}
