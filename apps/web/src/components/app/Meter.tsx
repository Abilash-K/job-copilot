import type { ReactNode } from "react";
import { cn } from "cn";
import { Progress } from "@/components/ui/progress";
import type { Tone } from "./tone";

const FILL: Record<Tone, string> = {
  primary: "bg-foreground",
  secondary: "bg-foreground/40",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  default: "bg-muted-foreground",
};

/** Labelled meter: label + value on one line, shadcn Progress below. */
export function Meter({
  label,
  value,
  valueLabel,
  tone = "primary",
  "aria-label": ariaLabel,
  className,
  size = "sm",
}: {
  label?: ReactNode;
  /** 0–100 */
  value: number;
  valueLabel?: ReactNode;
  tone?: Tone;
  "aria-label"?: string;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      {(label || valueLabel !== undefined) && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-foreground/85">{label}</span>
          {valueLabel !== undefined && (
            <span className="font-medium text-foreground tabular-nums">{valueLabel}</span>
          )}
        </div>
      )}
      <Progress
        aria-label={ariaLabel ?? (typeof label === "string" ? label : undefined)}
        value={Math.max(0, Math.min(100, value))}
        className={cn("bg-muted", size === "sm" ? "h-1.5" : "h-2")}
        indicatorClassName={FILL[tone]}
      />
    </div>
  );
}
