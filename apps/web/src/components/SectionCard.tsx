import type { ReactNode } from "react";
import { Card, CardBody, CardHeader } from "@heroui/react";

/** The one titled card used across pages (Job detail, Runs, Settings). */
export function SectionCard({
  title,
  icon,
  description,
  actions,
  children,
  className = "",
  bodyClassName = "",
  id,
}: {
  title: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Anchor for deep links (e.g. /settings/search#plan). */
  id?: string;
}) {
  return (
    <Card shadow="sm" className={`scroll-mt-20 ${className}`} id={id}>
      <CardHeader className="items-start gap-3 px-4 pt-4 pb-0 md:px-5 md:pt-5">
        {icon && <span className="mt-0.5 shrink-0 text-default-500">{icon}</span>}
        <div className="min-w-0 flex-1">
          <h2 className="text-medium font-semibold text-foreground">{title}</h2>
          {description && <p className="text-small text-default-500">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </CardHeader>
      <CardBody className={`gap-4 px-4 pt-3 pb-4 md:px-5 md:pb-5 ${bodyClassName}`}>
        {children}
      </CardBody>
    </Card>
  );
}
