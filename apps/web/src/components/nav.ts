import type { IconName } from "./Icon";

export const NAV_ITEMS: { to: string; label: string; icon: IconName }[] = [
  { to: "/", label: "Inbox", icon: "inbox" },
  { to: "/shortlist", label: "Shortlist", icon: "star-outlined" },
  { to: "/tracker", label: "Tracker", icon: "check" },
  { to: "/runs", label: "Runs", icon: "energy" },
  { to: "/settings", label: "Settings", icon: "settings" },
];
