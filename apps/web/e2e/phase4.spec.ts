import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, mockBackend, signIn } from "./mock";

test("Sources: red badges, swap-actor hint, last success, items this week, Apify spend", async ({
  page,
}) => {
  await signIn(page);
  const m = await mockBackend(page);
  m.profile.filters = {
    sources: {
      apify: { naukri: { enabled: true, actorId: "blackfalcondata/naukri-jobs-feed", input: {} } },
    },
  };
  m.sourceState.push({
    source: "apify-naukri",
    status: "schema_mismatch",
    last_run_at: new Date().toISOString(),
    last_success_at: new Date(Date.now() - 86_400_000).toISOString(),
    last_error:
      "Actor blackfalcondata/naukri-jobs-feed output stopped validating (10 of 10 items unusable)",
    consecutive_errors: 1,
    consecutive_empty: 1,
  });
  await page.goto("/runs");
  await expect(page.getByText("2 sources need attention")).toBeVisible();
  const naukri = page.getByTestId("source-apify-naukri");
  await expect(naukri.getByText("Swap actor")).toBeVisible();
  await expect(naukri.getByRole("link", { name: "Swap the actor in Settings" })).toBeVisible();
  await expect(naukri.getByText("$0.420")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Jobs this week" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Last success" })).toBeVisible();
  const linkedin = page.getByTestId("source-linkedin");
  await expect(linkedin.getByText("Blocked", { exact: true })).toBeVisible();
  await expect(linkedin.getByText(/LinkedIn backup takes over/)).toBeVisible();
  // Free source keeps working alongside the broken ones.
  await expect(page.getByTestId("source-freehire").getByText("Working")).toBeVisible();
  // Nav badge announces the red sources.
  await expect(
    page.getByRole("link", { name: /Sources, 2 sources need attention/ }).first(),
  ).toBeAttached();
  await expectNoHorizontalScroll(page);
});

test("Companies: find a job board from a careers link; bulk import checks, reviews and adds", async ({
  page,
}) => {
  await signIn(page);
  const m = await mockBackend(page);
  await page.goto("/settings/watchlist");
  await page.getByRole("button", { name: "Add companies" }).click();
  const dialog = page.getByRole("dialog", { name: "Add companies" });

  await dialog.getByRole("tab", { name: "Manual" }).click();
  await dialog.getByLabel("Careers page link").fill("https://boards.greenhouse.io/fourkites");
  await dialog.getByRole("button", { name: "Find job board" }).click();
  await expect(dialog.getByText(/Found greenhouse board “fourkites”/)).toBeVisible();
  await expect(dialog.getByLabel("Board name")).toHaveValue("fourkites");

  await dialog.getByRole("tab", { name: "Paste URLs" }).click();
  await dialog
    .getByLabel("Careers URLs")
    .fill(
      [
        "Valgenesis, https://jobs.lever.co/valgenesis",
        "https://www.zoho.com/careers",
        "https://boards.greenhouse.io/acme",
      ].join("\n"),
    );
  await expect(dialog.getByText(/^3 URLs/)).toBeVisible();
  await dialog.getByRole("button", { name: "Check links" }).click();
  const results = dialog.getByRole("list", { name: "Detection results" });
  await expect(results.getByText("No supported ATS found")).toBeVisible();
  await dialog.getByRole("button", { name: "Add 2 selected" }).click();
  await expect.poll(() => m.watchlist.length).toBe(2);
  expect(m.watchlist.map((w) => [w.company, w.ats, w.board_slug])).toEqual([
    ["Valgenesis", "lever", "valgenesis"],
    ["Acme", "greenhouse", "acme"],
  ]);
  await expectNoHorizontalScroll(page);
});
