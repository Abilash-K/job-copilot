import type { ReactNode } from "react";
import type { VariantProps } from "class-variance-authority";
import { Link as RouterLink } from "react-router-dom";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";

/** A real link (role="link") styled as a shadcn Button: navigation stays navigation. */
export function LinkButton({
  href,
  external = false,
  children,
  startContent,
  endContent,
  className,
  variant,
  size,
  "aria-label": ariaLabel,
}: VariantProps<typeof buttonVariants> & {
  href: string;
  external?: boolean;
  children?: ReactNode;
  startContent?: ReactNode;
  endContent?: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  const cls = cn(buttonVariants({ variant, size }), className);
  const content = (
    <>
      {startContent}
      {children}
      {endContent}
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls} aria-label={ariaLabel}>
      {content}
    </a>
  ) : (
    <RouterLink to={href} className={cls} aria-label={ariaLabel}>
      {content}
    </RouterLink>
  );
}
