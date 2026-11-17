import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "../..",
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Pre-bundle the UI deps up front so the dev server never re-optimizes and force-reloads the page
  // mid-session (it made e2e runs flaky).
  optimizeDeps: { include: ["radix-ui", "lucide-react", "cn", "class-variance-authority"] },
  build: {
    // No manualChunks: a hand-written split once put `react` and the UI library in different chunks
    // with a circular import (a blank page in production). One chunk is fine at this size.
    chunkSizeWarningLimit: 1200,
  },
});
