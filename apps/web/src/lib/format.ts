export function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));
}
export function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  return Math.ceil((Date.parse(`${iso.slice(0, 10)}T23:59:59`) - Date.now()) / 86_400_000);
}
export const ago = (iso: string | null | undefined) => {
  const d = daysSince(iso);
  return d === null ? "" : d === 0 ? "today" : d === 1 ? "1 day ago" : `${d} days ago`;
};
const localIsoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayIso = () => localIsoDate(new Date());
export const plusDaysIso = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return localIsoDate(d);
};
export const SOURCE_LABEL: Record<string, string> = {
  manual: "Manual",
  linkedin: "LinkedIn",
  "apify-linkedin": "LinkedIn",
  watchlist: "Careers page",
  adzuna: "Adzuna",
  freehire: "freehire",
  "apify-naukri": "Naukri",
  naukri: "Naukri",
  "apify-indeed": "Indeed",
  indeed: "Indeed",
  "apify-wellfound": "Wellfound",
  wellfound: "Wellfound",
};
/** Display name for a source id; unknown ids are title-cased instead of shown raw. */
export const sourceLabel = (s: string) =>
  SOURCE_LABEL[s] ??
  s
    .replace(/^apify-/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
