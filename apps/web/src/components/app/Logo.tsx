import { cn } from "cn";

/**
 * Job Copilot mark: a ranked list (three bars, longest first) in a rounded square. Drawn in the
 * primary tokens so it follows light/dark like any shadcn primary element. public/icon.svg is the
 * same mark for favicons and the PWA.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-[62%]" fill="currentColor">
        <rect x="2" y="3.5" width="20" height="3.4" rx="1.7" />
        <rect x="2" y="10.3" width="14.7" height="3.4" rx="1.7" />
        <rect x="2" y="17.1" width="9.4" height="3.4" rx="1.7" />
      </svg>
    </span>
  );
}
