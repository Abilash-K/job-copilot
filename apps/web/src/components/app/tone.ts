/** HeroUI-style colour names used across the app → shadcn Badge / Button variants. */
export type Tone = "primary" | "secondary" | "success" | "warning" | "danger" | "default";
export const badgeVariant = (t: Tone) =>
  t === "primary"
    ? "info"
    : t === "success"
      ? "success"
      : t === "warning"
        ? "warning"
        : t === "danger"
          ? "danger"
          : "secondary";
