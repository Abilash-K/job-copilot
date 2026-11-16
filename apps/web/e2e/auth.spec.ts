import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, GOOD_PASSWORD, mockBackend } from "./mock";

test("sign in with email + password; wrong password shows a friendly error", async ({ page }) => {
  const { auth } = await mockBackend(page);
  await page.goto("/");
  await page.getByLabel("Email").fill("me@example.com");
  await page.getByLabel("Password", { exact: true }).fill("nope-nope");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Wrong email or password")).toBeVisible();

  await page.getByLabel("Password", { exact: true }).fill(GOOD_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  expect(auth.filter((a) => a.endpoint === "token")).toHaveLength(2);
});

test("create account: validates, then asks to confirm the email", async ({ page }) => {
  const { auth } = await mockBackend(page);
  await page.goto("/");
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Email").fill("new@example.com");
  const password = page.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("autocomplete", "new-password");
  await password.fill("short");
  await page.getByLabel("Confirm password").fill("different");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 8 characters")).toBeVisible();
  await expect(page.getByText("Passwords don't match")).toBeVisible();
  expect(auth).toHaveLength(0);

  await password.fill("long-enough-pw");
  await page.getByLabel("Confirm password").fill("long-enough-pw");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your email to confirm, then sign in.")).toBeVisible();
  expect(auth.map((a) => a.endpoint)).toEqual(["signup"]);
  expect(auth[0]!.body).toMatchObject({ email: "new@example.com", password: "long-enough-pw" });
  await expectNoHorizontalScroll(page);
});

test("forgot password sends a reset link", async ({ page }) => {
  const { auth } = await mockBackend(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  await page.getByLabel("Email").fill("me@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/a password reset link is on its way/)).toBeVisible();
  expect(auth.map((a) => a.endpoint)).toEqual(["recover"]);
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("reset-password route is reachable without a session", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/reset-password");
  await expect(page.getByText("This link is invalid or has expired.")).toBeVisible();
  await page.getByRole("button", { name: "Go to sign in" }).click();
  await expect(page.getByRole("heading", { name: "Job Hunt Copilot" })).toBeVisible();
});
