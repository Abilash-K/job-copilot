import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { button, type ButtonVariantProps } from "@heroui/react";

/**
 * A real link (role="link") styled as a HeroUI Button. HeroUI's `<Button as={Link}>` gives the
 * element role="button", which is wrong for navigation.
 */
export function LinkButton({
  href,
  external = false,
  children,
  startContent,
  endContent,
  className,
  "aria-label": ariaLabel,
  ...variants
}: ButtonVariantProps & {
  href: string;
  external?: boolean;
  children?: ReactNode;
  startContent?: ReactNode;
  endContent?: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  const cls = button({ ...variants, className });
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
