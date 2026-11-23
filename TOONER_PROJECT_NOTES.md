# Tooner project notes (read this first in every new session)

## 0. Working rules (always follow; set by the owner to save credits)
- Make only the change that was asked for. Keep it small and focused.
- Do NOT run the full test suite (`npm test`, `npm run e2e`) or browser / Electron tests unless the owner asks.
  If a check is really needed, run only the one test file that covers the changed code (e.g. `npx vitest run tests/phase14c.test.ts`) plus `npx tsc --noEmit` if types changed.
- Do NOT re-verify features that were not part of the request, and do not build the Windows installer unless asked.
- Keep replies short: what changed, which file(s), what was (not) tested.
- One feature or fix batch per session. Batch related small changes into one message. For a new feature, the owner starts a NEW session; read this file for context instead of exploring the whole repo.
- Say plainly if something was NOT tested, so the owner can decide whether to run the full tests.

Repo: `shoaibdurrani3d-hash/rigtool`. `main` only holds the old **StickRig** After Effects script.
All Tooner work lives on `claude/*` branches.

## 1. Tooner Studio (Electron + React + three.js app) — ACTIVE
- Code: `tooner-studio/` (src/engine, src/ui, src/face, src/facekit, src/facerig, src/story, electron/).
- Latest app code: branch `claude/tooner-studio-phase13` (v0.13.0, 2026-11-14).
  The same `tooner-studio/src` is also on `claude/tooner-blender-20` (no differences).
- Phases done: 1, 2, 3, 3.5, 4, 4.5, 5, 6, 6.1, 6.5, 6.6, 7, 7.5–7.8, 8, 8.1, 9, 9.5, 10a–10e, 11a–b, 12a–b, 13.
  Each phase has an e2e test: `tooner-studio/tests/e2e-phase*.mjs`.
- Run: `cd tooner-studio && npm install && npm run dev` (Electron: `npm start`, Windows build: `npm run dist:win`).

### Next: 2D-only direction (Phase 14 "Living backgrounds")
Goal: purely 2D cartoon work, but backgrounds feel alive.
- 14A Parallax layers (DONE, v0.14.0a: image layer "Fixed to the screen" has Parallax depth + Extra size; `src/engine/parallax.ts`, `tests/phase14a.test.ts`): a Depth value on each background/image layer; the 2D camera pan/zoom moves
  each layer by its depth (sky ×0.05 … foreground ×1.3). A 2D-only mode that hides 3D tools.
