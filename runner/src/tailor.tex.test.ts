/**
 * Phase 3 acceptance with the REAL LaTeX + Poppler toolchain: 5 test jobs each produce a 1-page CV and
 * cover letter from the .tex alone, every edit carries a source_fact, and the Tableau-certification job shows it as a gap.
 * The LLM is scripted (deterministic). Skipped when neither latexmk nor tectonic is installed.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tailorJob, type LlmLike } from "@jc/core";
import { createLatexCompiler, TEMPLATES_DIR } from "./latex.js";

const has = (cmd: string) => {
  try {
    execFileSync("which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
const engine = has("latexmk") ? "latexmk" : has("tectonic") ? "tectonic" : null;
const ready = engine !== null && has("pdfinfo") && has("pdftotext");

const MASTER = readFileSync(`${TEMPLATES_DIR}resume/example/master.tex`, "utf8");
const COVER = readFileSync(`${TEMPLATES_DIR}cover/cover.tex`, "utf8");

const JOBS = [
  [
    "Business Analyst",
    "Acme",
    "SQL, stakeholder workshops and process mapping.",
    ["SQL", "process mapping"],
  ],
  [
    "Product Analyst",
    "Globex",
    "Power BI dashboards, metrics and user stories.",
    ["Power BI", "user stories"],
  ],
  [
    "Operations Analyst",
    "Initech",
    "Excel automation, reconciliation and reporting.",
    ["Excel", "reconciliation"],
  ],
  [
    "Business Systems Analyst",
    "Umbrella",
    "Requirements gathering, UAT and Jira.",
    ["UAT", "Jira"],
  ],
  [
    "BI Analyst",
    "Hooli",
    "Tableau certification required. SQL and dashboards.",
    ["Tableau certification", "SQL"],
  ],
] as const;

function scriptedLlm(): LlmLike {
  return {
    async chatJson(_task, messages, schema) {
      const sys = messages[0]!.content;
      const user = messages[1]?.content ?? "";
      let out: unknown;
      if (sys.startsWith("You tailor")) {
        const tableau = user.includes("Tableau certification");
        out = {
          edits: [
            {
              zone: "summary",
              old: "Comfortable with SQL, Excel and stakeholder workshops.",
              new: "Comfortable with SQL, Power BI, Excel, user stories and stakeholder workshops.",
              reason: "posting terms",
              source_fact: "Analysis & SQL, Excel, Power BI, Python (basic)",
            },
            {
              zone: "amazon_bullets",
              old: "\\item Automated an Excel reconciliation that saved the team 6 hours a week.",
              new: "\\item Ran UAT sessions with warehouse leads before the dashboard launch.",
              reason: "UAT",
              source_fact: "Ran UAT sessions with warehouse leads before the dashboard launch.",
            },
            ...(tableau
              ? [
                  {
                    zone: "skills",
                    old: "Tools & Jira, Confluence, Visio \\\\",
                    new: "Tools & Jira, Confluence, Visio, Tableau (certified) \\\\",
                    reason: "required",
                    source_fact: "Analysis & SQL, Excel, Power BI, Python (basic)",
                  },
                ]
              : []),
          ],
          gaps: [],
        };
      } else if (sys.startsWith("You are a hiring-manager")) {
        out = { missed: [], weak: [], order: [], gaps: [] };
      } else if (sys.startsWith("You are a strict fact-checker")) {
        const ids = [...messages[1]!.content.matchAll(/^\[([^\]]+)\]/gm)].map((m) => m[1]!);
        out = { results: ids.map((id) => ({ id, verdict: "GROUNDED", reason: "ok" })) };
      } else if (sys.startsWith("Write a cover letter")) {
        const p = (s: string) =>
          `${s} ${"I map processes, write user stories and build SQL reports for operations teams".repeat(1)}.`;
        out = {
          salutation: "Dear Hiring Manager,",
          paragraphs: [
            p("I would like to join your team as an analyst."),
            p(
              "At Amazon I built weekly SQL reports on delivery exceptions for 14 fulfilment centres.",
            ),
            p("I also automated an Excel reconciliation that saved the team 6 hours a week."),
            p("I am based in Chennai and available to start."),
          ],
          closing: "Sincerely,",
        };
      } else {
        out = {
          eligibility_gate: "PASS",
          language_gate: "PASS",
          location: "PASS",
          scores: { technical: 70, experience: 60, behavioral: 70, career: 70 },
          strengths: [],
          gaps: [],
          keywords: [],
          one_line_reason: "ok",
        };
      }
      return { data: schema.parse(out), model: "scripted:free" };
    },
  };
}

describe.skipIf(!ready)(`tailoring with real LaTeX (${engine ?? "none"})`, () => {
  const compiler = createLatexCompiler({ engine: engine ?? undefined });
  it.each(JOBS.map((j, i) => [i + 1, ...j] as const))(
    "job %i (%s at %s) → 1-page CV and cover letter",
    async (_i, title, company, description, keywords) => {
      const r = await tailorJob(
        {
          job: {
            id: `job-${_i}`,
            title,
            company,
            location: "Chennai",
            description: `${description} `.repeat(4),
          },
          masterTex: MASTER,
          coverTemplate: COVER,
          triage: { keywords: [...keywords], overall: 60 },
        },
        { llm: scriptedLlm(), compiler },
      );
      expect(r.cv!.pages).toBe(1);
      expect(r.cover.pages).toBe(1);
      expect(r.cv!.ats.problems).toEqual([]);
      expect(r.cv!.edits.length).toBeGreaterThan(0);
      for (const e of r.cv!.edits) expect(e.source_fact.trim()).not.toBe("");
      expect(r.before.coverage).not.toBeNull();
      expect(r.after.coverage).not.toBeNull();
      if (keywords.includes("Tableau certification" as never)) {
        expect(r.cv!.text).not.toMatch(/Tableau/);
        expect(r.gaps.map((g) => g.text).join(" ")).toMatch(/Tableau/);
      }
    },
    240_000,
  );
});
