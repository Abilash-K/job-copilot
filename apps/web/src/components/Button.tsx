import type { ButtonHTMLAttributes } from "react";

/** Figma kit: Button Primary / Secondary / Terciary (Action M, 12px radius). Height 44px for touch (spec 9.1). */
type Variant = "primary" | "secondary" | "tertiary";
const styles: Record<Variant, string> = {
  primary: "bg-highlight text-white hover:brightness-110 active:brightness-95",
  secondary: "border-[1.5px] border-highlight text-highlight hover:bg-highlight-lightest",
  tertiary: "text-highlight rounded-[8px] hover:bg-highlight-lightest",
};

export function Button({
  variant = "primary",
  block = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; block?: boolean }) {
  return (
    <button
      {...props}
      className={`inline-flex min-h-11 items-center justify-center gap-2 overflow-clip rounded-kit px-4 py-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight ${styles[variant]} ${block ? "w-full" : ""} ${className}`}
    />
  );
}
