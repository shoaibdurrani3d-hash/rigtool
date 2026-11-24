# Tooner 2: plan and architecture (read this before any Tooner 2 session)

Status: PLANNED (agreed with the owner 2026-11-24). Nothing is built yet.
Goal: a light, fast, fully **2D** app for cinematic cartoon story videos. Procedural environments, vector characters,
2D camera and lights, cartoon animation with overshoot. Style references: the owner's sheets (western / Kratos story
videos = cut-out puppet animation) and the "envi" set (flat vector night forests, lakes, towns, desert, campfire, silhouettes, grain, glow, haze).

## 1. Decisions

| Topic | Decision | Why |
|---|---|---|
| Language | **TypeScript** for the app, engine and UI | Fast loops (V8), best UI tools, runs in the browser too, existing Tooner code and tests can be reused |
| Desktop shell | **Tauri 2** (Rust shell, the system WebView: WebView2 on Windows) | Much lighter than Electron (installer and RAM). Fallback: Electron, if a WebView problem cannot be solved |
| GPU | **WebGL2** now, behind a small interface so **WebGPU** can replace it later | WebGL2 works everywhere today, WebGPU is the future standard |
| Heavy maths later | Rust or C++ compiled to **WebAssembly**, only for measured hot spots (big scatters, simulation, tracing) | Native speed without rewriting the app (the Figma approach) |
| AI | **Python sidecar** process, started only when an AI feature is used | Python has the best AI tools; the editor never waits for it |
| Scripting | Python API through the sidecar later (e.g. `make_forest(area, seed)`, batch renders) | Python where it is strongest |
| File format | **Open, versioned JSON** scene + SVG / image assets; cache folder that can be deleted | The most future-proof choice: any part of the stack can change later |
| UI framework | React 18 + Zustand (as Tooner); the viewport is a GPU canvas outside React | Reuse, and React never sits in the drawing path |
| Where | Same repo, new folder `tooner2/`; Tooner Studio stays as it is | Reuse code, keep the Windows CI |

Defaults the owner can change: the name "Tooner 2", Windows first (macOS / Linux later), same repo.

## 2. Modes (the Blender-style architecture the owner asked for)

The app works in **modes**. Only the active mode's tools are loaded and running.

| Mode | What you do there |
|---|---|
| **Environment** | Place / paint / generate homes, buildings, trees, stones, mountains, water, sky; library and templates |
| **Look & Light** | Lights, shadows, fog, mist, rain, bloom, glow, volume light, colour grade, cartoon render presets |
| **Character** | Builder (type, style, clothes, props), face kit, pose / expression variants, rig |
| **Animate** | Timeline, keys, pose and clip library, direction guide, springs / overshoot, secondary motion |
| **Camera** | 2D camera moves, presets, saved custom presets, framing guides, live preview |
| **Export** | Video / PNG sequence / scene JSON, render quality |

How modes stay light:
1. **Lazy code.** Each mode is its own code bundle (dynamic `import()`), loaded the first time you enter it. Its workers start with it.
2. **Idle when you leave.** Leaving a mode stops its workers and timers. Its code stays in memory for a fast return, and is dropped if memory gets tight.
3. **One document.** All modes edit the same scene graph through commands (one undo history). No mode owns data, so switching never converts anything.
4. **Bake cache.** When you leave Environment / Look, every environment depth layer is **baked** to a GPU texture (with its static light). Character and Animate draw a few textures, not thousands of objects. Parallax and the camera still move them (a 2D transform per layer).
5. **Only what changed is redone.** Every node has a content hash (its parameters + seed + generator version). Coming back and editing one tree re-bakes only that tree's layer.
6. **Moving background parts** (wind in trees, water, fire, fireflies) are small live layers or pre-baked looping flipbooks, so they cost almost nothing while animating characters.
7. **Draw only on change.** The viewport redraws when something changes, and every frame only during playback or a drag.
8. **Memory budget.** Baked textures live in an LRU cache with a fixed GPU-memory budget; anything evicted is re-baked from the document.

## 3. Engine

- **Scene graph** (like the SVG DOM, extended): groups, shapes (paths with fills / strokes), images, text, **generator nodes**
  (parameters + seed -> child shapes, deterministic), characters, cameras, lights, effects. Every node has a **depth** (for parallax, haze, light).
