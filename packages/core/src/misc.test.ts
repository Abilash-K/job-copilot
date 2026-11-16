import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { prefilter, yearsRequired, DEFAULT_FILTERS } from "./prefilter.js";
import { keywordCoverage, latexToText } from "./coverage.js";
import { validateZones } from "./resumeZones.js";
import { extractPosting } from "./posting.js";
import { TriageSchema, verdictFor } from "./triage.js";
import { SCORE_RUBRIC } from "./generated/prompts.js";

describe("prefilter", () => {
  it("parses years", () => {
    expect(yearsRequired("3+ years of experience")).toBe(3);
    expect(yearsRequired("5-7 yrs in BA")).toBe(5);
    expect(yearsRequired("no requirement")).toBeNull();
  });
  it("applies rules with reasons", () => {
    expect(
      prefilter({ title: "Business Analyst", location: "Chennai", description: "2 years" }),
    ).toEqual({ pass: true });
    expect(prefilter({ title: "Senior Business Analyst", location: "Chennai" })).toMatchObject({
      pass: false,
      rule: "title_exclude",
    });
    expect(
      prefilter({ title: "Business Analyst", location: "Chennai", description: "6+ years" }),
    ).toMatchObject({ pass: false, rule: "max_years" });
    expect(prefilter({ title: "Business Analyst", location: "Berlin, Germany" })).toMatchObject({
      pass: false,
      rule: "location",
    });
    expect(
      prefilter(
        { title: "Business Analyst", company: "TCS", location: "Chennai" },
        {
          ...DEFAULT_FILTERS,
          companyBlocklist: [{ name: "Tata Consultancy Services", aliases: ["TCS"] }],
        },
      ),
    ).toMatchObject({ pass: false, rule: "company_blocklist" });
  });
});

describe("coverage", () => {
  it("measures keywords present in LaTeX resume text", () => {
    const text = latexToText(
      "\\section{Skills} SQL, Power BI, \\textbf{JIRA} % Tableau (comment)\n",
    );
    expect(text).not.toContain("Tableau");
    const r = keywordCoverage(["SQL", "Power BI", "Jira", "Tableau"], text);
    expect(r.coverage).toBe(0.75);
    expect(r.missing).toEqual(["Tableau"]);
  });
});

describe("resume zones", () => {
  it("validates markers", () => {
    const ok = validateZones(
      "\\documentclass{x}\n% <EDIT:summary>\nhi\n% </EDIT:summary>\n% <EDIT:skills>\n% </EDIT:skills>",
    );
    expect(ok.ok).toBe(true);
    expect(ok.warnings).toContain('Missing zone "amazon_bullets"');
    const bad = validateZones("% <EDIT:a>\n% <EDIT:b>\n% </EDIT:a>");
    expect(bad.ok).toBe(false);
  });
});

describe("posting extraction", () => {
  it("reads schema.org JobPosting", () => {
    const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"JobPosting","title":"Product Analyst","hiringOrganization":{"@type":"Organization","name":"Zoho"},"jobLocation":{"address":{"addressLocality":"Chennai","addressRegion":"TN","addressCountry":"IN"}},"datePosted":"2026-11-10T08:00:00Z","validThrough":"2026-12-01","employmentType":"FULL_TIME","description":"&lt;p&gt;Analyse product metrics&lt;/p&gt;"}]}</script></head></html>`;
    expect(extractPosting(html)).toMatchObject({
      title: "Product Analyst",
      company: "Zoho",
      location: "Chennai, TN, IN",
      postedAt: "2026-11-10",
      deadline: "2026-12-01",
      descriptionHtml: "<p>Analyse product metrics</p>",
      via: "json-ld",
    });
  });
});

describe("triage schema", () => {
  it("coerces sloppy model output", () => {
    const t = TriageSchema.parse({
      eligibility_gate: "pass",
      language_gate: "Pass ",
      location: "PASS",
      scores: { technical: "78", experience: 64.6, behavioral: 60, career: 80 },
      deadline: "soon",
    });
    expect(t.scores.technical).toBe(78);
    expect(t.scores.experience).toBe(65);
    expect(t.deadline).toBeNull();
    expect(verdictFor(74)).toBe("Good Fit");
  });
  it("generated rubric is in sync with prompts/score.md", () => {
    const md = readFileSync(new URL("../../../prompts/score.md", import.meta.url), "utf8")
      .replace(/<!--[\s\S]*?-->\s*/g, "")
      .trim();
    expect(SCORE_RUBRIC).toBe(md);
  });
});

import { parseSettings } from "./settings.js";
describe("settings", () => {
  it("defaults and tolerates bad stored values", () => {
    const s = parseSettings(null);
    expect(s.queries).toHaveLength(4);
    expect(s.sources.apify.monthlyBudgetUsd).toBe(4.5);
    expect(s.sources.linkedin.maxRunsPerDay).toBe(2);
    const t = parseSettings({ dailyLlmRequests: "lots", queries: ["business analyst"] });
    expect(t.dailyLlmRequests).toBe(45);
    expect(t.queries).toEqual(["business analyst"]);
  });
});
