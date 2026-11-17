/**
 * Deterministic grounding audit (spec 8.2 step 2): every number and every tool/skill/certification in an
 * edit must appear in the facts (the master resume: owner decision 2026-11-17, there is no separate facts bank),
 * and `source_fact` must quote it.
 * Free models invent more often (decision 1), so this runs before and alongside the LLM audit.
 */
import { latexToText } from "../coverage.js";

/** Tools, methods and credentials a BA/analyst resume might claim. Matched case-insensitively. */
export const SKILL_LEXICON = [
  "Tableau",
  "Power BI",
  "PowerBI",
  "Looker",
  "Looker Studio",
  "Qlik",
  "QlikView",
  "Qlik Sense",
  "Metabase",
  "Superset",
  "Google Data Studio",
  "SSRS",
  "SSIS",
  "SSAS",
  "Excel",
  "VBA",
  "Power Query",
  "Power Pivot",
  "Google Sheets",
  "SQL",
  "MySQL",
  "PostgreSQL",
  "Postgres",
  "Oracle",
  "SQL Server",
  "T-SQL",
  "PL/SQL",
  "Snowflake",
  "BigQuery",
  "Redshift",
  "Databricks",
  "Spark",
  "PySpark",
  "Hadoop",
  "Hive",
  "Python",
  "Pandas",
  "NumPy",
  "R",
  "SAS",
  "SPSS",
  "Stata",
  "MATLAB",
  "Alteryx",
  "KNIME",
  "dbt",
  "Airflow",
  "ETL",
  "Jira",
  "Confluence",
  "Trello",
  "Asana",
  "Monday.com",
  "Azure DevOps",
  "ServiceNow",
  "Salesforce",
  "HubSpot",
  "SAP",
  "SAP S/4HANA",
  "Oracle EBS",
  "Workday",
  "Dynamics 365",
  "NetSuite",
  "Zoho",
  "Visio",
  "Lucidchart",
  "Draw.io",
  "Miro",
  "Figma",
  "Balsamiq",
  "Axure",
  "BPMN",
  "UML",
  "Six Sigma",
  "Lean",
  "Lean Six Sigma",
  "Agile",
  "Scrum",
  "Kanban",
  "SAFe",
  "Waterfall",
  "ITIL",
  "TOGAF",
  "COBIT",
  "AWS",
  "Azure",
  "GCP",
  "Google Cloud",
  "Docker",
  "Kubernetes",
  "Git",
  "GitHub",
  "Postman",
  "Swagger",
  "REST",
  "SOAP",
  "API",
  "JSON",
  "XML",
  "Selenium",
  "UAT",
  "A/B testing",
  "Google Analytics",
  "GA4",
  "Mixpanel",
  "Amplitude",
  "Segment",
  "Hotjar",
  "Adobe Analytics",
  "Machine Learning",
  "Deep Learning",
  "NLP",
  "TensorFlow",
  "PyTorch",
  "scikit-learn",
  "Statistics",
  "Regression",
  "Forecasting",
  "CBAP",
  "CCBA",
  "ECBA",
  "PMP",
  "PMI-PBA",
  "CSPO",
  "CSM",
  "PSM",
  "PSPO",
  "CAPM",
  "PRINCE2",
  "IIBA",
  "Green Belt",
  "Black Belt",
  "Yellow Belt",
  "CFA",
  "FRM",
  "AWS Certified",
  "Azure Fundamentals",
] as const;

const CREDENTIAL_WORDS =
  /\b(certifi(?:ed|cation|cations|cate)|licen[cs]ed|accredited|diploma|degree)\b/i;
/** Acronyms that are not skill claims on their own. */
const ACRONYM_OK = new Set([
  "I",
  "A",
  "AM",
  "PM",
  "US",
  "UK",
  "EU",
  "IT",
  "HR",
  "OK",
  "Q1",
  "Q2",
  "Q3",
  "Q4",
  "MBA",
  "BE",
  "BSC",
  "MSC",
  "BTECH",
  "MTECH",
]);

/** Comparable plain text: LaTeX stripped, lower-cased, accents and punctuation folded. */
export function normFacts(s: string): string {
  return ` ${latexToText(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[^\p{L}\p{N}+#./%-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasTerm = (normHay: string, term: string) => {
  const t = normFacts(term).trim();
  if (!t) return true;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(t)}(?![\\p{L}\\p{N}+#])`, "u").test(normHay);
};

/** Numbers as written: 25, 3.5, 1,200, 40%, 10x. Years and ranges included (they must be real too). */
export function numbersIn(text: string): string[] {
  const plain = latexToText(text);
  return [...plain.matchAll(/(?<![\p{L}\d.])\d+(?:[.,]\d+)*/gu)].map((m) => m[0].replace(/,/g, ""));
}

