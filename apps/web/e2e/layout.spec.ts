import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalScroll,
  mockBackend,
  sampleDocuments,
  signIn,
  type MockJob,
} from "./mock";

const job = (id: string, o: Partial<MockJob> = {}): MockJob => ({
  id,
  title: "Business Analyst",
  company: "Acme",
  location: "Chennai",
  url: `https://example.com/jobs/${id}`,
  status: "shortlisted",
  overall: 77,
  verdict: "Strong Fit",
  technical: 80,
  experience: 70,
  behavioral: 60,
  career: 90,
  strengths: ["SQL and Power BI dashboards"],
  gaps: ["No Tableau certification"],
  keyword_coverage: 0.6,
  sources: ["linkedin"],
  description: "We are hiring a Business Analyst in Chennai.",
  guard_flag: null,
  applied_at: null,
  channel: null,
  follow_up_on: null,
  skip_kind: null,
  status_reason: null,
  ...o,
});

test("Shortlist row → Job detail: tabs, URL-driven Tailored tab, origin stays highlighted", async ({
  page,
  isMobile,
}) => {
  await signIn(page);
  const m = await mockBackend(page);
  m.jobs.push(job("00000000-0000-4000-8000-000000000001"));
  m.jobs.push(job("00000000-0000-4000-8000-000000000002", { title: "Product Analyst" }));
  m.documents["00000000-0000-4000-8000-000000000002"] = sampleDocuments();

  await page.goto("/shortlist");
  // Row shows the top strength and gap inline, and the Tailor action.
  await expect(page.getByText("No Tableau certification").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Tailor" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Business Analyst" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Business Analyst" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: isMobile ? "Mobile navigation" : "Primary" });
  await expect(nav.getByRole("link", { name: "Shortlist" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "Score breakdown" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark as applied" })).toBeVisible();

  await page.getByRole("tab", { name: "Tailored" }).click();
  await expect(page).toHaveURL(/\?tab=tailored/);
  await expect(page.getByText("No tailored documents yet")).toBeVisible();
  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(page.getByRole("heading", { name: "Seen on" })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Deep link straight into the Tailored tab of a job that has documents.
  await page.goto("/jobs/00000000-0000-4000-8000-000000000002?tab=tailored");
  await expect(page.getByRole("tab", { name: "Tailored" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "Gaps (not added)" })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Back with no in-app history falls back to the Inbox.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
});
