import type { TabsProps } from "@heroui/react";

/** The one tab style used app-wide (Inbox views, Tracker statuses, Settings sections, Job detail). */
export const PAGE_TABS = {
  variant: "underlined",
  color: "primary",
  classNames: {
    base: "w-full border-b border-divider",
    tabList: "max-w-full gap-5 overflow-x-auto p-0",
    tab: "h-11 max-w-fit shrink-0 px-0",
    cursor: "w-full",
  },
} satisfies Partial<TabsProps>;
