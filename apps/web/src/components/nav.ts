import { useQuery } from "@tanstack/react-query";
import { Activity, Inbox, KanbanSquare, Settings, Star, type LucideIcon } from "lucide-react";
import { INBOX_STATUSES, SHORTLIST_STATUSES, TRACKER_STATUSES } from "@/lib/api";
import { getSettings, isRed, listSourceHealth, sourceEnabled } from "@/lib/ops";
import { useCards } from "@/lib/queries";
import { todayIso } from "@/lib/format";

export const NAV_ITEMS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Inbox", icon: Inbox },
  { to: "/shortlist", label: "Shortlist", icon: Star },
  { to: "/tracker", label: "Tracker", icon: KanbanSquare },
  { to: "/runs", label: "Sources", icon: Activity },
  { to: "/settings", label: "Settings", icon: Settings },
];

/** Router state a job link carries, so Job detail can highlight (and go back to) the list it came from. */
export type FromState = { from?: string } | null | undefined;

export const isActive = (pathname: string, to: string, from?: string) => {
  if (pathname.startsWith("/jobs/") || pathname === "/add") return (from ?? "/") === to;
  return to === "/" ? pathname === "/" : pathname.startsWith(to);
};

/** Ranked Inbox jobs at or above the "minimum score shown in Inbox" setting. */
export function useRankedInbox() {
  const all = useCards("ranked", INBOX_STATUSES);
  const settings = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const min = settings.data?.settings.minScoreInInbox ?? 0;
  return { ...all, data: all.data?.filter((j) => (j.overall ?? 0) >= min) };
}

/** Badge counts for the nav: ranked Inbox jobs, Shortlist size, follow-ups due today. */
export function useNavCounts(): Record<string, number | undefined> {
  const inbox = useRankedInbox();
  const shortlist = useCards("shortlist", SHORTLIST_STATUSES);
  const tracker = useCards("tracker", TRACKER_STATUSES);
  const today = todayIso();
  // Source health alerts: red sources show as a badge on Runs (Phase 4).
  const health = useQuery({ queryKey: ["health"], queryFn: listSourceHealth, staleTime: 60_000 });
  const settings = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const red = settings.data
    ? health.data?.filter((h) => sourceEnabled(settings.data!.settings, h.source) && isRed(h))
        .length
    : undefined;
  const due = tracker.data?.filter(
    (r) => r.status === "applied" && r.follow_up_on && r.follow_up_on <= today,
  ).length;
  return {
    "/": inbox.data?.length,
    "/shortlist": shortlist.data?.length,
    "/tracker": due,
    "/runs": red || undefined,
  };
}
