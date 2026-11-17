import { useEffect, useState } from "react";

/** True while the media query matches (re-renders on change). */
export function useMediaQuery(query: string): boolean {
  const get = () => (typeof window !== "undefined" ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

/** Tailwind `md` breakpoint: icon rail + top action bar above it, bottom bars below it. */
export const useIsDesktop = () => useMediaQuery("(min-width: 768px)");
