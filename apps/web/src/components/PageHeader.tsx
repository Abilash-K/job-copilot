import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

/**
 * Page header: optional back button, h1 + one muted line, actions on the right.
 * `back` is the parent route: we go back in history when there is in-app history, else to `back`.
 * `sticky` keeps it pinned (Settings pages, so Save stays reachable).
 */
export function PageHeader({
  title,
  description,
  back,
  actions,
  sticky = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: string;
  actions?: ReactNode;
  sticky?: boolean;
}) {
  const navigate = useNavigate();
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(back ?? "/", { replace: true });
  };
  return (
    <header
      className={cn(
        "flex items-center gap-3 py-4 md:py-6",
        sticky &&
          "sticky top-14 z-20 -mx-4 border-b bg-background px-4 md:top-0 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8",
      )}
    >
      {back !== undefined && (
        <Button variant="ghost" size="icon" aria-label="Back" onClick={goBack} className="shrink-0">
          <ArrowLeft />
        </Button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
        {description && (
          <div className="mt-1 truncate text-sm text-muted-foreground">{description}</div>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
