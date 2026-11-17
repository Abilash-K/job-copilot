import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { LlmLike } from "../pipeline.js";
import {
  applyZoneEdits,
  auditText,
  checkAts,
  contactFromTex,
  extractZones,
  indexFacts,
  lockedSkeleton,
  renderCover,
  resumeHeader,
  sanitizeNew,
  tailorJob,
  TailorError,
  type Compiler,
} from "./index.js";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const MASTER = readFileSync(`${root}templates/resume/example/master.tex`, "utf8");
const COVER = readFileSync(`${root}templates/cover/cover.tex`, "utf8");
const facts = indexFacts(MASTER);

describe("zones", () => {
  it("finds the four zones of the example", () => {
    expect(extractZones(MASTER).map((z) => z.name)).toEqual([
      "summary",
      "amazon_bullets",
      "intern_bullets",
      "skills",
    ]);
  });

  it("applies edits inside zones only and never changes locked text", () => {
    const r = applyZoneEdits(MASTER, [
      {
        zone: "amazon_bullets",
        old: "\\item Automated an Excel reconciliation that saved the team 6 hours a week.",
        new: "\\item Automated an Excel reconciliation, saving 6 hours a week & cutting errors.",
        reason: "",
        source_fact: "",
      },
      { zone: "education", old: "Anna University", new: "IIT Madras", reason: "", source_fact: "" },
      { zone: "summary", old: "not there", new: "x", reason: "", source_fact: "" },
      {
        zone: "skills",
        old: "Tools & Jira",
        new: "Tools \\input{/etc/passwd} & Jira",
        reason: "",
        source_fact: "",
      },
    ]);
    expect(r.applied).toHaveLength(1);
    expect(r.applied[0]!.new).toContain("\\& cutting"); // bare & escaped in a bullet
    expect(r.rejected.map((x) => x.why)).toEqual([
      expect.stringContaining("does not exist"),
      expect.stringContaining("not found"),
      expect.stringContaining("not allowed"),
    ]);
    expect(lockedSkeleton(r.tex)).toBe(lockedSkeleton(MASTER));
    expect(r.tex).toContain("Anna University");
  });

  it("keeps tabular & in the skills zone", () => {
    const r = sanitizeNew("Tools & Jira, Confluence \\\\", "Tools & Jira, Confluence, Visio \\\\");
    expect(r).toEqual({ ok: true, value: "Tools & Jira, Confluence \\\\" });
  });

  it("reads the header for the cover letter", () => {
    const h = resumeHeader(MASTER);
    expect(h.name).toBe("Priya Raman");
    expect(h.addresses).toHaveLength(2);
    const tex = renderCover(COVER, {
      header: h,
      company: "Acme & Co",
      date: new Date("2026-11-17T06:00:00Z"),
      salutation: "Dear Hiring Manager,",
      paragraphs: ["I cut 3 hand-offs at 100% accuracy.", "Second."],
      closing: "Sincerely,",
    });
    expect(tex).toContain("Acme \\& Co");
    expect(tex).toContain("100\\% accuracy");
    expect(tex).toContain("17 November 2026");
    expect(tex).not.toContain("[[");
  });
});

describe("grounding", () => {
  it("flags a skill and a credential that the facts don't have", () => {
    const r = auditText(facts, "Tableau certification holder building dashboards", {
      jdKeywords: ["Tableau certification"],
    });
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Tableau/);
  });
  it("flags invented numbers and accepts real ones", () => {
    expect(auditText(facts, "saved 6 hours a week across 14 centres").ok).toBe(true);
    expect(auditText(facts, "saved 30% of effort").problems).toContain(
      'number "30" is not in your resume',
    );
  });
  it("requires source_fact to quote the facts", () => {
    const ok = auditText(facts, "Built Power BI dashboards", {
      requireSource: true,
      sourceFact: "Built a Power BI dashboard tracking carrier on-time performance",
    });
    expect(ok.ok).toBe(true);
    const bad = auditText(facts, "Built Power BI dashboards", {
      requireSource: true,
      sourceFact: "Led the analytics guild for the whole company",
    });
    expect(bad.problems).toContain("source_fact is not a quote from your resume");
  });
});

