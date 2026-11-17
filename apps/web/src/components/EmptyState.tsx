import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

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
    <Card className="gap-0 py-0 border-2 border-dashed border-border bg-transparent">
      <CardContent className="flex flex-col p-3 items-center gap-3 px-6 py-14 text-center">
        <span className="grid size-14 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon size={26} strokeWidth={1.75} />
        </span>
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
        {action && <div className="pt-2">{action}</div>}
      </CardContent>
    </Card>
  );
}
