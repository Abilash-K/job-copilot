import { Activity, Inbox, KanbanSquare, Settings, Star, type LucideIcon } from "lucide-react";

export const NAV_ITEMS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Inbox", icon: Inbox },
  { to: "/shortlist", label: "Shortlist", icon: Star },
  { to: "/tracker", label: "Tracker", icon: KanbanSquare },
  { to: "/runs", label: "Runs", icon: Activity },
  { to: "/settings", label: "Settings", icon: Settings },
];

export const isActive = (pathname: string, to: string) =>
  to === "/" ? pathname === "/" || pathname.startsWith("/jobs/") : pathname.startsWith(to);