describe("ats", () => {
  const contact = contactFromTex(MASTER, "Priya Raman");
  const good = `PRIYA RAMAN\nChennai ⋄ +91 98765 43210 ⋄ priya.raman@example.com\nSUMMARY\n${"words ".repeat(60)}\nEXPERIENCE\nAmazon\nEDUCATION\nSKILLS`;
  it("passes a clean text layer", () => {
    const r = checkAts(good, contact, ["Summary", "Experience", "Education", "Skills"]);
    expect(r.problems).toEqual([]);
  });
  it("catches missing contact details, ligatures and bad order", () => {
    const r = checkAts(
      good.replace("priya.raman@example.com", "").replace("words", "ef\uFB01cient"),
      contact,
      ["Experience", "Summary"],
    );
    expect(r.problems.join("\n")).toMatch(/Email/);
    expect(r.problems.join("\n")).toMatch(/Ligature/);
    expect(r.problems.join("\n")).toMatch(/out of order/);
  });
});

// ---------------------------------------------------------------- end-to-end with fakes

const JOB = {
  id: "job-1",
  title: "Business Analyst",
  company: "Acme",
  location: "Chennai",
  description:
    "We need a Business Analyst with SQL, Power BI and stakeholder management. Tableau certification required. Run UAT with business users.",
};

function fakeLlm(opts: { auditUngrounded?: string[] } = {}): LlmLike & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async chatJson(task, messages, schema) {
      const sys = messages[0]!.content;
      const last = messages[messages.length - 1]!.content;
      let out: unknown;
      if (sys.startsWith("You tailor") && last.includes("must be exactly 1")) {
        calls.push("trim");
        out = {
          edits: [
            {
              zone: "intern_bullets",
              old: "\\item Documented as-is and to-be workflows for the billing team in Visio.",
              new: "",
              reason: "least relevant",
              source_fact: "",
            },
          ],
        };
      } else if (sys.startsWith("You tailor")) {
        calls.push(messages.length > 2 ? "revise" : "draft");
        out = {
          edits: [
            {
              zone: "summary",
              old: "Comfortable with SQL, Excel and stakeholder workshops.",
              new: "Comfortable with SQL, Power BI, Excel and stakeholder management through workshops.",
              reason: "posting asks for stakeholder management",
              source_fact: "Comfortable with SQL, Excel and stakeholder workshops.",
            },
            {
              zone: "amazon_bullets",
              old: "\\item Automated an Excel reconciliation that saved the team 6 hours a week.",
              new: "\\item Ran UAT sessions with warehouse leads before the dashboard launch.",
              reason: "posting asks for UAT",
              source_fact: "Ran UAT sessions with warehouse leads before the dashboard launch.",
            },
            {
              zone: "skills",
              old: "Tools & Jira, Confluence, Visio \\\\",
              new: "Tools & Jira, Confluence, Visio, Tableau (certified) \\\\",
              reason: "posting requires Tableau certification",
              source_fact: "Analysis & SQL, Excel, Power BI, Python (basic)",
            },
          ],
          gaps: [],
        };
      } else if (sys.startsWith("You are a hiring-manager")) {
        calls.push("review");
        out = { missed: [], weak: [], order: [], gaps: ["Tableau certification"] };
      } else if (sys.startsWith("You are a strict fact-checker")) {
        calls.push("audit");
        const ids = [...last.matchAll(/^\[([^\]]+)\]/gm)].map((m) => m[1]!);
        out = {
          results: ids.map((id) => ({
            id,
            verdict: opts.auditUngrounded?.includes(id) ? "UNGROUNDED" : "GROUNDED",
            reason: "ok",
          })),
        };
      } else if (sys.startsWith("Write a cover letter")) {
        calls.push("cover");
        out = {
          salutation: "Dear Hiring Manager,",
          paragraphs: [
            "Acme is hiring a Business Analyst to work with SQL and Power BI, and that is the work I do every week at Amazon. " +
              "word ".repeat(60).trim() +
              ".",
            "At Amazon I built weekly SQL reports on delivery exceptions for 14 fulfilment centres. " +
              "word ".repeat(60).trim() +
              ".",
            "I also hold a Tableau certification and led a team of 40 analysts.",
            "I am based in Chennai and can start soon. " + "word ".repeat(50).trim() + ".",
          ],
          closing: "Sincerely,",
          claims: [],
        };
      } else {
        calls.push(task);
        out = {
          eligibility_gate: "PASS",
          language_gate: "PASS",
          location: "PASS",
          scores: { technical: 70, experience: 65, behavioral: 70, career: 75 },
          strengths: [],
          gaps: ["Tableau"],
          keywords: [],
          one_line_reason: "ok",
        };
      }
      const parsed = schema.parse(out);
      return { data: parsed, model: "fake:free" };
    },
  };
}

