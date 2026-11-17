import { describe, expect, it } from "vitest";
import type { JobCardRow } from "./api";
import { toCsv } from "./polish";

const row = (p: Partial<JobCardRow>) =>
  ({
    title: "Business Analyst",
    company: "Acme, Inc.",
    status: "applied",
    applied_at: "2026-11-10T06:30:00Z",
    channel: "LinkedIn",
    follow_up_on: "2026-11-17",
    sources: ["linkedin", "apify-naukri"],
    url: "https://example.com/1",
    ...p,
  }) as JobCardRow;

describe("toCsv", () => {
  it("writes a header and quotes commas, quotes and newlines", () => {
    const csv = toCsv([row({ application_notes: 'Spoke to "Priya"\nfollow up Mon' })]);
    const [head, line] = csv.split("\r\n");
    expect(head).toMatch(/^Title,Company,Status,Applied on,/);
    expect(line).toContain('"Acme, Inc."');
    expect(line).toContain("2026-11-10");
    expect(line).toContain("linkedin apify-naukri");
    expect(csv).toContain('"Spoke to ""Priya""\nfollow up Mon"');
  });

  it("neutralises spreadsheet formulas", () => {
    const csv = toCsv([row({ title: '=HYPERLINK("http://x")', company: "+cmd" })]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain("'+cmd");
  });

  it("empty list → header only", () => {
    expect(toCsv([]).split("\r\n")).toHaveLength(1);
  });
});
