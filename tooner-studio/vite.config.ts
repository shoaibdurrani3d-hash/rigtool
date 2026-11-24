import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// relative base so the built index.html loads from file:// inside Electron
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  test: { environment: "node", include: ["tests/**/*.test.ts"] }
});