- 14B Ambient motion (DONE: sway, bend sway (mesh), pulse, flicker, twinkle, drift, loop along a path; on images, props, shapes, characters, rigs; `src/engine/ambient.ts`, Ambient motion box in the Inspector; path = any Shape layer, hidden as a guide). Limits: bend is a mesh only on pictures (others rock); not applied in the GPU card pass (camera turned off front); 3D-model props and held props skip it.
- 14C Split one painted background into layers.
  STAGE 1 DONE (manual): image panel "✂ Cut out a part…" (lasso / brush / eraser, widen + soft edge, fill sideways / up-down / smooth / AI);
  `src/engine/cutout.ts`, `src/ui/CutoutDialog.tsx`, tests/phase14c.test.ts. Cover backgrounds now stack by parallax depth (render.ts `backs`).
  STAGE 2 DONE in code, NOT yet run with the real models (the build container could not reach Hugging Face, and has no GPU):
  "✨ Auto split…" (depth model -> 2-6 depth bands -> layers far to near, holes filled) and AI fill (LaMa) in the cut-out dialog.
  Runner: `electron/ai.cjs` (onnxruntime-node; DirectML first on Windows, CPU fallback; models in <userData>/models; download or "Choose file…");
  IPC in main.cjs / preload.cjs / `bridge.ai`. App side: `src/engine/aiModels.ts` (depth + LaMa pre/post), `autosplit.ts` (bands + split), `src/ui/AiModels.tsx`, `AutoSplitDialog.tsx`.
  Tested with stand-in ONNX models (tests/fixtures/*.onnx, tests/phase14c2/3.test.ts). TO VERIFY ON THE USER'S PC: the two model URLs in ai.cjs
  (onnx-community/depth-anything-v2-small, Carve/LaMa-ONNX), their real input/output names + value ranges, DirectML working on the GTX 1660 Super, `npm run dist:win` packaging of onnxruntime-node (asarUnpack set in package.json).
  Still to do: click-to-select objects with SAM (stage 2b), per-object (not just per-depth) splitting.
- 14E SVG as vector layers (DONE in code, unit-tested only): toolbar "+ SVG layers" / Library "SVG as vector layers…" / Add menu (`src/ui/svgLayersFlow.ts`).
  `src/engine/vectorLayers.ts`: importSvgLayers (top-level groups -> layers, loose shapes -> one layer named after the file; uses `prepSvg` split out of `rig/svg.ts` importSvg),
  vectorLayersFromSvg (cover-fit placement, "parallax depth from order" 0.1 … 1.3), shapeAt (keys + depth + shape keys at t).
  ShapeLayer got optional `looks` + `pathLook` (per-path appearance; geometry stays in `paths`, so Direct Select / Pen / corner tools work unchanged),
  `tracks`/`trackAnim` (x y z rot scale opacity depth, "shape.<key>" weights), `opacity`, `depth` (turned into a real z + size that looks the same at the camera's REST framing, `camera.base`),
  `unlit`, `shapeKeys` ({paths}). Old shape layers without them: shapeAt returns the same object (drawn as before). Inspector: `src/ui/VectorLayerPanel.tsx`.
  Test: `tests/phase14e-svg.test.ts` (phase14e.test.ts was already the export-quality test). Example: `examples/assets/layered-scene.svg`.
  NOT tested in the app/browser: the import dialog, the panel, timeline rows, viewport click-to-pick, render of the looks.
- 14F "shots work" (DONE in code, unit-tested only; branch `claude/tooner-studio-phase14f`; fixture `examples/assets/shot-night-yard.svg`, tests `tests/phase14f-{camera,light,gizmo,split}.test.ts`):
  (1) camera: `shapeScreenPaths` (render.ts) projects only the layer's centre and draws the art as a 2D similarity (scale by perspective, turned by layer rotation and the camera's ROLL, `Projector.roll`): no shear / squash, never culled. Overscan = `ShapeLayer.bleed` (frame-sized backdrop rects marked at import, `bleedMasks`) grown at render time to cover the frame for the current camera (`bleedPaths` + `frameInLayer` in vectorLayers.ts; gradients re-based, `rebasePaint`).
  (2) lights: `src/engine/vectorLight.ts` (`shapeLighting`: object = full band/rim/cast shadow, backdrop = tint, none = emissive) feeds the existing lightBuffer/castShadow; `LitAnchor.full` = no crop; `ShapeLayer.litAs/noCast/unlit` (panel); emissive names (sky, moon, torch...) import as unlit. Only layers with `looks` use it; old shape layers keep the old tint. `shadowQuad`, `litColor` = pure helpers. Point-light falloff by depth = lightBuffer's existing distance falloff (not separately tested).
  (3) gizmo: Viewport shows gizmo3d for a selected shape (Select tool); mode "gshape" -> `applyShapeGizmo` / `setShapeValAuto` (vectorLayers.ts), store.autoKey keys at the playhead, `multi` follows.
  (4) split / merge: `ShapeLayer.pathGroup/groupNames` set at import (direct sub-groups); `vectorSplit.ts` splitLayer / mergeLayers; Inspector "Parts" box + Outliner right-click (Ctrl/Shift+click = multi). Parts are re-centred on their own middle unless rot/scale are keyed.
  NOT tested in the app/viewport: any drawing, the gizmo drag, the Outliner menu, lit rendering; merged layers take the first (lowest) layer's depth / keys.
- 14G "humanoids" (DONE in code, unit-tested only; fixture `examples/assets/humanoid-felix.svg`, tests `tests/phase14g-humanoid.test.ts`, `phase14g-facekit.test.ts`):
  (1) `rigSkeleton` (rig/rigpose.ts) eases arm reaches toward the centre line (`easeInward`, only when the art has shoulder width); `libraryDrive` (rig/skeleton.ts) retargets the library onto a humanoid custom skeleton by bone NAME (`humanoidJoints`), called from `fk`; `skeleton.library=false` opts out; legs / feet "over-extend" was NOT reproduced (only the feet ground offset of custom skeletons was fixed in `rigMetrics`).
  (2) `kitPlaceOf` / `kitHeadOf` / `rigHeadFrame` (engine/render.ts): the kit sits on the posed head art's bbox (centre + width); `drawKit(..., hideHead)` hides the kit's head circle; FaceKitPanel "Attach to head" / "Detach"; `hostYaw` returns 0 for a flat rig in a front pose. Eye line at 45 % of the head height is NOT done (centre on centre only).
- 14I "shot packs" (DONE in code, unit-tested only; `npm run shots -- <packDir> <outDir> [ids]`, `src/engine/shotProject.ts`, `scripts/shots-to-projects.ts`, `tests/phase14i-shots.test.ts`, fixture `tests/fixtures/shot-sample.json`):
  one `.tooner` per shot from scene SVG + MP3 + timeline JSON (+ `report.csv`). Rig = humanoid custom skeleton (`library:false`), every bone driven by `rot.<boneId>` tracks (arm own rotation = source angle - drawn angle, forearm relative);
  lean = Torso, headTilt / headDx = Head / Neck, stance + hipShift swing the legs (feet counter-turned), `root.x` = hipShift. Engine additions (additive): rigs read optional tracks `root.scale` (factor on `scale`) and `root.flip` (> 0.5 = mirrored) in
  `placementOf` (render.ts) -> `RigPlace.scale/flip` -> `restAffine` (rigpose.ts); layers without those tracks are unchanged. Characters stand at depth 1.003, 1.006... (in front of the main layers, behind the foreground; position / size pre-compensated so they look as keyed at the rest camera).
  Scene parallax by layer name (background / sky 0.02, mid 0.5, main 1, fg 1.3; other names spread between neighbours); camera: pan = tx / ty, zoom = dolly (`dist` = rest / zoom), baked and thinned, shake = camera shake keys.
  GUESSED (check on the real pack): sign of lean / headTilt / headDx / hipShift (clockwise = positive), headDx / hipShift / stance in art units, lean turns the arms with the torso (arm angles are torso-relative), flip mirrors the whole character (`l` still drives bone _R),
  arm lengths taken from the rig's joints (shoulder-elbow-wrist; a warning in the report when they differ >10% from 128 / 120), mid parallax 0.5, shake = Tooner shake at speed 3 (not the Remotion sin / cos), between pack keys the values are eased (smooth for gaps >= 12 frames, else linear), talk held between keys,
  silence uses the expression's own mouth pose, expression blend = smooth 6 frames, emotion names outside the list -> calm. NOT tested: opening / rendering the file in the app, real pack, kids (lengths from the rig, extra fields only listed), Windows.

- 14H (DONE in code, unit-tested only; branch `claude/tooner-studio-phase14h`; tests `tests/phase14h-{gizmo,facing,kit}.test.ts`):
  (1) bone gizmo: `engine/boneGizmo.ts` (kind / hit / drag maths), Viewport mode "bgiz" (ring = rot.<id>, tip = len.<id>, arrows = root.x/y or IK reach), `store.gizmoAuto` (default gizmo until G/R/S), `nudgeTracks` keys when Auto-key is on. Rigs without a bone selected show the move gizmo at the hips.
  (2) `RigLayer.facing` / `RigPart.facing` + `engine/facing.ts` `partFacing`; `rigPosed` (render.ts) poses plane/body parts in plane coords then maps them with the character's plane affine; custom skeletons use `billboardAff` for "camera". Unset = camera (human rig; torso excepted = plane) / plane (custom skeleton); new rigs = plane.
  (3) kit on custom skeletons: `skeletonHeadBone`, `rigHeadPart` falls back to the part on the head bone, `rigHeadFrame` falls back to the bone itself. No exception / NaN was found in Walk / Run / 3 poses / expressions / lip-sync (full `renderFrame` with a stub canvas); the real bug was the head part not named head/face/skull -> kit jumped to its free spot.
  NOT tested: any real drawing, the gizmo drag in the viewport, the dropdowns, the GPU card path, an actual Windows build.
- 14J (DONE in code, unit-tested only; branch `claude/tooner-studio-phase14j`; tests `tests/phase14j-{facing,legs,spine,life}.test.ts`):
  (1) `partFacing` (engine/facing.ts): unset = plane for EVERY rig (human rig was camera: that was the "parts still face the camera" bug); stick / premade characters are 3D joints, no billboard. (2) `autoBind` (rig/skeleton.ts): a part imported as a whole limb (mode bend) is bound to the limb's first bone as a bend part (was rigid on the shin: legs stayed straight). Old saved rigs keep their binding until "Auto bind parts".
  (3) two-bone torso: `BONE.TORSO` = waist -> chest (upper), `HIPS` = lower, joint `waist` (`waistOf`, 40 % hip -> chest), `rigSkeleton` track `spine.bend` + `pose.sl` (upper-torso lag, set in `poseAt` for rigs, SPINE_LAG 0.06 s, max 12 deg); custom humanoid = "Lower torso" (root) + "Upper torso" (`humanoidFromJoints`, `humanoidJoints`, `isHumanoid` accept the old single "Torso" too; 14I shotProject lean = Lower torso). Interpretation: the library's spine value keeps a straight spine (identical to old projects); the 40/60 split applies to the bend. No elastic UI on the human rig (only on custom skeleton bones).
  (4) `lifeDrive` (rig/skeleton.ts): Idle life on skeletons the library does not drive (rotations by bone name) + chest breathing in `customPosed` (render.ts). NOT tested: drawing / UI panels / Windows build; breathing amplitude and bone-name guesses for animals are untuned.
- 14K "groups, marquee, solo, drags" (DONE in code, unit-tested only; tests `tests/phase14k-{groups,svg-groups,marquee,solo,select-view,drag}.test.ts`):
  (1) groups: `GroupLayer` (kind "group": x y rotation scale opacity keyable, `pivot`, `collapsed`) + `parent` / `locked` on every layer (`LayerMeta`); members stay in the flat `layers` list. `engine/groups.ts` (makeGroup / ungroup / nested / treeRows / placeInGroups).
  `shapeAt` carries a vector layer through the groups above it (render + gizmo + picking all go through it); group hidden / locked act on every kind of member, the move / turn / size only on VECTOR layers (characters, rigs, props, pictures are not moved by a group).
  Ctrl+G / Ctrl+Shift+G, Outliner (fold, lock, rename, menu), Timeline (indent, fold, group tracks x y rot scale opacity), Inspector GroupPanel, gizmo on the group (`applyGroupGizmo`, mode "ggroup"). Ungroup bakes the group's transform into the layers (also their x / y / rot / scale keys, approximate when both are keyed).
  Selecting a child selects it; double-click a child in the Outliner / "In group" button selects the group. Deleting a group deletes its members.
  (2) SVG import builds groups (`engine/svgGroups.ts`, `vectorLayersWithGroups`): names `NN-<role>-<Name>[-part|-shapes|-propN]` with the same Name -> group Name; a top-level SVG group with >= 2 NAMED sub-groups -> group of those parts (splitParts); loose shapes with ids are NOT sub-groups. Option "Group parts of one object" (a confirm in svgLayersFlow, default OK).
  (3) marquee (`engine/marquee.ts`, Viewport mode "marquee"/id "layers"): drag on empty space with Select; Shift adds, Alt removes (Alt + drag on empty space with something selected is now a remove-box, not an orbit); groups count as one unless `entered` (store field, no UI button yet); locked skipped; a selected rig / character: its parts (the first is the active part, the store has only one `selPart`).
  (4) solo (`engine/solo.ts`, store `solo`, NOT saved): S button in Outliner + Timeline, "Solo off (n)". Viewport / preview draw `applySolo(project)`; lights, sound, captions are never hidden; attached faces / held objects follow their character. Export ignores solo unless "Export only the soloed layers" is ticked (ExportOptions.honourSolo).
  (5) selection highlight: strong background + left bar in Timeline / Outliner, lighter for layers inside a selected group (`selectionState`); selecting scrolls Timeline + Outliner to the row (the folded group's row when inside one, `visibleRowFor`).
  (6) drags (`ui/dragController.ts` = pure `dragStep`): while a Viewport drag runs, window-level mousemove / mouseup (capture) + pointer capture; leaving the canvas never ends it; a move with no button / window blur ends it; Esc cancels and restores; Enter / click confirms G R S. Same fix in StoryNodes (it dropped node drags on mouse leave); WorldMap already used window listeners, Esc restore added. CutoutDialog already had pointer capture.
  NOT tested: anything in the app / browser / Electron (Outliner, Timeline, viewport gizmo / marquee / drag over panels, solo drawing, export dialog), the full test suite.
- 14M "repair phase" (branch `claude/tooner-studio-phase14m`; REAL-POINTER browser tests in `tooner-studio/tests/browser/`, run with the Vite dev server: `cd tooner-studio && (npx vite --port 5199 &)` then `NODE_PATH=/opt/node-tools/node_modules node tests/browser/phase14m-{input,rigs,light}.cjs`; `h.cjs` = helpers, `rigs.cjs` = rig builders; `npm install --ignore-scripts` is enough, onnxruntime-node cannot download here). Lesson: 14J / 14K were only unit-tested and nothing worked in the app.
  (1) ROOT CAUSE of "no drag works": 14K's fine-drag in `Viewport.onMove` did `Object.assign(Object.create(e0), {clientX...})`, which THROWS (clientX is a read-only getter) on the first move of every drag (pan, orbit, gizmos, bones, marquee). Now a Proxy. Also: Space + left drag pans (was never implemented in the viewport), a backdrop's bleed (overscan) is not pickable outside the frame (a drag from the grey margin is a marquee, it used to move the sky). Test hook `window.__toonerVp` (client(), boneGiz(), hits(), view(), dragging()).
  (2)+(3) `upgradeRig(r)` (rig/skeleton.ts, run in `store.load`, idempotent): old single-Torso humanoid skeletons (the 17-bone byF / kid5) become Lower torso + Upper torso (neck / shoulders hang on the upper one, legs on the lower, `rot.<torsoId>` tracks stay on the lower bone), a one-bone leg (hip -> ankle, e.g. `leg_R`) gets a knee (Leg R 1 + Leg R 2), whole-leg art that was bound rigid to the shin is re-bound as a bend part, torso art that crosses the waist bends along BOTH torso bones (`RigPart.chain`, render.ts customPosed). `canonName` reads hand-made names (leg_R, upper_arm_L, hips, forearm R ...). `autoBind` / RigPanel "Create" do the same for new skeletons. Human rig: the library's lean goes to the upper torso fully, the lower torso takes `LOWER_LEAN` = 0.45 of it (rigpose.ts; 14J "straight spine" tests changed to this).
  (4) the real cause for shot-pack rigs (14I sets `skeleton.library:false`): clips / poses did nothing. `store.addClip` now turns the library on for that rig. Alias-named skeletons play the library too (canonName).
  (5) "Light as one object" (default ON; `GroupLayer.lightOne`, `ShapeLayer.lightOne`): the object layers of a group are drawn on ONE buffer and lit once (render.ts, `litGroupOf` / `litMembers` in vectorLight.ts), the shade is a form gradient across the object's whole box (`formShade` in lighting.ts) instead of a thin band on each layer's left edge; cast shadow once for the group. A single object layer (the house) gets the same whole-shape shade. Split: Inspector "Ungroup SVG into shapes (n)" / Outliner menu (every path = a child layer in a group named after the layer, one undo step, `splitLayer(p,id,"shapes")`), reverse "Flatten into one layer" on a group (`flattenGroup`) or Merge selected. Fixture `examples/assets/forum-columns.svg`.
  (6) SPEED (`tests/browser/perf.cjs [--profile]`, scene = old 17-bone humanoid + walk clip + 22 vector layers + sun; headless Chromium WITHOUT a GPU, so absolute numbers are worse than on a PC, the ratio is what counts). Hot spot: every lit vector layer was shaded on a FULL-frame buffer (~15 full-canvas drawImage per layer per frame; profile: 70 % of the time in canvas drawImage / restore, JS and React were < 2 %). Fixes in render.ts: (a) object layers / groups are lit on a buffer cropped to their box (`layerOf`), (b) a lit static layer is cached across frames (`LIT_CACHE`, key = art checksum + place + looks; cleared when camera / lights / view matrix change; skipped for ambient motion and DOF blur; hit-testing replays via `item.hit`). Before -> after: renderFrame alone 235 -> 24 ms; playback 251 -> 28 ms per frame (4 -> 36 fps, capped by the 30 fps clip); bone drag: 81 of 80 moves were >50 ms long tasks (max 312 ms) -> 2-9 long tasks, avg 11 ms per move (~85 fps). Cold vs warm frame differ by 13 of 1.5 M bytes (shadow edge rounding). NOT measured: the real byF, GPU canvas on the PC, the Electron build, rig (character) layers are still lit every frame (they change every frame by nature; ~12 ms in this scene), the Outliner / Timeline re-render cost (React was < 2 % in the profile).
  Packaged check: `npx vite build`, then `URL=file://$PWD/dist/index.html NODE_PATH=/opt/node-tools/node_modules node tests/browser/phase14m-input.cjs` (headless Chromium with --allow-file-access-from-files; Electron itself cannot be installed here, the onnxruntime-node download is blocked). Passes incl. a drag past the window edge with pointer capture.
  NOT reproduced: the "edges cut off" clipping the owner saw. A pixel check (lit silhouette keeps every solid unlit pixel, 3 light presets) found nothing lost on the fixture, so no clipping fix was made; the owner's real file is needed. Not tested: Electron / Windows build, the real byF / kid5 / ForumBack files, point lights with group lighting, DOF blur on groups, the human rig's torso gizmo (it still writes the whole-spine track).
- 14D Animated background critters: flapping birds/butterflies/leaves on a path, flock spawner.

### Then: Phase 15 "Lighting 2.0" (port of Blender stages 20A + 20B, in 2D)
Existing 2D lighting: `tooner-studio/src/engine/lighting.ts` (sun / point / ambient, cel band, rim,
ground cast shadow, glows, presets). Backgrounds today only get a colour tint ("scene" mode).
- 15A Light the split background layers: each layer gets the full band / rim / highlight, a
  "puffed surface" (fake normal map from the layer's outline, like Blender 20A), cast shadows onto
  layers behind it, point lights fall off by layer depth, "No light" per layer (fire, sky, lamps glow).
- 15B Looks from Blender 20A: Flat, Soft, Cel, Sunset, Night, Silhouette, Neon; per-character
  Toon / Shadow (band, softness, colour) / Highlight / Rim (angle, colour) / Ambient; keyable.
- 15C Atmosphere from Blender 20B: fog between depth layers (height = ground mist), light shafts,
  bloom + "selected parts glow", flicker on any light, colour grade (exposure, contrast, saturation,
  lights/shadows tint, vignette).
- 15D Moods (one click, keyable so day can turn to night): Clean, Clear day, Golden hour,
  Misty morning, Moonlit night, Haunted, Campfire, Neon city.

## 2. Tooner for Blender (add-on) — PAUSED, still to finish
- Code: `tooner-studio/blender/tooner/` (README.md lists every stage, FEATURE_PACKS.md).
- Started because Tooner Studio's physics weren't good enough.
- Latest branch: `claude/tooner-blender-20` (2026-11-17).
- Stages done:
  - 14A full library (665 poses / 164 anims) + picture picker
  - 14B face kit (Grease Pencil, 35 morphing expressions), 14B.2 wavy lines + feature packs
  - 15A default character, multi characters, lighter rigs, pack face; 15B fixes
  - 16A working limb styles, GP body look, guided rig setup
  - 17A moods, liquid fill, emotion symbols; 17B fixes + objects in hand (14C)
  - 18 rig 2.0, effects, lip sync, 2D head turn, picture masks
  - 19 Bob default + reference skeleton, hands & feet drawings
  - 20A toon lighting, 20B atmosphere, 20C Grease Pencil depth (side views)
- Next stage: TBD — ask the user what's left when resuming.

## Update (14C+): cut pieces are scene objects; clean edges; zoomable cut-out; AI in a worker
- Cut-out / Auto split pieces now become **props** (PropLayer) cropped to their bounds (`src/engine/pieces.ts`): x/y/z/rx/ry/rot/scale/opacity are timeline tracks (animatable),
  `billboard:false` (a flat card in the world) + `unlit:true` (looks exactly like the picture), placed at a depth with size/position compensation so they look identical at rest.
  They show in the World Map as a line with a yellow turn handle (WorldMap.tsx `isCard`/`cardGeom`): drag the handle = Facing (ry), Shift = 15 deg steps. Option "Screen layer" keeps the old parallax image layers.
- Edge clean-up (`cutout.ts` buildCut/defringe): Edge shrink, Clean pale fringe, Soft edge, wider hole than piece; "Preview the piece" button shows the piece on dark. Auto split has "Clean edges" (false = exact at rest).
- Cut-out dialog is zoomable: wheel zoom at cursor, Space/middle/right drag = pan, +/-/Fit/100%.
- AI: the models run in a separate worker process (`electron/ai-worker.cjs`, `aiHost.cjs`) so a native crash cannot close the app (a crash retries once on CPU). LaMa is cpu-only (DirectML cannot run it).
- Test hooks: window.__toonerMap (WorldMap items), tests/phase14d.test.ts, phase14c4.test.ts.
- Magic select (CutoutDialog, `magicSelect` in cutout.ts): click an object, it selects up to the white sticker border (Alt+click removes). Options: border whiteness, close gaps, include the border, or "where the colour changes". A gap in the border = "leaked" message.
- Packaging: the AI worker runs from app.asar.unpacked, so onnxruntime-common must be in asarUnpack too (tests/packaging.test.ts checks every runtime require of onnxruntime-node is unpacked).
- Pieces are now placed IN FRONT of the camera as it is at the playhead (`placeInFrontOfCamera` in pieces.ts): any yaw/pitch/roll/lens/shift, facing the camera, same look at rest at any spread (tests/phase14d camera-pose tests). Auto Split has Spread (Flat/Close/Normal/Wide) and Detail (depth model input size 770/1022/1400).
- EXPERIMENTAL, off by default: "Snap to outlines" (`snapToRegions` + guided filter on the depth). On a simulated test it did NOT beat the plain depth split (fire pit 95% -> 52% in one layer), so do not turn it on by default without real-model data.
- Auto Split is depth BANDS, not objects: on flat cartoon art (86% flat colour, outlines shrink to ~2px at the model's 39% scale) a ground ramp gets cut into stripes. Advice: 3 layers, Detail "Better", then Click-to-select / Lasso for the hero objects.
- Cut-out dialog: "Draw into: Selection (red) / Search area (blue)". A brushed or penned search area limits Click-to-select (`magicSelect` opts.limit): the selection never leaves it and it is the boundary where there is no white border. New Pen tool (click points, click first point / Enter closes, Backspace = last point, Esc = start over, Alt = take out).
- The dialog captures the keyboard (capture-phase listeners): Backspace/Delete used to reach the app and DELETE THE LAYER behind the dialog (found while testing the Pen).
- Crisp cut edges (cutout.ts): Edge sharpness (crispAlpha), Smooth outline (smoothMask), Sharpen the piece (sharpenPix) in the cut dialog; Auto Split has sharpness + sharpen. Default crisp 70%.
- The 3D gizmo (move/rotate/scale, G/R/S) now shows on EVERY selected object (cut pieces included), with a dashed outline for flat objects (Viewport.tsx).
- Toolbar wraps instead of pushing Export off-screen; cut dialog and export dialog scroll on short screens.
- Export quality (renderHQ.ts, exportQuality.cjs, ExportDialog): Anti-aliasing 1x/2x/3x (supersample then shrink), Motion blur 4/8/16 samples (180 deg shutter, premultiplied averaging), Video quality Standard/High/Max (x264 crf 20/16/10, -tune animation). CLI: --aa --motion-blur --quality. Defaults: AA 2x, quality High, motion blur off.
- Stacking order (`engine/arrange.ts`, Inspector "Arrange" panel, Ctrl+] / Ctrl+[ / Ctrl+Shift+] / Ctrl+Shift+[): objects are ordered by camera distance; moving one changes its depth along the camera ray + scale so it keeps its place and size on screen. Backgrounds order by parallax depth. Characters are listed, never moved.
- Viewport views: toolbar dropdown + Blender numpad (1 front, Ctrl+1 back, 3 right, Ctrl+3 left, 7 top, Ctrl+7 bottom, 0 camera) via `setViewPreset` (the free view `viewCam`).
- Map: dragging/panning follows the mouse exactly (was inverted vertically); the map framing is frozen during a drag. The camera is an object in the Map (body = move, yellow handle = aim).
- Camera as an object: Outliner "Camera" selects "__camera"; "Edit the camera in the scene" (free view pulled back) shows a move/turn gizmo at the camera (G / R); I keys every channel (`keyAllCamera`); Auto-key (`autoKey`, toolbar + Project panel); `engine/cameraEdit.ts` applyCameraPatch.

