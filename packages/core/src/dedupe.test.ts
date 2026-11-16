import { describe, expect, it } from "vitest";
import {
  decideIngest,
  fuzzyKey,
  hamming,
  jaccard,
  norm,
  normaliseCompany,
  normaliseTitle,
  select,
  simhash,
  titleTokens,
} from "./dedupe.js";
import type { ExistingJob } from "./dedupe.js";

const JD = `We are looking for a Business Analyst to join our Chennai team. You will gather requirements from
stakeholders, write BRDs and user stories, map AS-IS and TO-BE processes, run SQL queries for analysis and
build dashboards in Power BI. 1-3 years of experience in business analysis. Strong communication skills.`;

describe("norm (rank_state.norm)", () => {
  it("keeps + and # identity, drops separators and case", () => {
    expect(norm("C++ Developer")).toBe("c++developer");
    expect(norm("C# dev")).not.toBe(norm("C dev"));
    expect(norm("Zoho  Corp.")).toBe("zohocorp");
  });
});

describe("normalisation", () => {
  it("strips company legal noise", () => {
    expect(normaliseCompany("Tata Consultancy Services Pvt. Ltd.")).toBe("tata consultancy");
    expect(normaliseCompany("Freshworks Technologies India Private Limited")).toBe("freshworks");
    expect(normaliseCompany("Zoho Corporation")).toBe("zoho");
  });
  it("strips location/remote/req-id noise and expands abbreviations", () => {
    expect(normaliseTitle("Sr. Business Analyst - Chennai (Remote)")).toBe(
      "senior business analyst",
    );
    expect(normaliseTitle("BA - Payments, Req ID: R-104233")).toBe("business analyst payments");
    expect(normaliseTitle("Associate Business Analyst [Hybrid]")).toBe(
      "associate business analyst",
    );
  });
  it("fuzzy key is stable across sources' formatting", () => {
    expect(
      fuzzyKey("Freshworks Inc.", "Product Analyst (Remote)", "Chennai, Tamil Nadu, India"),
    ).toBe(fuzzyKey("Freshworks", "Product Analyst - Chennai", "Chennai"));
  });
  it("jaccard + simhash", () => {
    expect(
      jaccard(titleTokens("Business Analyst"), titleTokens("Business Analyst - Chennai")),
    ).toBe(1);
    expect(hamming(simhash(JD), simhash(JD + " "))).toBe(0);
    expect(
      hamming(
        simhash(JD),
        simhash(
          "Completely different text about Java microservices and Kubernetes clusters at scale with on-call.",
        ),
      ),
    ).toBeGreaterThan(10);
  });
});

const stored = (over: Partial<ExistingJob> & Pick<ExistingJob, "id">): ExistingJob => ({
  job_key: "x_y",
  fuzzy_key: "",
  company: "Acme",
  title: "Business Analyst",
  posted_at: null,
  first_seen: new Date().toISOString(),
  description_hash: null,
  status: "ranked",
  urls: [],
  ...over,
});

