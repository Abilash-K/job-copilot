import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, mockBackend, signIn } from "./mock";

const JD =
  "We are hiring a Business Analyst in Chennai. Gather requirements, write user stories and BRDs, SQL, Power BI dashboards, stakeholder management. 1-3 years of experience. ".repeat(
    3,
  );

test("add → score detail → shortlist → mark applied → tracker; applied job leaves Inbox", async ({
  page,
  isMobile,
}) => {
  await signIn(page);
  const { jobs } = await mockBackend(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Add job" }).click();
  await page.getByLabel("Job description").fill(JD);
  await page.getByLabel("Job title").fill("Business Analyst");
  await page.getByLabel("Company").fill("Freshworks");
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Add and score" }).click();

  // Score shows 4 dimensions, gaps and a verdict
  await expect(page.getByRole("heading", { name: "Score breakdown" })).toBeVisible();
  for (const d of ["Technical skills", "Experience", "Behavioral fit", "Career alignment"])
    await expect(page.getByRole("progressbar", { name: new RegExp(d) })).toBeVisible();
  await expect(page.getByText("No Tableau certification")).toBeVisible();
  await expect(page.getByText("Strong Fit").first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  const applyBtn = page.getByRole("button", { name: "Mark as applied" });
  await expect(applyBtn).toBeVisible();

  // Inbox lists it
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Business Analyst" })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Mark as applied from the detail page
  await page.getByRole("link", { name: "Business Analyst" }).click();
  await applyBtn.click();
  const dialog = page.getByRole("dialog", { name: /Mark as applied/ });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Channel/ }).click();
  await page.getByRole("option", { name: "LinkedIn" }).click();
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(dialog.getByRole("button", { name: /Channel/ })).toContainText("LinkedIn");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 }); // waits out the close animation
  expect(jobs[0]!.status).toBe("applied");
  expect(jobs[0]!.channel).toBe("LinkedIn");

  // Gone from the Inbox, present in the Tracker
  await page.goto("/");
  await expect(page.getByText("No ranked jobs yet")).toBeVisible();
  await page.goto("/tracker");
  await expect(page.getByRole("link", { name: "Business Analyst" }).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  if (isMobile) await expect(page.getByRole("tab", { name: /Applied\s*1/ })).toBeVisible();
  else await expect(page.getByRole("region", { name: "Applied" })).toContainText("LinkedIn");

  // Adding the same job again does not resurrect it
  await page.goto("/add");
  await page.getByLabel("Job description").fill(JD);
  await page.getByLabel("Job title").fill("Business Analyst - Chennai");
  await page.getByLabel("Company").fill("Freshworks Technologies");
  await page.getByRole("button", { name: "Add and score" }).click();
  await expect(page.getByText(/already applied/)).toBeVisible();
  expect(jobs).toHaveLength(1);
});

test("settings: master resume zone validator", async ({ page }) => {
  await signIn(page);
  const { profile } = await mockBackend(page);
  await page.goto("/settings");
  const tex = page.getByLabel("LaTeX source");
  await expect(tex).toBeVisible();
  // The resume is the only source of truth; there is no facts bank editor any more.
  await expect(page.getByLabel("Facts bank (Markdown)")).toHaveCount(0);
  await tex.fill("\\documentclass{article}\n% <EDIT:summary>\n% <EDIT:skills>\n% </EDIT:summary>");
  await expect(page.getByText(/opens inside/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await tex.fill(
    "\\documentclass{article}\n% <EDIT:summary>\nBA with SQL\n% </EDIT:summary>\n% <EDIT:skills>\nSQL\n% </EDIT:skills>",
  );
  await expect(page.getByText("2 zones: summary, skills")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  expect(profile.master_resume_tex).toContain("<EDIT:skills>");
  await expectNoHorizontalScroll(page);
});
