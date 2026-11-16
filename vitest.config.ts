import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*", "runner", "apps/web", "supabase/functions-src"],
    passWithNoTests: true,
  },
});
