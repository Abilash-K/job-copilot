import type { ReactNode } from "react";
import { Card, CardBody } from "@heroui/react";
import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card shadow="none" className="border-2 border-dashed border-default-200 bg-transparent">
      <CardBody className="items-center gap-3 px-6 py-14 text-center">
        <span className="grid size-14 place-items-center rounded-large bg-primary/10 text-primary">
          <Icon size={26} strokeWidth={1.75} />
        </span>
        <h2 className="text-medium font-semibold text-foreground">{title}</h2>
        {children && <p className="max-w-sm text-small text-default-500">{children}</p>}
        {action && <div className="pt-2">{action}</div>}
      </CardBody>
    </Card>
  );
}