- **Timeline**: tracks of keys on any property (transforms, opacity, path morph, camera, lights, effects), easing incl. spring / overshoot / bounce.
- **Renderer** (keeps everything vector until the user chooses to rasterise):
  - Each vector object is rasterised in **worker threads** (OffscreenCanvas, Tooner's vector / stroke code) at the size it has on screen,
    cached per object and re-rasterised only when its zoom bucket or its content changes. Export renders again at the export size, so vectors stay sharp at any resolution.
  - The **GPU** composites the layers: blend modes, parallax / camera, lights, shadows, then post effects (bloom, glow, fog, volume light, grain, colour grade) in float buffers.
  - The same renderer runs in the viewport, the preview and the export (as in Tooner: export = viewport).
- **Generators** run in a worker pool, seeded, with results cached by hash in the project cache.
- **Commands + undo** as patches; autosave; crash-safe save (write temp, then rename).

## 4. Features (owner's list, grouped by mode)

**Drawing and look (all modes)**
- Linear, radial and freeform gradients with on-canvas handles and live editing.
- Pattern fills and texture overlays (grain, paper, dots, hatching, stripes) as shaders in world units, so they stay resolution-independent.
- Blend modes tuned for flat cartoons: normal, multiply, screen, overlay, add, colour.
- Colour harmony tools (complementary, analogous, triadic) and one-click palette extraction from imported SVGs (fills weighted by area); **palette swap** to recolour a whole scene.
- Align and distribute; guides, grids, snapping to points, edges, centres and other objects (spatial index so snapping stays fast).
- Context-sensitive property panels (shape, layer, generator, character, camera, light).
- Fully customisable keyboard shortcuts (a keymap per mode, conflict check, editor screen).
- Component library (characters, environments, effects) and a template gallery from the references:
  mountain silhouettes, desert with palms / cacti, night balloons / lanterns, volcanic, forest, lake at night, campfire, town skyline.

**Environment**
- Library of houses, buildings, trees, stones, mountains, water, clouds, stars; or generate them.
- Place by drawing an area or with a scatter brush; the generator fills it.
- Natural variation in shape, size, colour and light, always inside the scene palette, with depth haze (further = lighter, closer to the sky colour). Sizes, spacing and randomness come from per-asset rules, so no manual tweaking is needed.
- Effects: wind / sway, drag, gravity, waves, rope and cloth (cheap 2D springs, not a real cloth solver), rain, snow, smoke, fire, fireflies, particles.
- Alpha image -> clean vector (own tracing based on the 14Q outline code, or imagetracerjs (public domain); not potrace, which is GPL).
- Depth slider and a side "depth view" to arrange layers; parallax preview.

**Look & Light**
- Light presets + bloom, fog, mist, cloudy, rainy, volume light / god rays, glow, shimmer.
- Shadow types: contact, cast (projected silhouette on the ground), drop, soft / hard, textured shadows (pattern-multiplied).
- "Cartoon render" presets: clean edges, soft glows, atmospheric gradients, grain.

**Character**
- Step by step: type (male / female / child / older) -> style (stick figure or flat 2D) -> clothes and props -> face kit
  (preset sets, PSD or SVG spritesheet upload, morph sliders like the Blender add-on).
- Pose and expression variants. Turning uses drawn views (front / 3/4 / side / back), not 3D.
- Reuse from Tooner: skeleton / FK / IK, face kit, the pose and animation library (665 poses / 164 clips), SVG import.

**Animate**
- Pose and clip library; direction guide to walk / run / stand in any direction.
- Sliders on body parts; in-betweening; bounce, up-down, wobble, overshoot, follow-through as controls.
- Make a pose by drawing simple shapes (stick lines -> skeleton).
- Timeline with keys for everything; graph editor later.

**Camera**
- Purely 2D camera (pan, zoom, roll, shake, focus) with live preview.
- Presets: zoom in / out, slide in / out, push, whip, angles via layering and framing; save your own presets.

**Export**
- Video (ffmpeg as a Tauri sidecar), PNG sequence, scene JSON for re-import or other tools.

## 5. Performance targets (to be MEASURED at each stage, on the owner's GTX 1660 Super and headless)
- Start-up under 2 s; idle memory under 300 MB; installer under 40 MB without AI models and ffmpeg.
- 60 fps pan / zoom / scrub at 1080p for a typical scene; playback with a baked environment at 60 fps.
- Mode switch under 300 ms after the first visit.
- These are targets, not promises: each stage reports the real numbers.

## 6. Stages (each stage = one or more sessions; each ends with a downloadable Windows build the owner can test)

| Stage | Content | Done when |
|---|---|---|
| 0 Skeleton | Tauri + Vite app, mode switcher with lazy loading, scene graph + undo + JSON save / load, worker rasteriser + GPU compositor, pan / zoom / select / move, property panel, shortcut system, CI build published as a GitHub release on every push | Open / save works; 1000 shapes pan at 60 fps; entering Environment loads no Character code (module log); numbers reported |
| 1 Look | Gradients (3 kinds), patterns, blend modes, grain, depth haze, glow / bloom, fog, volume light, cartoon presets, depth slider, basic 2D camera | A hand-built copy of the "blue campfire forest" reference is close side by side |
| 2 Environment | Generators + area / brush scatter (pine, leafy tree, palm, cactus, mountains, hills, rocks, houses, skyline, water + reflections, clouds, stars), palettes / harmony / extraction / swap, 5 templates, bake cache | 5 templates generate in a few seconds, every reroll differs, editing one object re-bakes only its layer |
| 3 Character | Builder, face kit port, variants, rig port, PSD / SVG import | Build both reference character styles (outlaw, chibi kid) |
| 4 Animate | Timeline for all channels, springs / overshoot, library port, direction guide, pose by drawing, secondary motion | Re-create a 10 s shot of the owner's video |
| 5 Camera + Light + FX | Camera presets, advanced shadows, wind / waves / rope / cloth, rain / snow / particles | A full 30 s scene with camera moves at 60 fps preview |
| 6 Export + AI | Video export, image -> vector, Python AI sidecar, scripting API | Export matches the preview; trace an alpha image to clean vector |

## 7. Working rules for Tooner 2 (in addition to section 0 of the notes)
- Every feature gets a real-pointer Playwright test that fails before and passes after; screenshots go in `tooner2/docs/shots/<stage>/`.
- Every stage is compared with a reference image from the owner's sheets, side by side.
- Every stage reports speed and memory numbers.
- The owner gets a link to a Windows build at the end of every stage (CI publishes a release on push, so the Actions storage quota does not matter).

## 8. Honest risks
- **Art quality** is the biggest risk: code-made art looks cheap without strong defaults. Generators need curated shapes, palettes and per-asset rules; characters start from well-drawn parts with code doing variation, rigging and motion.
- **Scope**: the full list is years of work for a team. The stages deliver usable pieces early; later stages may change after the owner tests earlier ones.
- **WebView differences** (Tauri): WebView2 on Windows is Chromium-based and fine; macOS / Linux WebViews need testing. Electron is the fallback.
- **Freeform gradients, textured shadows and cloth** are approximations tuned for cartoons, not physically exact.
