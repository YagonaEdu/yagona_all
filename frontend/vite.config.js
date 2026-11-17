import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Backend for /api and /media in dev; API_PROXY_TARGET points it elsewhere (e.g. :8010).
const backend = process.env.API_PROXY_TARGET || "http://127.0.0.1:8000";

const apiProxy = {
  "/api": {
    target: backend,
    changeOrigin: true,
    secure: false,
  },
  "/media": {
    target: backend,
    changeOrigin: true,
    secure: false,
  },
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("react-router")) return "router";
          // KaTeX is used only by the student maths pages: keep it out of the shared vendor chunk.
          if (id.includes("katex")) return "katex";
          // SheetJS (~280 kB) is needed only when someone clicks «Excel»: its own lazy chunk,
          // not part of the vendor file every page (even sign-in) preloads.
          if (id.includes("/xlsx/")) return "xlsx";
          // React's scheduler is needed at start-up: with React, so start-up needs no vendor.
          if (id.includes("react-dom") || id.includes("react/") || id.includes("/scheduler/")) {
            return "react";
          }
          return "vendor";
        },
      },
    },
  },
  server: {
    port: 5175,
    strictPort: false,
    proxy: apiProxy,
  },
  preview: {
    port: 5175,
    proxy: apiProxy,
  },
});
