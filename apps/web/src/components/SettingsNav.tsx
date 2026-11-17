import { useLocation } from "react-router-dom";
import { Tab, Tabs } from "@heroui/react";

/** Sub-navigation for the Settings area (router-driven HeroUI Tabs). */
export function SettingsNav() {
  const { pathname } = useLocation();
  return (
    <Tabs
      aria-label="Settings sections"
      selectedKey={pathname}
      variant="underlined"
      color="primary"
      className="mb-5 -mt-2"
    >
      <Tab key="/settings" title="Profile" href="/settings" />
      <Tab key="/settings/search" title="Search & sources" href="/settings/search" />
      <Tab key="/settings/watchlist" title="Watchlist" href="/settings/watchlist" />
    </Tabs>
  );
}
