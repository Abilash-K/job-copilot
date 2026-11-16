import type { CSSProperties } from "react";

/** Icons exported from the Figma kit (public/icons). */
export type IconName =
  | "add"
  | "apple"
  | "arrow-down"
  | "arrow-left"
  | "arrow-right"
  | "arrow-up"
  | "camera"
  | "categories"
  | "chat"
  | "check"
  | "close"
  | "create"
  | "delete"
  | "edit"
  | "energy"
  | "explore"
  | "eye-invisible"
  | "eye-visible"
  | "facebook"
  | "filter"
  | "google"
  | "hamburger-menu"
  | "heart-filled"
  | "heart-outlined"
  | "image"
  | "inbox"
  | "info"
  | "linkedin"
  | "minus"
  | "placeholder"
  | "play"
  | "profile"
  | "search"
  | "send"
  | "settings"
  | "shopping-bag-filled"
  | "shopping-bag-outlined"
  | "sort"
  | "star-filled"
  | "star-outlined"
  | "store"
  | "success"
  | "warning";

export function Icon({
  name,
  size = 20,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, "--icon": `url(/icons/${name}.svg)` } as CSSProperties;
  return <span aria-hidden className={`kit-icon ${className}`} style={style} />;
}
