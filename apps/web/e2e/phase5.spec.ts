import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, mockBackend, signIn, type MockJob } from "./mock";

const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

const job = (p: Partial<MockJob> & { id: string; title: string }): MockJob => ({
  company: "Acme Analytics",
  location: "Chennai",
  url: `https://example.com/${p.id}`,
  status: "applied",
  overall: 80,
  verdict: "Strong Fit",
  technical: 80,
  experience: 70,
  behavioral: 60,
  career: 90,
  strengths: [],
  gaps: [],
  keyword_coverage: 0.6,
  sources: ["linkedin"],
  description: "",
  guard_flag: null,
  applied_at: daysAgo(1),
  channel: "LinkedIn",
  follow_up_on: null,
  skip_kind: null,
  status_reason: null,
  ...p,
});

async function seeded(page: Parameters<typeof mockBackend>[0]) {
  await signIn(page);
  const m = await mockBackend(page);
  m.jobs.push(
    job({ id: "j1", title: "Business Analyst", applied_at: daysAgo(8), follow_up_on: today() }),
    job({ id: "j2", title: "Product Analyst", company: 'Zeta, "Labs"', status: "screening" }),
    job({ id: "j3", title: "Business Systems Analyst", status: "interview" }),
  );
  m.statusEvents.push(
    { job_id: "j2", to_status: "screening", at: daysAgo(0) },
    { job_id: "j3", to_status: "interview", at: daysAgo(0) },
  );
  return m;
}

test("Tracker: screening stage, weekly funnel vs plan, follow-up actions, CSV export", async ({
  page,
}) => {
  const m = await seeded(page);
  m.profile.filters = { plan: { weeklyApplications: 10, weeklyScreens: 2, weeklyInterviews: 1 } };
  await page.goto("/tracker");

  // Funnel: this week = 2 applied (j2, j3; j1 was 8 days ago), 2 screens (j3 jumped to interview), 1 interview.
  const funnel = page;
  await expect(
    funnel.getByRole("progressbar", { name: "Applications: 2 of 10 this week" }),
  ).toBeAttached();
  await expect(
    funnel.getByRole("progressbar", { name: "Screens: 2 of 2 this week" }),
  ).toBeAttached();
  await expect(
    funnel.getByRole("progressbar", { name: "Interviews: 1 of 1 this week" }),
  ).toBeAttached();
  await expect(page.getByRole("link", { name: "Edit targets" })).toBeVisible();

  // Follow-up due → "Followed up" records it and schedules the next reminder in 7 days.
  await expect(page.getByText("1 follow-up due")).toBeVisible();
  await page.getByRole("button", { name: "Followed up" }).first().click();
  await expect.poll(() => m.followUps.length).toBe(1);
  expect(m.followUps[0]).toMatchObject({ job_id: "j1", action: "log" });
  await expect(page.getByText("1 follow-up due")).toBeHidden();

  // CSV export
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^applications-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = readFileSync((await dl.path())!, "utf8");
  expect(csv).toMatch(/Title,Company,Status,Applied on/);
  expect(csv).toContain('"Zeta, ""Labs"""');
  expect(csv).toContain("screening");
  await expectNoHorizontalScroll(page);
});

test("Follow-up: snooze for 2 days; Inbox reminds you", async ({ page }) => {
  const m = await seeded(page);
  await page.goto("/");
  await expect(page.getByText("1 application due a follow-up")).toBeVisible();
  await page.getByRole("link", { name: "Open Tracker" }).click();
  // Let the funnel finish loading first: a layout shift closes an open menu (HeroUI closes on scroll).
  await expect(page.getByRole("cell", { name: "This week" })).toBeVisible();
  await page.getByRole("button", { name: "Remind me in 2 days" }).first().click();
  await expect.poll(() => m.followUps[0]).toMatchObject({ job_id: "j1", action: "snooze" });
  await expect(page.getByText("1 follow-up due")).toBeHidden();
});

test("Empty and error states: no applications, job not found, offline, retry", async ({
  page,
  context,
}) => {
  await signIn(page);
  await mockBackend(page);
  await page.goto("/tracker");
  await expect(page.getByText("No applications yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeHidden();

  await page.goto("/jobs/does-not-exist");
  await expect(page.getByText("Job not found")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("No matches yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add a job" })).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText("You're offline")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("You're offline")).toBeHidden();

  // A failing request shows Retry; retrying after the backend recovers shows the page.
  let fail = true;
  await page.route("**/rest/v1/job_cards*", (route) =>
    fail ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fallback(),
  );
  await page.goto("/shortlist");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 15_000 });
  fail = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: "Nothing shortlisted" })).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("Settings: 30-day plan targets save", async ({ page }) => {
  await signIn(page);
  const m = await mockBackend(page);
  await page.goto("/settings/search#plan");
  await page.getByLabel("Applications", { exact: true }).fill("12");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/(Settings|Profile) saved/)).toBeVisible();
  expect(
    (m.profile.filters as { plan: { weeklyApplications: number } }).plan.weeklyApplications,
  ).toBe(12);
});

test("Tracker shows the résumé and cover letter that were sent, named FirstName_LastName", async ({
  page,
  context,
}) => {
  const m = await seeded(page);
  const base = "u/j1/v2";
  Object.assign(m.jobs[0]!, {
    cv_pdf_path: `${base}/Aishwarya_Ramakrishnan_Resume.pdf`,
    cover_pdf_path: `${base}/Aishwarya_Ramakrishnan_Cover_Letter.pdf`,
  });
  await page.goto("/tracker");
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("button", { name: "Résumé" }).first().click(),
  ]);
  await expect
    .poll(() => m.signed.map((x) => x.file))
    .toContain(`${base}/Aishwarya_Ramakrishnan_Resume.pdf`);
  await popup.close();
  await expect(page.getByRole("button", { name: "Cover letter" }).first()).toBeVisible();
});
