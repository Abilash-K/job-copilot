import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, mockBackend, signIn } from "./mock";

test("Runs: Fetch now dispatches, source health and spend are shown", async ({ page }) => {
  await signIn(page);
  const m = await mockBackend(page);
  await page.goto("/runs");
  await expect(page.getByRole("heading", { name: "Sources", level: 1 })).toBeVisible();
  await expect(page.getByText("$0.42 of $4.50")).toBeVisible();
  await expect(page.getByText("7 of 45")).toBeVisible();
  await expect(page.getByText("Blocked", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("pnpm runner fetch --source linkedin")).toBeVisible();
  await page.getByRole("button", { name: "Fetch now" }).click();
  await expect(page.getByText("Fetch started")).toBeVisible();
  expect(m.dispatches).toEqual([{ kind: "fetch", sources: "all" }]);
  await expectNoHorizontalScroll(page);
});

test("Settings → Search & sources saves filters, sources and weights", async ({ page }) => {
  await signIn(page);
  const m = await mockBackend(page);
  await page.goto("/settings/search");
  await expect(page.getByLabel("Job titles")).toHaveValue(/business analyst/);
  await page.getByLabel("Skip titles with").fill("senior, lead, sales");
  await page.getByLabel("Hide matches scoring below").fill("40");
  await page.getByRole("switch", { name: /Freehire/ }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/(Settings|Profile) saved/)).toBeVisible();
  const f = m.profile.filters as {
    titleExclude: string[];
    minScoreInInbox: number;
    sources: { freehire: { enabled: boolean } };
  };
  expect(f.titleExclude).toEqual(["senior", "lead", "sales"]);
  expect(f.minScoreInInbox).toBe(40);
  expect(f.sources.freehire.enabled).toBe(false);
  expect(m.profile.weights).toEqual({ technical: 30, experience: 25, behavioral: 15, career: 30 });
  await expectNoHorizontalScroll(page);
});

test("Settings → Companies: add suggested companies (approval) and a custom one", async ({
  page,
}) => {
  await signIn(page);
  const m = await mockBackend(page);
  await page.goto("/settings/watchlist");
  await expect(page.getByText("No companies yet")).toBeVisible();
  await page.getByRole("button", { name: "Add companies" }).click();
  const dialog = page.getByRole("dialog", { name: "Add companies" });
  await expect(dialog.getByText(/asks bots not to crawl/).first()).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Add Capco" }).click();
  await dialog.getByRole("checkbox", { name: "Add Paytm" }).click();
  await dialog.getByRole("button", { name: "Add 2 selected" }).click();
  await expect.poll(() => m.watchlist.map((w) => w.company)).toEqual(["Capco", "Paytm"]);
  await expect(page.getByText("Added 2 companies")).toBeVisible();

  await page.getByRole("button", { name: "Add companies" }).click();
  await dialog.getByRole("tab", { name: "Manual" }).click();
  await dialog.getByRole("textbox", { name: /^Company/ }).fill("Acme");
  await dialog.getByRole("textbox", { name: /^Board name/ }).fill("acme");
  await dialog.getByRole("button", { name: "Add company" }).click();
  await expect.poll(() => m.watchlist.length).toBe(3);
  await expect(page.getByRole("rowheader", { name: "Acme" })).toBeVisible();
  await expectNoHorizontalScroll(page);
});
