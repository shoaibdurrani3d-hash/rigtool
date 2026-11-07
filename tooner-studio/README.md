# Tooner Studio

A Windows desktop app for rigging and animating characters for YouTube videos. It's the standalone successor to the StickRig After Effects panel, and shares its pose and animation library.

## Phase 1 (this version)

- **Characters:** Man, Woman, Old Man and Child stick characters on a **3D skeleton**. Turn them to any angle (*Facing*), move them in depth, and side/front poses turn the body automatically.
- **Library:** 665 poses and 164 animations with search and thumbnails. Click to add at the playhead on the selected character.
- **Timeline:** clips per character. Drag to move, drag the right edge to trim, with blends between clips (smooth, snappy, overshoot, bouncy, elastic, anticipate), speed, mirror and forward travel synced to stride.
- **3D camera:** orbit, tilt, roll, dolly, field of view, target and shake, all keyframeable. Presets: Orbit 360°, Swing, Dolly In, Pull Back, Crane Up. Camera mode (**C**): drag to orbit, Shift+drag to pan, mouse wheel to dolly.
- **Backgrounds:** import PNG, JPG, WebP or SVG at any depth, with automatic parallax.
- **Projects:** `.tooner` files, with images embedded. Unlimited undo/redo.
- **Export:** PNG sequence with transparency (best for After Effects 2020), **ProRes 4444 with alpha**, MP4 (H.264), WebM (VP9 with alpha) or GIF, via bundled FFmpeg.

Shortcuts: Space = play, ←/→ = frame step, Home = start, Ctrl+Z / Ctrl+Y = undo / redo, Delete = delete, Esc = deselect, C = camera mode.

## Get the Windows app

Every push builds the installer and a portable zip on a Windows machine (GitHub Actions, *Tooner Studio - Windows build*). Open the run in the **Actions** tab and download **ToonerStudio-Windows** from *Artifacts*:
- `ToonerStudio-Setup-x.y.z.exe`: the installer.
- `Tooner Studio-x.y.z-win.zip`: portable. Unzip it and run `Tooner Studio.exe`.

## Development

```
npm install
npm run dev        # browser preview (export needs the desktop app)
npm start          # desktop app (after npm run build)
npm test           # engine tests (vitest)
npm run e2e        # drives the real Electron app under xvfb, exports and checks videos
npm run dist:win   # Windows installer (on Windows; on Linux it needs Wine)
```

```
src/core/       shared StickRig engine, generated from ../src by scripts/sync-core.mjs
src/engine/     3D skeleton, camera, timeline, renderer, project model (no UI)
src/ui/         React UI: toolbar, library, viewport, inspector, timeline, export
electron/       main process: window, file dialogs, FFmpeg export
tests/          engine unit tests + Electron end-to-end test
```