function fakeCompiler(pagesSequence: number[] = []): Compiler & { calls: number } {
  const c = {
    calls: 0,
    async compile(tex: string, name: "cv" | "cover") {
      c.calls++;
      const pages = name === "cv" ? (pagesSequence.shift() ?? 1) : 1;
      const text =
        name === "cv"
          ? `PRIYA RAMAN\n+91 98765 43210 priya.raman@example.com\n${tex.replace(/\\[a-zA-Z]+/g, " ")}`
          : tex;
      return { pdf: new Uint8Array([37, 80, 68, 70]), pages, text };
    },
  };
  return c;
}

const input = {
  job: JOB,
  masterTex: MASTER,
  coverTemplate: COVER,
  triage: {
    keywords: ["SQL", "stakeholder management", "Tableau certification", "Kanban"],
    overall: 62,
  },
  today: new Date("2026-11-17T06:00:00Z"),
};

describe("tailorJob", () => {
  it("drops the ungrounded Tableau edit, lists it as a gap and keeps grounded edits", async () => {
    const llm = fakeLlm();
    const r = await tailorJob(input, { llm, compiler: fakeCompiler() });
    expect(r.cv!.tex).not.toMatch(/Tableau/);
    expect(r.cv!.dropped.some((d) => d.new.includes("Tableau"))).toBe(true);
    expect(r.gaps.some((g) => /Tableau/.test(g.text))).toBe(true);
    expect(r.cv!.edits.length).toBe(2);
    for (const e of r.cv!.edits) expect(e.source_fact.trim().length).toBeGreaterThan(5);
    expect(r.cv!.tex).toContain("Power BI, Excel and stakeholder management");
    expect(lockedSkeleton(r.cv!.tex)).toBe(lockedSkeleton(MASTER));
    // before → after coverage is computed from the triage keywords
    expect(r.before.coverage).toBeCloseTo(1 / 4);
    expect(r.after.coverage).toBeCloseTo(2 / 4);
    expect(r.after.overall).toBeGreaterThan(0);
    expect(r.postScore?.kind).toBe("post_tailor");
    expect(llm.calls).toEqual([
      "draft",
      "review",
      "revise",
      "cover",
      "audit",
      "cover",
      "audit",
      "triage",
    ]);
  });

  it("removes ungrounded cover-letter sentences that survive the revision", async () => {
    const r = await tailorJob(input, { llm: fakeLlm(), compiler: fakeCompiler() });
    expect(r.cover.bodyText).not.toMatch(/Tableau certification/);
    expect(r.cover.bodyText).not.toMatch(/40 analysts/);
    expect(r.cover.removed.length).toBeGreaterThan(0);
    expect(r.cover.tex).toContain("Dear Hiring Manager,");
  });

  it("drops edits the LLM auditor marks UNGROUNDED", async () => {
    const r = await tailorJob(input, {
      llm: fakeLlm({ auditUngrounded: ["e1"] }),
      compiler: fakeCompiler(),
    });
    expect(r.cv!.tex).not.toContain("Power BI, Excel and stakeholder management");
    expect(r.cv!.dropped.find((d) => d.id === "e1")?.llm?.verdict).toBe("UNGROUNDED");
  });

  it("trims when the CV spills to 2 pages, and fails clearly if it never fits", async () => {
    const llm = fakeLlm();
    const r = await tailorJob(input, { llm, compiler: fakeCompiler([2, 1]) });
    expect(r.cv!.trims).toBe(1);
    expect(r.cv!.tex).not.toContain("billing team in Visio");
    expect(r.cv!.edits.every((e) => e.source_fact.trim())).toBe(true);

    await expect(
      tailorJob(input, { llm: fakeLlm(), compiler: fakeCompiler([2, 2, 2]) }),
    ).rejects.toThrow(/2 pages/);
  });

  it("refuses to run without a master resume", async () => {
    await expect(
      tailorJob({ ...input, masterTex: " " }, { llm: fakeLlm(), compiler: fakeCompiler() }),
    ).rejects.toBeInstanceOf(TailorError);
  });

  it("cover mode regenerates only the letter", async () => {
    const llm = fakeLlm();
    const r = await tailorJob(
      { ...input, mode: "cover", tailoredCvTex: MASTER },
      { llm, compiler: fakeCompiler() },
    );
    expect(r.cv).toBeNull();
    expect(llm.calls[0]).toBe("cover");
    expect(llm.calls).not.toContain("draft");
  });
});
