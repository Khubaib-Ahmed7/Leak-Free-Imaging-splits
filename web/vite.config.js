import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // relative asset paths: the built site in dist/ works from any folder or sub-path (e.g. GitHub Pages)
  base: "./",
  plugins: [react()],
  server: { port: 5173, open: false },
  build: { outDir: "dist", chunkSizeWarningLimit: 900 },
});
