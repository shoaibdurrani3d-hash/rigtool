# Tooner 2

A light, fully 2D app for cinematic cartoon story videos. Plan, decisions and stages: [`../TOONER2_PLAN.md`](../TOONER2_PLAN.md).
Stack: TypeScript + React + Zustand, WebGL2 renderer with worker rasterisers, Tauri 2 desktop shell.

```bash
npm install
npm run dev            # http://localhost:5200 in a browser
npm run tauri dev      # the desktop app (needs Rust; on Linux also the WebKitGTK dev packages)
npm test               # unit tests (vitest)
npm run build          # type check + production build into dist/
NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage0.cjs   # real-pointer browser test (dev server running)
```

Windows installer: built by `.github/workflows/tooner2-windows.yml` on every push and published as the pre-release `tooner2-latest-<branch>`.

Layout: `src/core` (scene graph, document ops, undo, file format), `src/render` (atlas, raster workers, WebGL2 renderer),
`src/modes` (the 7 modes, each its own lazily loaded bundle), `src/ui` (layout, viewport, panels, shortcuts), `src/platform` (files: Tauri or browser), `src-tauri` (desktop shell).
