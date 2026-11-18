import { defineConfig, devices } from "@playwright/test";

// Spec 9.1: run in mobile viewports (Pixel 5, iPhone 13) as well as desktop.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: process.env.CI ? "github" : "list",
  // The app is IST-first (follow-up dates, funnel weeks, LLM budget day are IST), and the specs seed
  // IST dates. Pin the browser clock's zone so CI (UTC) doesn't fail between 18:30 and 24:00 UTC.
  use: { baseURL: "http://127.0.0.1:5199", timezoneId: "Asia/Kolkata" },
  projects: [
    { name: "pixel-5", use: { ...devices["Pixel 5"] } },
    { name: "iphone-13", use: { ...devices["iPhone 13"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // E2E_PROD=1 tests the real production bundle (vite build + preview); default is the dev server.
    command: process.env.E2E_PROD
      ? "pnpm exec vite build && pnpm exec vite preview --port 5199 --strictPort --host 127.0.0.1"
      : "pnpm exec vite --port 5199 --strictPort --host 127.0.0.1",
    timeout: 180_000,
    url: "http://127.0.0.1:5199",
    reuseExistingServer: !process.env.CI,
    env: {
      // Fake project: the smoke test never talks to Supabase.
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VITE_SUPABASE_ANON_KEY: "e2e-anon-key",
      // Pin flags so a developer's local .env can't change what the tests see.
      VITE_AUTH_GOOGLE: "false",
    },
  },
});
