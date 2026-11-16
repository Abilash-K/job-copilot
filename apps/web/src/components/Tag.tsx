import type { ReactNode } from "react";

/** Figma kit: Tag (24px, 12px radius; Default = highlight-lightest, Focus = highlight). */
const tone = {
  default: "bg-highlight-lightest text-highlight",
  focus: "bg-highlight text-white",
  neutral: "bg-surface text-ink-3 border border-line-2",
  warn: "bg-[#fff4e4] text-[#a35a00]",
  danger: "bg-[#ffe2e5] text-error-dark",
  success: "bg-[#e7f4e8] text-[#298267]",
};
export function Tag({
  children,
  variant = "default",
  title,
}: {
  children: ReactNode;
  variant?: keyof typeof tone;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-kit px-2 text-[10px] font-semibold uppercase tracking-[0.5px] whitespace-nowrap ${tone[variant]}`}
    >
      {children}
    </span>
  );
}
