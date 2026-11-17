/**
 * File names for generated documents: "FirstName_LastName_Resume.pdf" and
 * "FirstName_LastName_Cover_Letter.pdf" (owner's rule). Only PDFs are produced.
 */
export type DocKind = "cv" | "cover_letter";

const ascii = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9-]+/g, "");

/** "Aishwarya Ramakrishnan" → "Aishwarya_Ramakrishnan"; first + last word only; "" when unknown. */
export function personSlug(fullName: string | null | undefined): string {
  const words = (fullName ?? "").trim().split(/\s+/).map(ascii).filter(Boolean);
  if (!words.length) return "";
  const pick = words.length === 1 ? words : [words[0]!, words[words.length - 1]!];
  return pick.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("_");
}

export function docFileName(fullName: string | null | undefined, kind: DocKind): string {
  const who = personSlug(fullName);
  const what = kind === "cv" ? "Resume" : "Cover_Letter";
  return `${who ? `${who}_` : ""}${what}.pdf`;
}
