import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export type NoticeTone = "default" | "info" | "success" | "warning" | "danger";
const ICON = {
  default: Info,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
};

/** shadcn Alert with a tone icon and an optional action on the right. */
export function Notice({
  tone = "default",
  title,
  description,
  icon,
  action,
  className,
  children,
  role,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
  role?: string;
}) {
  const Icon = ICON[tone];
  return (
    <Alert
      variant={tone === "danger" ? "destructive" : tone}
      className={cn(action && "sm:pr-3", className)}
      role={role}
    >
      {icon ?? <Icon />}
      <div className="col-start-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid min-w-0 gap-0.5">
          {title && <AlertTitle>{title}</AlertTitle>}
          {(description || children) && (
            <AlertDescription>{description ?? children}</AlertDescription>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </Alert>
  );
}
