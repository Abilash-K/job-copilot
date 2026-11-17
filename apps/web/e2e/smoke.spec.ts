import { expect, test, type Page } from "@playwright/test";
import { mockBackend } from "./mock";

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("login page renders an email + password form, mobile-safe", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Job Hunt Copilot" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  const email = page.getByLabel("Email");
  await expect(email).toHaveAttribute("type", "email");
  await expect(email).toHaveAttribute("autocomplete", "email");
  const password = page.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toHaveAttribute("autocomplete", "current-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(page.getByText(/magic link/i)).toHaveCount(0);
  // Google sign-in is hidden until VITE_AUTH_GOOGLE=true.
  await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test("signed-in shell: bottom tab bar on mobile, icon rail on desktop, every page fits", async ({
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

  const sidebar = page.getByRole("navigation", { name: "Primary" });
  const tabBar = page.getByRole("navigation", { name: "Mobile navigation" });
  if (isMobile) {
    await expect(sidebar).toBeHidden();
    await expect(tabBar).toBeVisible();
  } else {
    await expect(sidebar).toBeVisible();
    await expect(tabBar).toBeHidden();
  }
  const nav = isMobile ? tabBar : sidebar;
  // Add job and Fetch now are global (rail on desktop, top bar on mobile), one of each per page.
  await expect(page.getByRole("link", { name: "Add job" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Fetch now" })).toHaveCount(1);

  for (const label of ["Shortlist", "Tracker", "Sources", "Settings", "Inbox"]) {
    await nav.getByRole("link", { name: label }).click();
    await expect(nav.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: label })).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
});

test("PWA manifest is served", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  expect((await res.json()).display).toBe("standalone");
});
