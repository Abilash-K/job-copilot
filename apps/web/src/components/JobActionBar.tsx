import { ExternalLink, Flame, MoreHorizontal, RefreshCw, Send, Star } from "lucide-react";
import type { JobDetail } from "@/lib/api";
import { daysUntil } from "@/lib/format";
import { statusLabel } from "@/lib/labels";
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

/** Score ring, verdict and status in one quiet line (+ deadline when it's close). */
export function JobSummary({ data }: { data: JobDetail; locked: boolean }) {
  const { job, score } = data;
  const due = daysUntil(job.deadline);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ScoreCircle score={job.overall} size="sm" />
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
        {score && <VerdictChip verdict={score.verdict} />}
        <span className="text-muted-foreground">{statusLabel(job.status)}</span>
        {due !== null && due >= 0 && due <= 7 && (
          <Badge variant="danger">
            <Flame />
            Closes in {due}d
          </Badge>
        )}
      </div>
    </div>
  );
}

function MoreMenu({
  a,
  url,
  canShortlist,
  side,
}: {
  a: JobActions;
  url: string;
  canShortlist: boolean;
  side: "top" | "bottom";
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="More actions" loading={a.rescoring}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="end" aria-label="More actions" className="w-44">
        {canShortlist && (
          <DropdownMenuItem onSelect={a.onShortlist}>
            <Star /> Shortlist
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={a.onRescore}>
          <RefreshCw /> {a.rescoring ? "Scoring…" : "Re-score"}
        </DropdownMenuItem>
        {!a.manual && (
          <DropdownMenuItem onSelect={() => window.open(url, "_blank", "noopener,noreferrer")}>
            <ExternalLink /> Open posting
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Job detail actions: one primary action (Mark as applied), Tailor, and everything else in "⋯".
 * Desktop: a row under the header. Mobile: pinned above the bottom tabs. Only one variant renders.
 */
export function JobActionBar({ data, a }: { data: JobDetail; a: JobActions }) {
  const desktop = useIsDesktop();
  const { job } = data;
  const canShortlist = !a.locked && job.status !== "shortlisted" && job.status !== "tailored";
  const primary = !a.locked && (
    <Button onClick={a.onApply} className={desktop ? undefined : "flex-1"}>
      <Send /> Mark as applied
    </Button>
  );

  if (desktop)
    return (
      <div className="mb-6 flex items-center gap-4 border-b pb-6">
        <JobSummary data={data} locked={a.locked} />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {a.locked && !a.manual && (
            <LinkButton variant="outline" href={job.url} external>
              Open posting <ExternalLink />
            </LinkButton>
          )}
          {!a.locked && <TailorButton jobId={job.id} size="md" />}
          {primary}
          <MoreMenu a={a} url={job.url} canShortlist={canShortlist} side="bottom" />
        </div>
      </div>
    );

  return (
    <>
      <div className="mb-4">
        <JobSummary data={data} locked={a.locked} />
      </div>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 border-t bg-background/95 px-4 py-2 backdrop-blur">
        {primary}
        {!a.locked && <TailorButton jobId={job.id} size="md" />}
        {a.locked && !a.manual && (
          <LinkButton variant="outline" href={job.url} external className="flex-1">
            Open posting <ExternalLink />
          </LinkButton>
        )}
        <MoreMenu a={a} url={job.url} canShortlist={canShortlist} side="top" />
      </div>
    </>
  );
}