describe("decideIngest (section 6 fixtures)", () => {
  const linkedin = {
    url: "https://www.linkedin.com/jobs/view/4012345678/?trk=public_jobs",
    title: "Business Analyst - Chennai (Hybrid)",
    company: "Freshworks Technologies Pvt Ltd",
    location: "Chennai, Tamil Nadu, India",
    description: JD,
    postedAt: "2026-11-10",
  };
  const adzuna = {
    url: "https://www.adzuna.in/details/5123456789?utm_source=api",
    title: "Business Analyst",
    company: "Freshworks",
    location: "Chennai",
    description: JD,
    postedAt: "2026-11-12",
  };

  it("same job on LinkedIn and Adzuna with different URLs and title suffixes is merged", () => {
    const first = decideIngest(linkedin, []);
    expect(first.action).toBe("insert");
    if (first.action !== "insert") return;
    const existing = [
      stored({
        id: "j1",
        job_key: first.jobKey,
        fuzzy_key: first.fuzzyKey,
        company: linkedin.company,
        title: linkedin.title,
        posted_at: linkedin.postedAt,
        description_hash: first.descriptionHash,
        urls: [linkedin.url],
      }),
    ];
    const second = decideIngest(adzuna, existing);
    expect(second).toMatchObject({ action: "merge", jobId: "j1" });
  });

  it("two different roles at the same company are not merged", () => {
    const first = decideIngest(linkedin, []);
    if (first.action !== "insert") throw new Error();
    const existing = [
      stored({
        id: "j1",
        job_key: first.jobKey,
        fuzzy_key: first.fuzzyKey,
        company: linkedin.company,
        title: linkedin.title,
        description_hash: first.descriptionHash,
        urls: [linkedin.url],
      }),
    ];
    const other = decideIngest(
      {
        ...adzuna,
        url: "https://www.adzuna.in/details/5999999999",
        title: "Product Analyst",
        description:
          "Own product metrics, design A/B experiments, define KPIs with PMs, write SQL in BigQuery, Amplitude dashboards. 2+ years in product analytics.",
      },
      existing,
    );
    expect(other.action).toBe("insert");
  });

  it("same URL with a different query/trailing slash is the same job", () => {
    const existing = [stored({ id: "j1", urls: ["https://example.com/jobs/123"] })];
    expect(
      decideIngest(
        { url: "https://example.com/jobs/123/", title: "Anything", company: "Other" },
        existing,
      ),
    ).toMatchObject({ action: "merge", reason: "url" });
  });

  it("fuzzy key match outside the 30-day window is a new job (re-posted role)", () => {
    const first = decideIngest(linkedin, []);
    if (first.action !== "insert") throw new Error();
    const existing = [
      stored({
        id: "j1",
        job_key: "other_key",
        fuzzy_key: first.fuzzyKey,
        company: "Freshworks Pvt",
        title: "Business Analyst (Hybrid)",
        posted_at: "2026-08-01",
        urls: ["https://x.test/1"],
      }),
    ];
    const later = decideIngest({ ...adzuna, description: null }, existing);
    expect(later.action).toBe("insert");
  });

  it("a match against an applied job merges but reports locked", () => {
    const first = decideIngest(linkedin, []);
    if (first.action !== "insert") throw new Error();
    const existing = [
      stored({
        id: "j1",
        job_key: first.jobKey,
        fuzzy_key: first.fuzzyKey,
        company: linkedin.company,
        title: linkedin.title,
        posted_at: linkedin.postedAt,
        status: "applied",
        urls: [linkedin.url],
      }),
    ];
    expect(decideIngest(adzuna, existing)).toMatchObject({
      action: "merge",
      jobId: "j1",
      locked: true,
    });
  });

  it("rejects invalid input", () => {
    expect(decideIngest({ url: "ftp://x", title: "BA" }, []).action).toBe("invalid");
    expect(decideIngest({ url: "https://x.test/1", title: " " }, []).action).toBe("invalid");
  });
});

describe("select (scrape_state.select port)", () => {
  it("counts seen / applied / repeated / invalid", () => {
    const seen = {
      urls: new Set(["https://a.test/1"]),
      pairs: new Set<`${string}\u0000${string}`>(),
      keys: new Set<string>(),
      applied: new Set([`${norm("Zoho")}\u0000${norm("Business Analyst")}` as const]),
    };
    const { selected, counts } = select(
      [
        { url: "https://a.test/1/", title: "X", company: "A" },
        { url: "https://b.test/2", title: "Business Analyst", company: "Zoho" },
        { url: "https://c.test/3", title: "Product Analyst", company: "C" },
        { url: "https://c.test/3", title: "Product Analyst", company: "C" },
        { url: "nope", title: "Y", company: "D" },
      ],
      seen,
    );
    expect(selected).toHaveLength(1);
    expect(counts).toMatchObject({ already_seen: 1, already_applied: 1, repeated_in_batch: 1 });
    expect(counts.invalid).toHaveLength(1);
  });
});
