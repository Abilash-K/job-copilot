import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "../..",
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Pre-bundle HeroUI up front (incl. its lazily imported animation features) so the dev server
  // never re-optimizes and force-reloads the page mid-session (it made e2e runs flaky).
  optimizeDeps: {
    include: [
      "@heroui/react",
      "@heroui/react > @heroui/dom-animation",
      "@internationalized/date",
      "framer-motion",
      "lucide-react",
    ],
  },
  build: {
    // No manualChunks: a hand-written split put `react` and HeroUI in different chunks with a circular
    // import, so HeroUI ran before React existed ("reading 'createContext'") — a blank page in production.
    chunkSizeWarningLimit: 1200,
  },
});
