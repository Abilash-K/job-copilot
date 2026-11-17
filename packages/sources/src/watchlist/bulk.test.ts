import { describe, expect, it } from "vitest";
import { detectMany, guessCompany, parseImportList } from "./bulk.js";

describe("parseImportList", () => {
  it("accepts bare URLs, 'Company, URL', 'Company | URL' and tabs; drops blanks, comments, dupes", () => {
    const text = [
      "https://boards.greenhouse.io/fourkites",
      "",
      "# GCCs",
      "Freshworks, https://careers.smartrecruiters.com/Freshworks",
      "CertifyOS | jobs.ashbyhq.com/certifyos",
      "Hugging Face\thttps://apply.workable.com/huggingface/",
      "https://boards.greenhouse.io/fourkites/", // duplicate (trailing slash)
      "not a url at all",
    ].join("\n");
    expect(parseImportList(text)).toEqual([
      { url: "https://boards.greenhouse.io/fourkites" },
      { company: "Freshworks", url: "https://careers.smartrecruiters.com/Freshworks" },
      { company: "CertifyOS", url: "jobs.ashbyhq.com/certifyos" },
      { company: "Hugging Face", url: "https://apply.workable.com/huggingface/" },
    ]);
  });

  it("caps the list", () => {
    const text = Array.from({ length: 80 }, (_, i) => `https://c${i}.example.com/careers`).join(
      "\n",
    );
    expect(parseImportList(text, 50)).toHaveLength(50);
  });
});

describe("guessCompany", () => {
  it.each([
    ["https://careers.freshworks.com/jobs", undefined, "Freshworks"],
    ["https://www.zoho.com/careers", undefined, "Zoho"],
    ["https://jobs.acme-labs.co.in/", undefined, "Acme Labs"],
    ["https://boards.greenhouse.io/fourkites", "fourkites", "Fourkites"],
    ["https://jobs.lever.co/valgenesis", "valgenesis", "Valgenesis"],
    ["https://apply.workable.com/huggingface/", "huggingface", "Huggingface"],
  ])("%s → %s", (url, slug, name) => {
    expect(guessCompany(url, slug)).toBe(name);
  });
});

describe("detectMany", () => {
  it("detects sequentially with a pause, keeps given names, reports misses and errors", async () => {
    const slept: number[] = [];
    const calls: string[] = [];
    const res = await detectMany(
      [
        { url: "https://boards.greenhouse.io/fourkites" },
        { company: "Zoho", url: "https://www.zoho.com/careers" },
        { url: "https://broken.example.com/careers" },
      ],
      {
        pauseMs: 1500,
        sleep: async (ms) => {
          slept.push(ms);
        },
        detect: async (url) => {
          calls.push(url);
          if (url.includes("greenhouse")) return { ats: "greenhouse", boardSlug: "fourkites" };
          if (url.includes("broken")) throw new Error("boom");
          return null;
        },
      },
    );
    expect(calls).toHaveLength(3);
    expect(slept).toEqual([1500, 1500]);
    expect(res[0]).toMatchObject({
      ok: true,
      ats: "greenhouse",
      boardSlug: "fourkites",
      company: "Fourkites",
    });
    expect(res[1]).toMatchObject({ ok: false, company: "Zoho" });
    expect(res[1]!.error).toMatch(/No supported ATS/);
    expect(res[2]).toMatchObject({ ok: false, error: "boom" });
  });
});
