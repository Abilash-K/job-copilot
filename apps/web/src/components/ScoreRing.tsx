/** Circular 0–100 score. Colour bands follow the upstream verdict thresholds. */
export function ScoreRing({ score, size = 48 }: { score: number | null; size?: number }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const v = score ?? 0;
  const color =
    score === null
      ? "#d4d6dd"
      : v >= 75
        ? "#298267"
        : v >= 60
          ? "#006ffd"
          : v >= 45
            ? "#e86339"
            : "#ed3241";
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={score === null ? "Not scored yet" : `Score ${v} of 100`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eaf2ff" strokeWidth={5} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-bold text-ink">
        {score ?? "–"}
      </span>
    </div>
  );
}
