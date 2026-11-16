import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon";

/** Figma kit: Nav Bar (56px, centred H4 title, highlight controls). */
export function NavBar({
  title,
  back = false,
  right,
}: {
  title: string;
  back?: boolean;
  right?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header
      className={`sticky top-0 z-10 grid h-14 ${back ? "grid-cols-[44px_1fr_auto]" : "grid-cols-[44px_1fr_auto] md:grid-cols-[0_1fr_auto]"} items-center bg-white px-3 pt-[env(safe-area-inset-top)] md:px-6`}
    >
      <div>
        {back && (
          <button
            aria-label="Back"
            onClick={() => navigate(-1)}
            className="grid size-11 place-items-center text-highlight"
          >
            <Icon name="arrow-left" size={20} />
          </button>
        )}
      </div>
      <h1 className="truncate text-center text-sm font-bold text-ink md:text-left md:text-base">
        {title}
      </h1>
      <div className="flex min-w-11 justify-end text-xs font-semibold text-highlight">{right}</div>
    </header>
  );
}
