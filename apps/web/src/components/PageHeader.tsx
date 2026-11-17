import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@heroui/react";
import { ArrowLeft } from "lucide-react";

export function PageHeader({
  title,
  description,
  back = false,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: boolean;
  actions?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header className="flex items-start gap-3 pt-6 pb-5 md:pt-10 md:pb-6">
      {back && (
        <Button
          isIconOnly
          variant="flat"
          radius="full"
          aria-label="Back"
          className="mt-0.5 shrink-0"
          onPress={() => navigate(-1)}
        >
          <ArrowLeft size={18} />
        </Button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl leading-tight font-bold tracking-tight text-foreground md:text-3xl">
          {title}
        </h1>
        {description && <div className="mt-1 text-small text-default-500">{description}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
