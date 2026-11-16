import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "../..",
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    rollupOptions: {
      output: {
        // Keep the UI kit and its React Aria / Framer Motion deps out of the app chunk.
        manualChunks: (id) =>
          /node_modules\/.*(@heroui|@react-aria|@react-stately|@internationalized|framer-motion)/.test(
            id,
          )
            ? "ui"
            : /node_modules\/.*(@supabase|@tanstack|react-router|react-dom)/.test(id)
              ? "vendor"
              : undefined,
      },
    },
  },
});
