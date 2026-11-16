import { NavLink } from "react-router-dom";
import { Icon } from "./Icon";
import { NAV_ITEMS } from "./nav";

/** Desktop navigation, same items and tokens as the TabBar. */
export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col gap-1 border-r border-line-2/60 bg-surface p-4 md:flex">
      <div className="mb-4 flex items-center gap-2 px-3 py-2">
        <img src="/icon.svg" alt="" className="size-7 rounded-lg" />
        <span className="text-sm font-bold">Job Copilot</span>
      </div>
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          className={({ isActive }) =>
            `flex min-h-11 items-center gap-3 rounded-kit px-3 text-sm ${
              isActive
                ? "bg-highlight-lightest font-semibold text-ink"
                : "text-ink-3 hover:bg-white"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                name={item.icon}
                size={20}
                className={isActive ? "text-highlight" : "text-ink-4"}
              />
              {item.label}
            </>
          )}
        </NavLink>
      ))}
    </aside>
  );
}
