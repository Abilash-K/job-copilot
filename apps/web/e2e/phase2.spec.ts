import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, mockBackend, signIn } from "./mock";

test("Runs: Fetch now dispatches, source health and spend are shown", async ({ page }) => {
  await signIn(page);
  const m = await mockBackend(page);
  await page.goto("/runs");
  await expect(page.getByRole("heading", { name: "Runs", level: 1 })).toBeVisible();
  await expect(page.getByText("$0.42 of $4.50")).toBeVisible();
  await expect(page.getByText("7 of 45")).toBeVisible();
  await expect(page.getByText("Blocked in cloud")).toBeVisible();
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
  await expect(page.getByLabel("Queries (one per line)")).toHaveValue(/business analyst/);
  await page.getByLabel("Exclude titles containing (comma-separated)").fill("senior, lead, sales");
  await page.getByLabel("Minimum score shown in Inbox").fill("40");
  await page.getByRole("switch", { name: /freehire/ }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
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

test("Settings → Watchlist: add suggested companies (approval) and a custom one", async ({
  page,
}) => {
  await signIn(page);
  const m = await mockBackend(page);
  await page.goto("/settings/watchlist");
  await expect(page.getByText(/Suggested companies/)).toBeVisible();
  await expect(page.getByText(/robots\.txt disallows/).first()).toBeVisible();
  await page.getByRole("checkbox", { name: "Add Capco" }).click();
  await page.getByRole("checkbox", { name: "Add Paytm" }).click();
  await page.getByRole("button", { name: "Add 2 selected" }).click();
  await expect.poll(() => m.watchlist.map((w) => w.company)).toEqual(["Capco", "Paytm"]);
  await page.getByRole("textbox", { name: /^Company/ }).fill("Acme");
  await page.getByRole("textbox", { name: /^Board slug/ }).fill("acme");
  await page.getByRole("button", { name: "Add company" }).click();
  await expect.poll(() => m.watchlist.length).toBe(3);
  await expect(page.getByRole("rowheader", { name: "Acme" })).toBeVisible();
  await expectNoHorizontalScroll(page);
});
