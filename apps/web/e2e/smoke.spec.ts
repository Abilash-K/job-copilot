import { expect, test, type Page } from "@playwright/test";
import { mockBackend } from "./mock";

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("login page renders a magic-link form, mobile-safe", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Job Hunt Copilot" })).toBeVisible();
  const button = page.getByRole("button", { name: "Send magic link" });
  await expect(button).toBeVisible();
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByLabel("Email")).toHaveAttribute("type", "email");
  await expectNoHorizontalScroll(page);
});

test("signed-in shell: tab bar on mobile, sidebar on desktop, every page fits", async ({
  page,
  isMobile,
}) => {
  // Seed a fake, far-future session in the storage key supabase-js derives from the URL host ("127").
  await page.addInitScript(() => {
    const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
    localStorage.setItem(
      "sb-127-auth-token",
      JSON.stringify({
        access_token: "e2e",
        refresh_token: "e2e",
        token_type: "bearer",
        expires_in: 86400,
        expires_at: exp,
        user: {
          id: "00000000-0000-0000-0000-000000000001",
          email: "e2e@example.com",
          aud: "authenticated",
          app_metadata: {},
          user_metadata: {},
          created_at: new Date().toISOString(),
        },
      }),
    );
  });
  await mockBackend(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible();

  const tabbar = page.getByRole("navigation", { name: "Primary" });
  if (isMobile) await expect(tabbar).toBeVisible();
  else await expect(tabbar).toBeHidden();

  for (const label of ["Shortlist", "Tracker", "Runs", "Settings", "Inbox"]) {
    const link = isMobile
      ? tabbar.getByRole("link", { name: label })
      : page.locator("aside").getByRole("link", { name: label });
    const box = (await link.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page.getByRole("heading", { level: 1, name: label })).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
});

test("PWA manifest is served", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  expect((await res.json()).display).toBe("standalone");
});
