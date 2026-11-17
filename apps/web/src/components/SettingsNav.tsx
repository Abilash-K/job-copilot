import { useLocation } from "react-router-dom";
import { Tab, Tabs } from "@heroui/react";
import { PAGE_TABS } from "./pageTabs";

/** Sub-navigation for the Settings area (router-driven HeroUI Tabs). */
export function SettingsNav() {
  const { pathname } = useLocation();
  return (
    <Tabs
      aria-label="Settings sections"
      selectedKey={pathname}
      {...PAGE_TABS}
      classNames={{ ...PAGE_TABS.classNames, base: `${PAGE_TABS.classNames.base} mb-5` }}
    >
      <Tab key="/settings" title="Profile" href="/settings" />
      <Tab key="/settings/search" title="Search & sources" href="/settings/search" />
      <Tab key="/settings/watchlist" title="Watchlist" href="/settings/watchlist" />
    </Tabs>
  );
}
