import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { badgeVariant, type Tone } from "./app/tone";

/** Colour bands follow the upstream verdict thresholds (75 / 60 / 45). */
export function scoreTone(score: number | null | undefined): Tone {
  if (score === null || score === undefined) return "default";
  if (score >= 75) return "success";
  if (score >= 60) return "primary";
  if (score >= 45) return "warning";
  return "danger";
}

export function verdictTone(verdict: string): Tone {
  if (verdict === "Strong Fit") return "success";
  if (verdict === "Good Fit") return "primary";
  if (verdict === "Moderate Fit") return "warning";
  return "danger";
}

const STROKE: Record<Tone, string> = {
  success: "stroke-success",
  primary: "stroke-primary",
  warning: "stroke-warning",
  danger: "stroke-destructive",
  secondary: "stroke-muted-foreground",
  default: "stroke-muted-foreground",
};

const SIZES = {
  sm: { box: "size-11", value: "text-sm" },
  md: { box: "size-14", value: "text-base" },
  lg: { box: "size-24", value: "text-2xl" },
};

/** Score ring (0–100): SVG arc in the score's tone, number in the middle. */
export function ScoreCircle({
  score,
  size = "md",
}: {
  score: number | null;
  size?: keyof typeof SIZES;
}) {
  const r = 15.5;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, score ?? 0));
  return (
    <div
      role="progressbar"
      aria-label={score === null ? "Not scored yet" : `Score ${score} of 100`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={score ?? undefined}
      className={cn("relative grid shrink-0 place-items-center", SIZES[size].box)}
    >
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3" className="stroke-muted" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(v / 100) * c} ${c}`}
          className={STROKE[scoreTone(score)]}
        />
      </svg>
      <span className={cn("font-semibold text-foreground tabular-nums", SIZES[size].value)}>
        {score ?? "–"}
      </span>
    </div>
  );
}

export function VerdictChip({ verdict, size = "sm" }: { verdict: string; size?: "sm" | "md" }) {
  return (
    <Badge
      variant={badgeVariant(verdictTone(verdict))}
      className={size === "md" ? "px-2.5 py-1 text-sm" : undefined}
    >
      {verdict}
    </Badge>
  );
}
