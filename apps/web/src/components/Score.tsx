import { Chip, CircularProgress } from "@heroui/react";

type Tone = "success" | "primary" | "warning" | "danger" | "default";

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

const SIZES = {
  sm: { svg: "size-11", value: "text-small" },
  md: { svg: "size-14", value: "text-medium" },
  lg: { svg: "size-24", value: "text-2xl" },
};

export function ScoreCircle({
  score,
  size = "md",
}: {
  score: number | null;
  size?: keyof typeof SIZES;
}) {
  return (
    <CircularProgress
      aria-label={score === null ? "Not scored yet" : `Score ${score} of 100`}
      value={score ?? 0}
      color={scoreTone(score)}
      showValueLabel
      valueLabel={score ?? "–"}
      strokeWidth={size === "lg" ? 3 : size === "sm" ? 3 : 3.5}
      classNames={{
        base: "shrink-0",
        svg: `${SIZES[size].svg} drop-shadow-sm`,
        track: "stroke-default-200/70",
        value: `${SIZES[size].value} font-semibold text-foreground`,
      }}
    />
  );
}

export function VerdictChip({ verdict, size = "sm" }: { verdict: string; size?: "sm" | "md" }) {
  return (
    <Chip
      size={size}
      variant="flat"
      color={verdictTone(verdict)}
      classNames={{ content: "font-medium" }}
    >
      {verdict}
    </Chip>
  );
}
