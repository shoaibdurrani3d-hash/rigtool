# Tooner 2: plan and architecture (read this before any Tooner 2 session)

Status: Stage 0 (skeleton), Stage 1 (Look) and Stage 2 (Nature + motion) DONE 2026-11-24 in `tooner2/` (details and numbers: TOONER_PROJECT_NOTES.md section 3). Stage 3 parts 1-3 DONE (My library, water + fire, buildings + props + City / Town / Park quick scenes). Stage 3 part 4a DONE (Lights 2.0: sun rim + point / spot lights + linking + halos + auto lamp light, 9 light setups from the references, depth sort across generators). Round 2 DONE (layer order, lock inheritance, layers as pieces with every tool, texture fills + custom patterns, library categories with kinds, new mountain / lake / fire kinds). Part 4b DONE (3/4 ground plane with Ground tool + grid, 6 templates). Stage 3 complete. Next: Stage 3c keyframes (every property keyframable) per the plan.
Goal: a light, fast, fully **2D** app for cinematic cartoon story videos. Procedural environments, vector characters,
2D camera and lights, 2D VFX, cartoon animation with overshoot. Easy to use, high-quality results without manual tweaking.
Style references: the owner's sheets (western / Kratos story videos = cut-out puppet animation) and the "envi" set
(flat vector night forests, lakes, towns, desert, campfire, silhouettes, grain, glow, haze, smoke, light rays).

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

## 2. Seven modes (Blender-style: only the active mode is loaded and running)

| # | Mode | What you do there |
|---|---|---|
| 1 | **Environment** | Generate / paint / place trees, grass, flowers, stones, mountains, houses, skylines, water, skies; library and templates; image to vector; motion on scenery (wind, water, fire) |
| 2 | **Look & Light** | Lights, shadows, fog, mist, rain mood, bloom, glow, volume light, colour grade, cartoon render presets, palette moods |
| 3 | **Character** | Builder (type, style, clothes, props), face kit, pose / expression variants, automatic rig |
| 4 | **Animate** | Timeline, keys, pose and clip library, direction guide, springs / overshoot, secondary motion |
| 5 | **VFX** | 2D effects: fire, smoke, sparks, embers, explosions, magic, dust, rain, snow, fireflies, lanterns, speed lines, impact frames, flashes, shockwaves, splashes, trails, transitions |
| 6 | **Camera** | 2D camera moves, presets, saved custom presets, framing guides, live preview |
| 7 | **Export** | Video / PNG sequence / scene JSON, render quality |

How modes stay light:
1. **Lazy code.** Each mode is its own code bundle (dynamic `import()`), loaded the first time you enter it. Its workers start with it.
2. **Idle when you leave.** Leaving a mode stops its workers and timers. Its code stays in memory for a fast return, and is dropped if memory gets tight.
3. **One document.** All modes edit the same scene graph through commands (one undo history). No mode owns data, so switching never converts anything.
4. **Bake cache.** When you leave Environment / Look / VFX, every static depth layer is **baked** to a GPU texture (with its static light); looping motion is baked to a short seamless flipbook (section 5). Character and Animate draw a few textures, not thousands of objects. Parallax and the camera still move them (a 2D transform per layer).
5. **Only what changed is redone.** Every node has a content hash (its parameters + seed + generator version). Coming back and editing one tree re-bakes only that tree's layer.
6. **Draw only on change.** The viewport redraws when something changes, and every frame only during playback or a drag.
7. **Memory budget.** Baked textures live in an LRU cache with a fixed GPU-memory budget; anything evicted is re-baked from the document.

## 3. Engine

- **Scene graph** (like the SVG DOM, extended): groups, shapes (paths with fills / strokes), images, text, **generator nodes**
  (parameters + seed -> child shapes, deterministic), characters, cameras, lights, emitters (VFX), motion modifiers. Every node has a **depth** (parallax, haze, light).
