import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";

// the build's label, shown beside the logo (owner 2026-12-26: which build is open must be visible): the day it was built + the commit
const sha = (process.env.GITHUB_SHA ?? (() => { try { return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } })()).slice(0, 7);
const BUILD = `${new Date().toISOString().slice(0, 10)} · ${sha || "local"}`;

// Tauri expects a fixed port in dev and a relative base in the build.
export default defineConfig({
  plugins: [react()],
  base: "./",
  define: { __T2_BUILD__: JSON.stringify(BUILD) },
  clearScreen: false,
  server: { port: 5200, strictPort: true },
  build: { target: "es2022", sourcemap: false, chunkSizeWarningLimit: 600 },
  worker: { format: "es" },
  test: { environment: "node", include: ["tests/unit/**/*.test.ts"] },
} as never);
