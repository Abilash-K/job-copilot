import { useLocation } from "react-router-dom";
import { PageTabs } from "./app/PageTabs";

/** Sub-navigation for the Settings area (router-driven tabs). */
export function SettingsNav() {
  const { pathname } = useLocation();
  return (
    <PageTabs
      label="Settings sections"
      value={pathname}
      className="mb-5"
      items={[
        { value: "/settings", title: "Profile", href: "/settings" },
        { value: "/settings/search", title: "Search & sources", href: "/settings/search" },
        { value: "/settings/watchlist", title: "Watchlist", href: "/settings/watchlist" },
      ]}
    />
  );
}
