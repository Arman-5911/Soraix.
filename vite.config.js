import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { apiHandler } from "./server/api.mjs";
try {
  process.loadEnvFile();
} catch {}
const liveApi = {
  name: "soraix-live-api",
  configureServer(server) {
    server.middlewares.use(apiHandler);
  },
  configurePreviewServer(server) {
    server.middlewares.use(apiHandler);
  },
};
// No application environment variables are required in the browser bundle.
// An empty prefix list disables VITE_* exposure (built-in MODE/DEV still work).
export default defineConfig({
  envPrefix: [],
  plugins: [react(), liveApi],
  server: { host: "0.0.0.0", port: 3000, allowedHosts: true },
  preview: { host: "0.0.0.0", port: 3000, allowedHosts: true },
  build: {
    target: "es2020",
    cssMinify: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("/node_modules/react/") ||
            id.includes("/node_modules/react-dom/") ||
            id.includes("/node_modules/react-router/") ||
            id.includes("/node_modules/react-router-dom/") ||
            id.includes("/node_modules/scheduler/")
          ) {
            return "react-vendor";
          }
          if (id.includes("/node_modules/lucide-react/")) {
            return "icons";
          }
        },
      },
    },
  },
});
