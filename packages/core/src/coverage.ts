/** Deterministic ATS-style keyword coverage (spec section 7 step 4). */

/** Rough LaTeX → plain text: drop comments, commands' names (keep their arguments), braces and escapes. */
export function latexToText(tex: string): string {
  return tex
    .replace(/(?<!\\)%.*$/gm, "")
    .replace(/\\(?:begin|end)\{[^}]*\}/g, " ")
    .replace(/\\(?:href)\{[^}]*\}/g, " ")
    .replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, " ")
    .replace(/\\([&%$#_{}])/g, "$1")
    .replace(/[{}~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}+#.]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Fraction (0–1) of keywords present in the resume text, plus which ones matched / are missing. */
export function keywordCoverage(keywords: string[], resumeText: string) {
  const hay = ` ${normal(resumeText)} `;
  const uniq = [...new Set(keywords.map((k) => k.trim()).filter(Boolean))];
  const present: string[] = [];
  const missing: string[] = [];
  for (const k of uniq) {
    const n = normal(k);
    if (n && hay.includes(` ${n} `)) present.push(k);
    else missing.push(k);
  }
  return { coverage: uniq.length ? present.length / uniq.length : 0, present, missing };
}