/** Numbers in the facts, comma-free, plus spelled-out small numbers mapped to digits. */
function factNumbers(factsNorm: string): Set<string> {
  const set = new Set(
    [...factsNorm.matchAll(/(?<![\p{L}\d.])\d+(?:[.,]\d+)*/gu)].map((m) => m[0].replace(/,/g, "")),
  );
  const words = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
  ];
  words.forEach((w, i) => {
    if (new RegExp(`\\b${w}\\b`).test(factsNorm)) set.add(String(i));
  });
  return set;
}

/** Skill-like terms in `text`: lexicon hits, JD keywords, acronyms and tech-shaped tokens (C++, Node.js). */
export function skillTermsIn(text: string, jdKeywords: string[] = []): string[] {
  const norm = normFacts(text);
  const out = new Set<string>();
  // Posting keywords are hard-checked only when they name a tool, acronym, number or credential
  // ("Tableau certification"). Soft phrases ("stakeholder management") may reword resume text; the
  // fresh-context LLM audit judges those.
  const hard = jdKeywords.filter(
    (k) =>
      CREDENTIAL_WORDS.test(k) ||
      /\b[A-Z]{2,}\b|\d/.test(k) ||
      SKILL_LEXICON.some((t) => hasTerm(normFacts(k), t)),
  );
  for (const term of [...SKILL_LEXICON, ...hard]) if (hasTerm(norm, term)) out.add(term);
  const plain = latexToText(text);
  for (const m of plain.matchAll(/\b[A-Z][A-Z0-9&/+-]{1,9}\b/g))
    if (!ACRONYM_OK.has(m[0]) && !/^\d/.test(m[0])) out.add(m[0]);
  for (const m of plain.matchAll(/\b[A-Za-z]+(?:\+\+|#|\.js|\.NET)\b|\b[a-z]+[A-Z][A-Za-z]+\b/g))
    out.add(m[0]);
  // Drop terms fully contained in a longer matched term ("Power BI" covers "BI").
  const all = [...out];
  return all.filter(
    (t) => !all.some((u) => u !== t && u.length > t.length && normFacts(u).includes(normFacts(t))),
  );
}

/** Whether the facts mention `term` (word-bounded, case/accents folded). */
export function factsHave(facts: FactsIndex, term: string): boolean {
  return hasTerm(facts.norm, term);
}

export interface AuditFinding {
  ok: boolean;
  problems: string[];
}

export interface FactsIndex {
  norm: string;
  numbers: Set<string>;
}

export function indexFacts(masterTex: string): FactsIndex {
  const norm = normFacts(masterTex);
  return { norm, numbers: factNumbers(norm) };
}

/** True when `quote` (or, for long quotes, most of its words in order) appears in the facts. */
export function quoteInFacts(facts: FactsIndex, quote: string): boolean {
  const q = normFacts(quote).trim();
  if (q.length < 4) return false;
  if (facts.norm.includes(` ${q}`) || facts.norm.includes(q)) return true;
  // Tolerate ellipses / small trims: every 5-word window of the quote must appear.
  const words = q.split(" ");
  if (words.length < 6) return false;
  for (let i = 0; i + 5 <= words.length; i += 3) {
    if (!facts.norm.includes(` ${words.slice(i, i + 5).join(" ")} `)) return false;
  }
  return true;
}

/**
 * Check one piece of new text against the facts. `before` is the text it replaces: a term already in
 * the master resume isn't new, but it must still be in the facts (the master is part of the facts).
 */
export function auditText(
  facts: FactsIndex,
  text: string,
  opts: { jdKeywords?: string[]; sourceFact?: string; requireSource?: boolean } = {},
): AuditFinding {
  const problems: string[] = [];
  for (const n of numbersIn(text))
    if (!facts.numbers.has(n)) problems.push(`number "${n}" is not in your resume`);
  for (const t of skillTermsIn(text, opts.jdKeywords))
    if (!hasTerm(facts.norm, t)) problems.push(`"${t}" is not in your resume`);
  const cred = latexToText(text).match(CREDENTIAL_WORDS);
  if (cred && !facts.norm.includes(cred[1]!.toLowerCase().slice(0, 6)))
    problems.push(`claims a ${cred[1]!.toLowerCase()} that your resume doesn't mention`);
  if (opts.requireSource) {
    if (!opts.sourceFact?.trim()) problems.push("no source_fact given");
    else if (!quoteInFacts(facts, opts.sourceFact))
      problems.push("source_fact is not a quote from your resume");
  }
  return { ok: problems.length === 0, problems: [...new Set(problems)] };
}
