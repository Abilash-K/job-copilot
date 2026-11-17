import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@heroui/react";
import { ArrowLeft } from "lucide-react";

/**
 * One-row page header: optional back button, h1 (+ a short muted line), actions on the right.
 * `back` is the parent route: we go back in history when there is in-app history, else to `back`.
 * `sticky` keeps it pinned (used by Settings pages so Save stays reachable).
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
      className={`flex items-center gap-3 pt-4 pb-3 md:pt-6 md:pb-4 ${
        sticky
          ? "sticky top-14 z-20 -mx-4 bg-default-50/90 px-4 backdrop-blur-lg md:top-0 md:-mx-8 md:px-8 dark:bg-background/90"
          : ""
      }`}
    >
      {back !== undefined && (
        <Button
          isIconOnly
          variant="light"
          radius="full"
          size="sm"
          aria-label="Back"
          className="shrink-0"
          onPress={goBack}
        >
          <ArrowLeft size={18} />
        </Button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl leading-tight font-bold tracking-tight text-foreground md:text-2xl">
          {title}
        </h1>
        {description && (
          <div className="mt-0.5 truncate text-small text-default-500">{description}</div>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
