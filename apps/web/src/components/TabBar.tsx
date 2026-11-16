import { NavLink } from "react-router-dom";
import { Icon } from "./Icon";
import { NAV_ITEMS } from "./nav";

/** Figma kit: Tab bar (5 equal tabs, 20px icon, 10px label; active = highlight icon + semibold ink). Mobile only. */
export function TabBar() {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-20 flex gap-1 border-t border-line-2/60 bg-white px-4 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] md:hidden"
    >
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          className={({ isActive }) =>
            `flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-2 ${
              isActive ? "text-ink font-semibold" : "text-ink-3 font-normal tracking-[0.15px]"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                name={item.icon}
                size={20}
                className={isActive ? "text-highlight" : "text-line-2"}
              />
              <span className="text-[10px] leading-[14px]">{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
