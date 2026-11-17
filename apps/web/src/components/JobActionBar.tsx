import type { ReactElement } from "react";
import { Button, Chip, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from "@heroui/react";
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
        <Chip
          size="sm"
          variant="dot"
          color={locked ? "success" : "primary"}
          className="border-small capitalize"
        >
          {job.status}
        </Chip>
        {due !== null && due >= 0 && due <= 7 && (
          <Chip
            size="sm"
            variant="flat"
            color="danger"
            startContent={<Flame size={12} className="ml-1" />}
          >
            Closes in {due}d
          </Chip>
        )}
        {job.guard_flag && (
          <Chip
            size="sm"
            variant="flat"
            color="warning"
            startContent={<ShieldAlert size={12} className="ml-1" />}
          >
            Guard flag
          </Chip>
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
      <div className="sticky top-0 z-20 -mx-8 mb-4 flex items-center gap-4 border-b border-divider bg-default-50/90 px-8 py-3 backdrop-blur-lg dark:bg-background/90">
        <JobSummary data={data} locked={a.locked} />
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          {!a.locked && (
            <Button
              color="primary"
              className="font-medium"
              startContent={<Send size={16} />}
              onPress={a.onApply}
            >
              Mark as applied
            </Button>
          )}
          {!a.locked && <TailorButton jobId={job.id} size="md" />}
          {canShortlist && (
            <Button
              variant="flat"
              color="primary"
              startContent={<Star size={16} />}
              onPress={a.onShortlist}
            >
              Shortlist
            </Button>
          )}
          <Button
            variant="flat"
            isLoading={a.rescoring}
            startContent={a.rescoring ? null : <RefreshCw size={16} />}
            onPress={a.onRescore}
          >
            {a.rescoring ? "Scoring…" : "Re-score"}
          </Button>
          {!a.manual && (
            <LinkButton
              href={job.url}
              external
              variant="light"
              endContent={<ExternalLink size={16} />}
            >
              Open posting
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
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 border-t border-divider bg-background/90 px-4 py-2 backdrop-blur-lg">
        {!a.locked && (
          <Button
            color="primary"
            className="flex-1 font-medium"
            startContent={<Send size={16} />}
            onPress={a.onApply}
          >
            Mark as applied
          </Button>
        )}
        {!a.locked && <TailorButton jobId={job.id} size="md" />}
        {a.locked && !a.manual && (
          <LinkButton
            href={job.url}
            external
            variant="flat"
            className="flex-1"
            endContent={<ExternalLink size={16} />}
          >
            Open posting
          </LinkButton>
        )}
        <Dropdown placement="top-end">
          <DropdownTrigger>
            <Button isIconOnly variant="flat" aria-label="More actions" isLoading={a.rescoring}>
              <MoreHorizontal size={18} />
            </Button>
          </DropdownTrigger>
          <DropdownMenu
            aria-label="More actions"
            items={a.locked ? more.filter((m) => m.key !== "open") : more}
            onAction={(k) => {
              if (k === "shortlist") a.onShortlist();
              else if (k === "rescore") a.onRescore();
              else if (k === "open") window.open(job.url, "_blank", "noopener,noreferrer");
            }}
          >
            {(m) => (
              <DropdownItem key={m.key} startContent={m.icon}>
                {m.label}
              </DropdownItem>
            )}
          </DropdownMenu>
        </Dropdown>
      </div>
    </>
  );
}