- **Timeline**: tracks of keys on any property (transforms, opacity, path morph, camera, lights, effects, modifier settings), easing incl. spring / overshoot / bounce.
- **Renderer** (keeps everything vector until the user chooses to rasterise):
  - Each vector object is rasterised in **worker threads** (OffscreenCanvas, Tooner's vector / stroke code) at the size it has on screen,
    cached per object and re-rasterised only when its zoom bucket or its content changes. Export renders again at the export size, so vectors stay sharp at any resolution.
  - The **GPU** composites the layers: blend modes, parallax / camera, motion deformations (section 5), lights, shadows, then post effects (bloom, glow, fog, volume light, grain, colour grade) in float buffers.
  - The same renderer runs in the viewport, the preview and the export (as in Tooner: export = viewport).
- **Generators** run in a worker pool, seeded, with results cached by hash in the project cache.
- **Commands + undo** as patches; autosave; crash-safe save (write temp, then rename).

## 4. Features for all modes (drawing, look, workflow)
- Linear, radial and freeform gradients with on-canvas handles and live editing.
- Pattern fills and texture overlays (grain, paper, dots, hatching, stripes) as shaders in world units, so they stay resolution-independent.
- Blend modes tuned for flat cartoons: normal, multiply, screen, overlay, add, colour.
- Colour harmony tools (complementary, analogous, triadic) and one-click palette extraction from imported SVGs (fills weighted by area); **palette swap** to recolour a whole scene.
- Align and distribute; guides, grids, snapping to points, edges, centres and other objects (spatial index so snapping stays fast).
- Context-sensitive property panels (shape, layer, generator, character, camera, light, emitter, modifier).
- Fully customisable keyboard shortcuts (a keymap per mode, conflict check, editor screen).
- Component library (characters, environments, effects) and a template gallery (section 7).
- Depth slider and a side "depth view" to arrange layers; parallax preview.
- Keep everything vector until the user chooses to rasterise; export the scene as JSON.

## 5. Motion system: cheap moving parts (scenery and anything else)

**Motion modifiers** can be stacked on any object, group or generated area. They run on the GPU as deformations / transforms
(no re-rasterising), are seeded per instance (no two trees move the same), and every setting is keyable.
The scene has one **wind field** (direction, strength, gusts that travel across the scene) and one **gravity** (direction, strength) that modifiers can follow.

| Modifier | What it does | Main settings |
|---|---|---|
| **Wind sway** (trees, bushes, grass, flowers, flags, hair) | Bends from the root to the tip; gusts roll across the scene as a wave, so neighbours move one after another | strength, gust size, gust speed, stiffness (bend curve root -> tip), follow scene wind, flutter (fast small leaf shake), seed |
| **Grass field** | Instanced blades / clumps bending in the wind field; a character walking through pushes them aside | density, blade height range, bend, push radius, colour range |
| **Fire flicker** | Flame shape distorted by rising noise, tips licking upward, core / edge colour ramp, scale pulse; drives its light's brightness with the same noise so the glow flickers in sync; optional embers + smoke links | height, speed, turbulence, tip sharpness, colours, light link strength, embers on / off |
| **Water flow** | Flowing ripple lines and sparkles scroll along the flow, edges wave, reflections of everything above with ripple distortion and fade; shoreline foam lines; ripple rings | type (calm lake, river, waterfall, ocean waves), flow direction / speed, ripple size, sparkle amount, reflection strength / blur, foam |
| **Gravity + drag** (secondary motion) | Parts lag behind their parent with a spring, droop with gravity, slow down with air drag, overshoot and settle | stiffness, damping, gravity amount, drag, overshoot, max angle |
| **Chain / rope / cloth strip** | Verlet chain (hair, ropes, tails, banners, capes, puppet strings): gravity, drag, wind, ground collision | segments, stiffness, gravity, drag, wind response, pinned points |
| **Float / bob** (boats, lanterns, balloons) | Up-down plus small tilt, phase from position | height, speed, tilt |
| **Pulse / twinkle / glow** (stars, windows, magic) | Brightness or size breathing, random twinkle | amount, speed, randomness |
| **Drift** (clouds, fog, mist layers) | Endless seamless movement at the layer's parallax speed | speed, direction, loop length |
| **Spin / path follow** (wheels, windmills, birds, boats) | Rotation or movement along a drawn path | speed, ease, orient to path |
| **Line boil** | Hand-drawn "boil": outlines wobble slightly on 2s / 3s like traditional animation | amount, frame step |

Shared settings on every modifier: speed, phase, randomness, **stepped timing** (on 1s / 2s / 3s for a hand-made feel), fade in / out, loop length (for seamless baking).
**Presets**: Gentle breeze, Windy, Storm, Campfire, Torch, Candle, Calm lake, River, Waterfall, Ocean, Floating lanterns, Fireflies, Drifting clouds, Puppet strings.
When the environment is baked (section 2), looping modifiers are baked into a seamless flipbook of their loop length, so playback stays cheap.

## 6. Image to vector (Environment mode, also usable everywhere)

Goal: Illustrator-class tracing that turns any image into clean, editable vector shapes, sharp or smooth as the user wants.
1. **Input**: PNG with alpha, JPG, any image, or an alpha mask; drag and drop or paste.
2. **Prepare**: optional upscale (2x / 4x; AI upscaler through the sidecar for small images), noise clean-up, colour reduction to N colours
   (k-means in Lab colour space, or a picked palette / the scene palette), alpha threshold and edge softness.
3. **Trace**: sub-pixel outlines (marching squares on the anti-aliased edges, holes kept).
4. **Fit**: corner detection, then straight lines where the edge is straight and cubic Béziers elsewhere (error-bounded curve fitting),
   smooth joins tangent-continuous, real corners kept sharp.
5. **Settings** (live preview in a worker, side by side or overlay with the error shown):
   - Style: **Sharp** (keep corners), **Smooth** (rounded), **Auto**
   - **Smoothing** amount, **corner angle** threshold, **fit tolerance** (px), **simplify** (fewer points)
   - Remove specks (minimum area), fill small holes
   - Colours: count, merge similar, stacked layers or cut-out pieces
   - Snap straight lines to 0 / 45 / 90 deg (buildings, props), detect circles / ellipses / rectangles and replace them by exact shapes
6. **Output**: clean paths grouped and named by colour, ready to edit, rig, or save as a library component. Point count and max error are shown.
7. The same fitting powers a **Smooth shape** tool for any existing vector (re-fit with the smoothing slider).
Own TypeScript implementation (building on the 14Q outline code); moved to WebAssembly if it is slow. Not potrace (GPL).

## 7. Art-quality system (the biggest risk, designed in from the start)

Principle: **random, but designed**. Randomness always moves inside rules that come from good illustration practice, so every reroll looks intentional.

**7.1 Style kits (the "look DNA").** Every generator draws through the active kit, so a scene is coherent:
outline (none / thin dark / coloured), corner rounding, shading model (flat + one shadow tone + rim, top-to-bottom gradient, facets), grain / paper texture,
shape language (round / angular / geometric), detail level. Starter kits from the references: **Night Flat Grain** (envi set), **Western Story** (owner's video),
**Kids Cartoon** (chibi), **Silhouette Dusk** (bike / rider gifs), **Bold Flat Poster** (volcanic battle gif).

**7.2 Palette moods.** A mood = sky gradient stops, ground, foliage family, accent light, shadow colour, fog colour.
Moonlit blue, Purple dusk, Campfire night, Desert sunset, Volcanic red, Golden hour, Misty morning, Snow night, Neon town.
**Depth haze is automatic**: each depth band moves toward the fog colour and loses contrast; foreground framing goes dark (as in every reference).
Colour jitter only inside the mood's ranges; palette swap recolours the whole scene.

**7.3 Generators (shape grammars, each with its own size / spacing / variation rules and level of detail by distance).**
- **Trees**: pine / fir (tiers), round leafy (lobes), poplar, birch, palm, cactus, dead tree, bushes. Height, lean, crown asymmetry, tier count; lit side, shadow side and rim from the light direction; far trees become simple silhouettes, near trees get detail.
- **Grass and flowers**: clumps and meadows by brush density; flowers with petal count / shape (round, star, tulip, bell), stem bend; all wind-ready.
- **Stones and rocks**: blob outlines with 2-3 facet tones (lit / mid / dark), moss caps, clusters, cliffs and boulders.
- **Mountains and hills**: ridge lines from layered noise in styles (sharp peaks, round hills, mesas, dunes), snow caps, stacked ranges with haze; volcano with glow and smoke.
- **Houses and buildings**: grammar = footprint -> walls -> roof (gable, hip, flat, dome, tower) -> windows grid (at night some windows glow warm, at random) -> doors, chimneys with smoke.
  Styles: cottage, western saloon / bank, colonial mansion, medieval town, middle-eastern towers, modern skyline; skyline generator for distant cities.
- **Skies**: gradient per mood, stars (density, twinkle, milky-way band, shooting stars), moon (phase, glow, halo), sun with rays, clouds (flat layered puffs, streaks, cartoon cumulus) that drift, aurora.
- **Water**: lake, river along a path, ocean bands, waterfall, shoreline; animated by the Water flow modifier with reflections of the scene.
- **Props**: campfire, tent, lanterns, fences, signposts, logs, barrels, crates, boats, wagons, sky lanterns / balloons.

**7.4 Placement that looks natural.** Seeded blue-noise (Poisson-disk) scatter: no clumps, no overlaps, no grid feel; objects grouped in clusters with clearings;
size follows depth; "hero" objects vs filler; every instance is generated (nothing is a repeated copy). **Reroll** per object or area, **Lock** favourites, **Variation** slider.

**7.5 Composition helpers.** Automatic depth bands (sky, far, mid, near, foreground framing), foreground framing generator (dark leaves / trunks at the edges),
focal light (campfire / window / moon glow), rule-of-thirds and safe-area guides, "balance" check that warns when one side is empty or crowded.

**7.6 Templates (one click, then reroll / edit)**: Campfire forest night, Moonlit lake with boat, Lantern mountain lake, Night town, Skyline over river,
Desert night with cacti, Purple dusk lake, Volcanic battle, Western desert, Snow forest, Saloon / bank interior, Ranch at sunset.

**7.7 Characters.** Parametric body templates per style (stick figure, flat chibi, flat realistic like the outlaws) with sliders (height, build, age);
clothes as layered parts fitted to the template (shirt, vest, coat, pants, boots, hats, bandana, armour), props snap to the hands; hair / beard generators;
skin and clothes colours from the scene mood. Parts are generated on the template skeleton, so the **rig is automatic** (no binding step).
Base parts are drawn with care (curated curves), generators vary them; face kit sets, PSD / SVG spritesheet import and morph sliders.

**7.8 Quality bar.** Every generator and template is compared side by side with a reference image before it is called done; screenshots are kept per stage.

## 8. Mode features (beyond sections 4-7)

**Look & Light**: light presets + bloom, fog, mist, cloudy, rainy, volume light / god rays, glow, shimmer. Shadow types: contact, cast (projected silhouette on the ground),
drop, soft / hard, textured shadows (pattern-multiplied). "Cartoon render" presets: clean edges, soft glows, atmospheric gradients, grain.
Lights can be linked to motion (fire flicker, lightning flash).

**Character**: step by step: type (male / female / child / older) -> style (stick figure or flat 2D) -> clothes and props -> face kit
(preset sets, PSD or SVG spritesheet upload, morph sliders like the Blender add-on). Pose and expression variants. Turning uses drawn views
(front / 3/4 / side / back), not 3D. Reuse from Tooner: skeleton / FK / IK, face kit, the pose and animation library (665 poses / 164 clips), SVG import.

**Animate**: pose and clip library; direction guide to walk / run / stand in any direction; sliders on body parts; in-betweening; bounce, up-down, wobble,
overshoot, follow-through as controls (the Gravity + drag modifier on body parts); make a pose by drawing simple shapes (stick lines -> skeleton); timeline with keys for everything; graph editor later.

**VFX**: emitters and shape effects in the same style kits (flat shapes, not realistic sprites): fire, smoke puffs (round flat clouds like the volcanic gif), sparks, embers,
explosions, magic, dust, rain, snow, fireflies, floating lanterns, speed lines, impact frames, flashes, shockwaves, splashes, trails, ink / shape transitions.
Settings: rate, lifetime, size over life, colour over life, gravity / drag / wind response, spin, burst vs continuous, stepped timing. Presets per effect; effects can drive lights.

**Camera**: purely 2D camera (pan, zoom, roll, shake, focus / depth blur) with live preview. Presets: zoom in / out, slide in / out, push, whip, angles via layering and framing; save your own presets.

**Export**: video (ffmpeg as a Tauri sidecar), PNG sequence, scene JSON for re-import or other tools.

## 9. Performance targets (to be MEASURED at each stage, on the owner's GTX 1660 Super and headless)
- Start-up under 2 s; idle memory under 300 MB; installer under 40 MB without AI models and ffmpeg.
- 60 fps pan / zoom / scrub at 1080p for a typical scene; playback with a baked environment and motion loops at 60 fps.
- Mode switch under 300 ms after the first visit.
- These are targets, not promises: each stage reports the real numbers.

## 10. Stages (each stage = one or more sessions; each ends with a downloadable Windows build the owner can test)

| Stage | Content | Done when |
|---|---|---|
| 0 Skeleton | Tauri + Vite app, 7-mode switcher with lazy loading, scene graph + undo + JSON save / load, worker rasteriser + GPU compositor, pan / zoom / select / move, property panel, shortcut system, CI build published as a GitHub release on every push | Open / save works; 1000 shapes pan at 60 fps; entering Environment loads no Character code (module log); numbers reported |
| 1 Look | Gradients (3 kinds), patterns, blend modes, grain, depth haze, glow / bloom, fog, volume light, style kits + palette moods, cartoon presets, depth slider, basic 2D camera | A hand-built copy of the "blue campfire forest" reference is close side by side |
| 2 Nature + motion | Trees, grass, flowers, stones, mountains, skies; blue-noise area / brush scatter; reroll / lock / variation; wind field + Wind sway, Grass field, Drift, Twinkle; bake cache + motion flipbooks | Forest / meadow / mountain scenes generate in seconds, every reroll differs, wind plays at 60 fps after baking |
| 3 Water, buildings, templates + ground-plane view | Water flow + reflections, fire flicker, houses / buildings / skylines, props, composition helpers, palette tools, 8+ templates. **Ground-plane (3/4 top-down) view** (owner, round 2): a scene "view" setting (side view as now, or 3/4 view with a horizon line + ground tilt); generators place items ON the ground plane in that view (size / depth / overlap from distance to the horizon, grass and rocks all round a point); props (tent, chair, logs, campfire, boat) drawn in 4-8 facing directions (front / back / side / 3-4) so each can face any way; ground painting (clearings, dirt paths, worn patches, lit pools under fires); lakes / ponds as shapes with shore, reflections and ripples; "scatter around a point / object" . **My library** (owner, round 3): import your own art (SVG from Illustrator, or "save selection as asset" in Tooner; PNG through image-to-vector in Stage 4); set the ground point, colour slots (recolour by theme), variants; then every generator, symbol tool, shadow, edge style and wind works on it | Each template matches its reference image in look side by side; the owner's camp reference (tent, fire, chair, lake, grass all round, 3/4 view) can be built from the library; an imported SVG tree scatters, sways and casts its own shadow |
| 3b Lights 2.0 + moods (owner, round 3) | Light OBJECTS instead of fixed look sliders: any number of lights (sun / directional, point, spot, rim / back light, area glow), each with colour, intensity, radius / falloff, cast shadows on / off, rim light on the edges that face it; light linking (each light lists which objects / groups / depth ranges it lights or skips); Blender add-on style setups (3-point, moon + campfire, golden back light, night street...), lights drawn as handles you drag in the viewport; save the whole lighting + look + palette as YOUR mood (library, reusable) | The campfire reference lit by a fire light + moon light, with light linking, matches the reference light story |
| 3c Keyframes core (owner, round 3) | EVERY property keyframable: a key diamond next to each property (inspector, generator, look, lights, camera, wind), tracks by property path, timeline strip with scrub / keys / ease presets (incl. overshoot, bounce); colours blend, switches step | Any slider in the app can be animated and plays back; the file keeps the keys (moved forward from Stage 6, which then adds character channels / springs / chains on top) |
| 4 Image to vector | Full tracing pipeline (section 6) + Smooth shape tool | Clean sharp and smooth results on a test set (logos, painted shapes, photos of objects) with point counts and error reported |
| 5 Character | Body templates (stick, chibi, realistic), clothes / props / hair, automatic rig, face kit port, variants, PSD / SVG import | Build the outlaw and the chibi kid from the owner's video |
| 6 Animate | Timeline for all channels, springs / overshoot, Gravity + drag and chains on body parts, library port, direction guide, pose by drawing | Re-create a 10 s shot of the owner's video |
| 7 VFX + Camera | Emitters and shape effects with presets, camera presets, advanced shadows, line boil | A full 30 s scene with fire, smoke, rain and camera moves at 60 fps preview |
| 8 Export + AI | Video export, AI upscale for tracing, Python sidecar, scripting API | Export matches the preview; a script builds a scene from a text description of places / mood |

## 10b. Owner round 6 (2026-11-29): next phases after the story system
1. **Timeline pro**: box-select keys, Space = play (timeline focused), S = scale keys, keys under the playhead highlighted, Ctrl+wheel zoom, Bezier handles in the graph, easing presets with settings (overshoot, elastic, bounce, anticipate, smooth), ghost frames (onion skin), per-layer motion blur.
2. **Modifier fixes + Warp**: Example button + "what it needs" note per modifier, Wind on any object, modifier anchors / centres selectable + draggable + keyable on the canvas, rotatable keyable bounce floor, Time freeze modifier, Warp group (Illustrator: Arc, Arc Lower / Upper, Arch, Bulge, Shell Lower / Upper, Flag, Wave, Fish, Rise, Fisheye, Inflate, Squeeze, Twist; bend + H / V distortion, keyable).
3. **Sun / time of day + gradients**: 6 am - 6 pm time slot with colour temperature driving sun position, sky, light colour, shadow length / direction, haze for the whole scene; keyed time = timelapse. Gradient across a multi-selection (one gradient over all) or per object, with direction; same for generators.
4. **Depth view layers + masks**: insert gradient layers (angle, range, colour stops with alpha) and lights (point, area, portal) between depth layers; object masks (clip / invert / alpha / luma) on any object or layer; bump mask for texture detail.
5. **Generators + Physics 2**: density, near / far size, clusters, shadow size, near / far; shadow receiver layer (an object on a chair shadows the chair); exact-shape collisions, point (soft body) jiggle, **Shatter** with piece styles (shards, voronoi, bricks, splinters, chunks, dust) and mixed styles, size variation, life, power, gravity, spin, fade.
6. **Text Motion Designer** (banners): text layers (font, outline, shadow, gradient), per letter / word / line animations, a **preset + transitions library**, its own **background shapes builder** (advanced: shape stacks, patterns, gradients, animated shapes), banner sizes, export video / GIF / PNG.

## 11. Working rules for Tooner 2 (in addition to section 0 of the notes)
- Every feature gets a real-pointer Playwright test that fails before and passes after; screenshots go in `tooner2/docs/shots/<stage>/`.
- Every stage is compared with a reference image from the owner's sheets, side by side (section 7.8).
- Every stage reports speed and memory numbers.
- The owner gets a link to a Windows build at the end of every stage (CI publishes a release on push, so the Actions storage quota does not matter).

## 12. Honest risks
- **Art quality** stays the biggest risk even with section 7: the rules and curated base shapes are most of the work, and they will need several rounds of the owner's feedback per asset type.
- **Scope**: the full list is years of work for a team. The stages deliver usable pieces early; later stages may change after the owner tests earlier ones.
- **WebView differences** (Tauri): WebView2 on Windows is Chromium-based and fine; macOS / Linux WebViews need testing. Electron is the fallback.
- **Freeform gradients, textured shadows, cloth / rope and water** are cartoon approximations, not physically exact.
- **Tracing photos** (not flat art) into clean shapes depends on colour reduction; flat art and alpha shapes will trace much better than photos.
