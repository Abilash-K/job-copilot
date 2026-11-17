/**
 * ATS text-layer check (spec 8.4 step 3; port of ai-job-search tools/verify_pdf.py, MIT).
 * Runs on the text `pdftotext` extracts, which is what an ATS parser sees.
 */
import { latexToText } from "../coverage.js";

export interface Contact {
  name: string;
  email: string | null;
  phone: string | null;
}

export interface AtsReport {
  ok: boolean;
  problems: string[];
  warnings: string[];
  chars: number;
}

/** Name, email and phone from the master resume header (`\name{}` + `\address{}` lines). */
export function contactFromTex(tex: string, name: string): Contact {
  const head = latexToText(tex.split(/\\begin\{document\}/)[0] ?? tex) + " " + latexToText(tex);
  const email = head.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] ?? null;
  const phone = head.match(/\+?\d[\d\s().-]{7,}\d/)?.[0]?.trim() ?? null;
  return { name: latexToText(name), email, phone };
}

const LIGATURES = /[\uFB00-\uFB06]/g;
// eslint-disable-next-line no-control-regex -- control characters are exactly what we look for
const GARBLED = /\uFFFD|[\uE000-\uF8FF]|\(cid:\d+\)|[\x00-\x08\x0B\x0E-\x1F]/g;
/** A year joined to a Unicode dash (Workday drops these dates; verify_pdf.py --ascii-dates). */
const UNICODE_DATE_RANGE =
  /\b(?:19|20)\d{2}\s*[\u2010-\u2015\u2212]|[\u2010-\u2015\u2212]\s*(?:(?:19|20)\d{2}|present|current|now)\b/gi;

const fold = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");

/** Section headings in document order (`\begin{rSection}{Experience}`), for the reading-order check. */
export function sectionHeadings(tex: string): string[] {
  return [...tex.matchAll(/\\begin\{rSection\}\{([^}]*)\}/g)]
    .map((m) => latexToText(m[1]!))
    .filter(Boolean);
}

export function checkAts(text: string, contact: Contact, headings: string[] = []): AtsReport {
  const problems: string[] = [];
  const warnings: string[] = [];
  const t = fold(text);
  if (t.replace(/\s/g, "").length < 200)
    problems.push("Almost no extractable text: an ATS would see an empty resume");

  if (contact.name && !t.includes(fold(contact.name)))
    problems.push(`Name "${contact.name}" is missing from the text layer`);
  if (contact.email && !t.includes(fold(contact.email)))
    problems.push(`Email ${contact.email} is missing from the text layer`);
  if (contact.phone) {
    const digits = contact.phone.replace(/\D/g, "").slice(-10);
    if (!text.replace(/\D/g, "").includes(digits))
      problems.push(`Phone ${contact.phone} is missing from the text layer`);
  }

  const lig = [...new Set(text.match(LIGATURES) ?? [])];
  if (lig.length)
    problems.push(
      `Ligature glyphs in the text layer (${lig.map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`).join(", ")}): ATS keyword matching breaks on them`,
    );
  const bad = text.match(GARBLED);
  if (bad?.length) problems.push(`${bad.length} garbled/unmapped character(s) in the text layer`);

  // Reading order: the name comes first, then the sections in the order the .tex declares them.
  let last = -1;
  const nameAt = contact.name ? t.indexOf(fold(contact.name)) : 0;
  for (const h of headings) {
    const at = t.indexOf(fold(h), Math.max(0, last));
    if (at < 0) {
      if (!t.includes(fold(h))) warnings.push(`Section "${h}" not found in the text layer`);
      else problems.push(`Section "${h}" appears out of order in the text layer`);
      continue;
    }
    if (nameAt > at)
      problems.push("The name appears after the first section: reading order is off");
    last = at;
  }

  const dates = text.match(UNICODE_DATE_RANGE);
  if (dates?.length)
    warnings.push(
      `${dates.length} date range(s) use a Unicode dash; some ATS imports drop them (use "-" or "to")`,
    );
  return { ok: problems.length === 0, problems, warnings, chars: text.length };
}
