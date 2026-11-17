/**
 * Deterministic pre-filter (spec section 7 step 2 + section 14 decision 5). No LLM cost.
 * Every skip records the rule that caught it so the "Filtered out" tab can explain and restore.
 */
import { normaliseCompany } from "./dedupe.js";
import { FiltersSchema, type Filters } from "./filters.js";

export { FiltersSchema, type Filters };

export const DEFAULT_FILTERS: Filters = FiltersSchema.parse({});

export interface PrefilterJob {
  title: string;
  company?: string | null;
  location?: string | null;
  workMode?: string | null;
  description?: string | null;
}

export type PrefilterResult = { pass: true } | { pass: false; rule: string; reason: string };

const word = (w: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
    "iu",
  );

/** Largest "N years" requirement stated in the text, e.g. "3+ years", "5-7 yrs" (→ lower bound 5). */
export function yearsRequired(text: string | null | undefined): number | null {
  let max: number | null = null;
  for (const m of String(text ?? "").matchAll(
    /(\d{1,2})\s*(?:\+|-\s*\d{1,2}|to\s*\d{1,2})?\s*\+?\s*(?:years|yrs|year)\b/gi,
  )) {
    const n = Number(m[1]);
    if (n <= 30) max = Math.max(max ?? 0, n);
  }
  return max;
}

export function keywordOverlap(skills: string[], description: string | null | undefined): number {
  if (!skills.length) return 1; // no skill list configured → don't filter on it
  const d = String(description ?? "");
  return skills.filter((s) => word(s).test(d)).length / skills.length;
}

export function prefilter(job: PrefilterJob, f: Filters = DEFAULT_FILTERS): PrefilterResult {
  const company = normaliseCompany(job.company);
  for (const b of f.companyBlocklist) {
    const names = [b.name, ...b.aliases].map(normaliseCompany).filter(Boolean);
    if (company && names.includes(company)) {
      return {
        pass: false,
        rule: "company_blocklist",
        reason: `Company "${job.company}" is on your blocklist (${b.name})`,
      };
    }
  }
  for (const w of f.titleExclude) {
    if (word(w).test(job.title))
      return { pass: false, rule: "title_exclude", reason: `Title contains excluded word "${w}"` };
  }
  if (f.titleRequired.length && !f.titleRequired.some((w) => word(w).test(job.title))) {
    return {
      pass: false,
      rule: "title_required",
      reason: `Title has none of: ${f.titleRequired.join(", ")}`,
    };
  }
  const years = yearsRequired(job.description);
  if (years !== null && years > f.maxYearsRequired) {
    return {
      pass: false,
      rule: "max_years",
      reason: `Asks for ${years}+ years (your max is ${f.maxYearsRequired})`,
    };
  }
  const where = `${job.location ?? ""} ${job.workMode ?? ""}`;
  if (where.trim() && f.locations.length && !f.locations.some((l) => word(l).test(where))) {
    return {
      pass: false,
      rule: "location",
      reason: `Location "${job.location}" is not in ${f.locations.join(", ")}`,
    };
  }
  const overlap = keywordOverlap(f.skills, job.description);
  if (job.description && overlap < f.minKeywordOverlap) {
    return {
      pass: false,
      rule: "keyword_overlap",
      reason: `Only ${Math.round(overlap * 100)}% of your skills appear (min ${Math.round(f.minKeywordOverlap * 100)}%)`,
    };
  }
  return { pass: true };
}
