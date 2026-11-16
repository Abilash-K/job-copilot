import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="mx-4 mt-6 flex flex-col items-center gap-3 rounded-kit bg-surface px-6 py-10 text-center md:mx-6">
      <span className="grid size-12 place-items-center rounded-2xl bg-highlight-lightest text-highlight">
        <Icon name={icon} size={24} />
      </span>
      <h2 className="text-sm font-bold text-ink">{title}</h2>
      {children && <p className="max-w-sm text-sm leading-5 text-ink-3">{children}</p>}
    </div>
  );
}
