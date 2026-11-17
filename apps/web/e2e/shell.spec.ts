import { expect, test } from "@playwright/test";
import { mockBackend, signIn } from "./mock";

// Guards the Radix `asChild` + shadcn wiring (it silently broke on React 18): menus open, tooltips show.
test("desktop sidebar: account menu opens, collapses to an icon rail with tooltips", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "desktop sidebar only");
  await signIn(page);
  await mockBackend(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Account" }).click();
  await expect(page.getByRole("menuitem", { name: /Sign out/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator('header [data-sidebar="trigger"]').click();
  await expect(page.locator('[data-slot="sidebar"]').first()).toHaveAttribute(
    "data-state",
    "collapsed",
  );
  await page.getByRole("link", { name: /^Sources/ }).hover();
  await expect(page.getByRole("tooltip", { name: "Sources" })).toBeVisible();
  // Remembered across reloads.
  await page.reload();
  await expect(page.locator('[data-slot="sidebar"]').first()).toHaveAttribute(
    "data-state",
    "collapsed",
  );
});
