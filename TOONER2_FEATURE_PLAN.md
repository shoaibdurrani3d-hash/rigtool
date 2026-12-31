# Tooner 2 - feature plan (owner's Cartoon Animator round, 2026-12-05)

Source: `TOONER2_FEATURE_NOTES.md` (every reference the owner sent: FFD, Free-Bone, Spring Bones, character creation, 360 Head,
character animation editing / clips, exaggeration, 3D motion to 2D, Motion Pilot, scenery puppeting, 3D view) + the owner's own asks.
STATUS: plan written, waiting for the owner's approval. Nothing below is built yet (except the inactive `core/skin.ts`, see A1 / B1).

---

## 0. How every feature is built (the process)

1. **Mockup first.** Before any code: a mockup of the panel / tool on the design canvas + where it lives in the UI (mode, tab,
   section). The owner approves or corrects.
2. **One feature per session.** Built, then checked with its own unit test + one browser test that uses the real mouse.
3. **A ▶ Demo example** in the app for every feature (opens in a new tab, plays, a note says what to watch).
4. **General, not character-only.** Every tool works on characters, props AND scenery unless it truly cannot.
5. **Everything keyable** (timeline, Auto-key) and **everything drivable by the mouse** (Motion Pilot, phase E).
6. Notes updated, pushed, build checked, installer link sent. The owner tests on the PC; fixes go in the next session.

---

## 1. Ground rules for the design

- **Speed (the Cartoon Animator way):** anything that BENDS (bones, free bones, springs, FFD, head turn, puppeting) is drawn as a
  triangle mesh over its cached picture on the GPU; only the mesh corners move per frame. Re-drawing happens only when the drawing
  itself changes or the zoom needs more sharpness (when idle). Exact vector outlines stay for SVG / Blender export and an optional
  "exact lines" final render.
- **Where things live:** character-only tools in Character mode tabs (🧍 Build & rig, 🏃 Poses & animation, 🙂 Face rig); tools for
  any object in Animate mode (FFD, Motion Pilot, free bones on objects); effects in VFX mode; 3D tools in one "3D" group.
- **Performances are data:** a mouse performance (cursor path + clicks per frame) is saved in the scene and every effect is computed
  from it, so scrubbing, playback and export always match (physics too).
- **Re-use what exists:** rig (two angles per bone, IK, pins, views, library 665 poses / 164 motions), face rig v2, lattice cage,
  modifiers (wind, wiggle, wave, orbit, path, flicker, blink, freeze, shatter, physics), Motion record, Depth view, 3D world, GPU raster.

---

## 2. The plan - phases and features

Size: S = under one session, M = one session, L = two sessions. "Needs" = must be built first.

### Phase A - Foundation (makes everything after it fast and possible)

**A1. GPU mesh renderer + speed test** - L
- Bending parts drawn as triangle meshes over their cached picture; per-corner weights (bones), cage (FFD), offsets (springs).
- Per-part mesh settings like Cartoon Animator: Density, Expand, Alignment, Area, Show wireframe.
- Pictures (PNG / JPG) can be meshed too (needed for free bones on photos / paintings).
- **Speed test scene** (3 characters x 20 bones bending + springs + an FFD object, playing) with an FPS counter.
- **GATE:** the owner runs it on the PC. 60 fps = continue on this stack. If not, decide on native code with real numbers.
- Replaces the outline-bending code from commit 2efced8 for drawing (kept for export).

**A2. Focus solo** - S - BUILT 2026-12-05 (see TOONER_PROJECT_NOTES.md "A2 DONE")
- Solo also skips COMPUTING hidden layers (keys, modifiers, physics, rigs, faces, wind), keeping what the soloed layers depend on
  (parents, colliders, path targets, modifier sources).

**A3. Timeline clips + curves** - L
- Motions as CLIP blocks on a Motion track (characters and objects): drag a library motion in; move, trim, overlap / blend, loop
  (drag the end), speed; motions in Start / Loop / End parts (1S / 2L / 3E).
- **Time Warp** (easing inside a clip) and **Transition Curve** (blend into the next clip), same 18-curve picker + Strength:
  Accelerate, Decelerate, Smooth, Pause and move, Gain momentum before move, Damping, Gain momentum and damp, Stutter start,
  End in a bounce, Stuttering start and end, Elastic start + sudden end, Sudden start + elastic end, Elastic start and end, Step, Linear...
- Clip menu: Align (to a chosen bone) and Align whole clips (no sliding back between clips), Sample clip (-> editable keys),
  Flatten, Reset speed / pivot, Break, Rename, Import / Export.
- Recordings (Motion Pilot) and FFD animations become clips too.

### Phase B - Rig any art

**B1. Character SVG import + Attach + Bend with joints** - L (needs A1) - BUILT 2026-12-05 (see TOONER_PROJECT_NOTES.md "B1 DONE")
- 📥 Import character SVG: each named group = a part (head, arm_l, hand_r...), template picked, parts bound by name / nearest bone.
- **Attach tool (A):** drag a part onto a bone (bone lights up) or click part then bone; the art never jumps; loose objects are pulled
  into the character.
- **Bend with joints** per part: follows 2+ bones, blends round elbows / knees in one piece (mesh weights), Smoothness + bone list;
  hands / heads can stay rigid.
- **Layer order manager:** the parts as a list per view; drag to reorder (hand in front of / behind the body); several at once.
- Accessories: attach any item to a body part (exists as props) + the accessory's own animations play with it.

**B2. Free bones (puppet bones on any object or picture)** - L (needs A1)
- Bone Editor tools: Add Bone, Add Pin (fixed areas, e.g. feet planted), Align, Connect, Duplicate, Mirror, Break, Insert, Reduce,
  Remove, Clear All; Preview (test pose inside the editor), Freeze Pose; bone display colour / size / opacity.
- Works on vector objects AND on single pictures (photo, painting): bend, stretch, squash; 1 to 30+ bones.
- **Mask editor:** split one picture / object into bone layers so a limb can pass in front of the body (brush, eraser, lasso, colour
  threshold; size, hardness, feather; remove background; vectors are cut with shape booleans).
- Layer list with the bones nested under each layer.
- **Custom bone templates:** save a free-bone structure as a species template so several characters share the same motions
  (T-Rex -> dragon). Templates for human, quadruped, spine (snake / fish), wing.

**B3. Spring bones** - M (needs A1, best after B2)
- Spring on any bone chain (tails, hair, ears, skirts, ribbons, bags, plants, foam): reacts by itself to keys, library motions, clips,
  Motion Pilot, face and lip-sync.
- **10 presets** stiff -> rubbery, heavy -> wispy; **spring groups** (different settings on one object);
  fine-tuning: Bounciness, Speed, Gravity, rotation limits, Squash & stretch.
- **Chain-react groups:** link separate objects into one spring structure with branches (plane formation, burger layers), tight / loose.
- **14 structure templates** (Arrow, T, X, Trident, U, Z, Round, Multi-piece, Multi-piece soft, Overlapping, Hanging + dummies)
  and samples (tail, skirt, bow, plant, wings, jelly, bubble...).

**B4. Limb styles: rubber hose / simple shapes + cloth** - M (needs A1, B3 for hems)
- Per arm / leg / tail: Your art / Rubber hose (one smooth tube, no elbow corner) / Simple shapes (capsules, round joints);
  width, taper, colour, outline.
- Cloth on top: sleeve / trouser leg / skirt with length, flare, colour; the hem swings on springs; effects (outline, stripes, shade band).
- Works in every view, keyable.

**B5. Sprite sets, angle sprites and sequences** - M
- Several drawings per part already exist (shape sets); add: **angle sprites** chosen automatically by the angle (hands / feet:
  0 / 45 / 90 / 45 R...), **sprite sequences** (import an SVG / PNG sequence: loop, play once, split into sprites), smooth transitions
  between drawings (deform-morph, like Smooth Mode).

### Phase C - Deform and exaggerate

**C1. FFD deformer + presets + FFD clips** - L (needs A1, A3)
- Cage 2x2 .. 6x6 around any object, group, part or character; edit on the canvas (several points at once, intensity);
  FFD keys added automatically; transition curves between FFD keys.
- **Preset library** in 6 groups: Basic (centre-out, round expansion, one-side scale, perspective, centre rotation, rippling),
  Squash & Stretch (every direction, "stay stationary", "keep volume"), Sheer (speed off / sudden stop), Convex & Concave, plus
  acting moves (breathe, doze off, jump, emote, in-and-out).
- **FFD clips:** save an FFD animation, apply it to anything (pictures, vectors, text, characters); Intensity slider (0 = off without
  deleting); **Additive** stacking; **spring on FFD**; FFD on top of bone animation.
- Builds on the existing Lattice cage modifier.

### Phase D - Faces and heads (rebuilt on the Cartoon Animator face workflow - owner 2026-12-05)

**D1. Face part slots ("sprite sheet" per part) + live expression editor** - L (needs A1 for smooth deform)
- Every face part is a layer: eyes, upper / lower lids, irises, brows, mouth, teeth, tongue, nose, cheeks, ears, hair, any extra
  (works for the face rig v2 parts AND imported / drawn faces, animals, objects with faces). Optional face bones (eyelids...).
- **Slot list per part** = its sprite sheet: eye -> Normal, Wide, Round, Sad, Angry, Closed (smile), Closed (scared), Squint, Blink...;
  mouth -> the 12 lip-sync shapes + smile, frown, open, shout...; brows -> neutral, up, down, angry, sad, one-up. Add / rename /
  delete / reorder slots; fill a slot from the existing SVG sets (40 eyes, 40 mouths...) or draw / import your own drawing.
- **Editor panel:** Face Part map (click a part on a schematic face or on the canvas), the part's slot grid with thumbnails, a Guide
  face showing the target emotion. Click a slot -> the part shows that base expression -> edit it LIVE on the canvas with:
  pen / edit points (paths), cage deformer (2x2 .. 5x5, control area), move / scale / rotate, opacity. Mirror to the other side
  (left eye -> right eye). Reset / Preview / Clear.
- **Two modes per part:** Smooth (slots morph into each other: same drawing deformed = smooth blend, mesh method) or Sprite (slots
  swap drawings, with an optional cage blend for the transition).
- Expressions (happy, sad, angry, surprised, scared, thinking...) = one slot choice + weight per part; save your own; the existing
  expression buttons, lip-sync and blink drive the slots.

**D2. Record live editing -> animation (the owner's key point)** - M (needs D1, best with A3)
- Press Record, then edit or click slots live (drag the cage, move the brow, click Angry -> Surprised): the editor records the
  performance and turns it into an animated motion.
- **Animation settings** before / after recording: number of keyframes (every N frames / smart minimum), animation style
  (Smooth, Snappy with overshoot, Elastic, Bounce, Stepped on 2s / 3s, Linear - the existing in-between styles), strength, hold,
  anticipation, per-part delay (brows lead, mouth follows). Result = keys on the timeline or a face clip (A3).
- Also: "Make animation" from a list of expressions without recording (Neutral -> Happy -> Surprised over N frames, with the style).

**D3. Face key editor + face puppet** - M (shares E1's engine)
- Detail sliders left / right per region (eye squint, wide, angry, cheek raise, smile close, blink; brow up / down / angry; mouth
  smile / frown / open / pucker...) blending the slots, region Weight, overall Expression strength; click-and-drag regions on a guide
  face. Face puppet: record expressions + head turn live with the mouse (profiles human / animal, solo features, blend on next take).

**D3b. Webcam face tracking (APPROVED by the owner 2026-12-05)** - M (needs D3)
- Your face on the webcam drives the same sliders / slots live (brows, eyes, blink, mouth, head turn / tilt) and can be recorded like
  the mouse puppet (D2 settings apply). Face-tracking model bundled in the app (a few MB, runs locally, nothing uploaded).
- Camera is OFF until switched on in the panel; permission asked by the app. Tested here with recorded video; the real webcam test is
  on the owner's PC. Not needed for anything else: manual animation (keys, 3D pose widget, library, Motion Pilot) works without it.

**D4. Head turn (360 head)** - L (needs A1, D1)
- Angle grid 3x3 (nine angles) -> 5x5 (25) -> free points (full 360, horizontal + vertical).
- Per angle point, per part: Transform, Deform (cage 2x2 .. 5x5), Sprite / slot swap (e.g. a side-view ear), front / behind order.
- Quick setup (4 angles): maximum angle, auto masking, auto layering. Helpers: copy / paste angle, mirror side to side, onion skin,
  average two points, mask features outside the face. Depth layers; parent>child by naming.
- **Head Turn Gizmo** on the canvas: drag to aim, handle for nod / tilt; keyed. Expressions (D1) keep working at every angle.

### Phase E - Motion Pilot (puppeteering with the mouse)

STATUS 2026-12-17: MP-1 built (E1 engine, E2 transform / face / wave / templates, E4 walk at mouse speed with flip, E5 Flock,
E7 FFD clip by mouse) - see TOONER_PROJECT_NOTES.md "MP-1 MOTION PILOT". Still to do: E3 click actions on any property, E4 head
look-at / hand reach, E5 path scrub, E6 scenery by mouse, E8.
STATUS 2026-12-18: the owner's 3 CTA videos were studied; MP-2 = make Motion Pilot the same as CTA control for control (mockup
tests/browser/mockups-mp2.html, study in TOONER_PROJECT_NOTES.md). E3 "click actions on any property", head look-at / hand reach and
path scrub are NOT in CTA and are dropped; the path is CTA's Convert to Path. Waiting for the owner's OK.
STATUS 2026-12-18 (later): MP-2 BUILT as the mockup (Transform / Wave / Motion kinds / Flock / Puppet Settings / keys + Puppet Clip /
Convert to Path + Path Properties / Puppet Profiles) - see TOONER_PROJECT_NOTES.md "MP-2 MOTION PILOT". Left of phase E: E6 scenery by
the mouse (own mockup first).
STATUS 2026-12-19: MP-2 fix round done (Z = depth + 3D View Objects (Z), 📚 drag a profile onto an object, Reallusion's profile
names, few walk keys, a drawn car with Rotating tires, piloting an object on its path) - TOONER_PROJECT_NOTES.md "MP-2 FIX ROUND".
STATUS 2026-12-19 (later): E6 BUILT as its mockup (tests/browser/mockups-e6.html): Motion Pilot › 🌿 Scene - swipe = travelling gusts,
click = camera shake / light flash, lamp brightness by cursor distance, clouds follow, Drop / Shatter / Throw / Magnet; rain and ripples
wait for F1 / F2 - TOONER_PROJECT_NOTES.md "E6 SCENERY BY THE MOUSE". Phase E: E8 left.

**E1. Mouse-driver engine** - M (needs A3 for recording as clips; keys work without it)
- Per object a list of rules: input (cursor x / y, offset, speed, direction, distance, click / hold / release / double-click, wheel)
  -> shaping (range, curve, smoothing = lazy mouse, dead zone, invert) -> ANY keyable property.
- Performance track saved in the scene; Preview (live) and Record (real time -> keys or a clip, fewer keys kept). Space stops.

**E2. Transform, opacity, face cursor, wave + presets** - M
- Follow cursor (X / Y / Z factors, space), rotate, scale, opacity; Face cursor (flip or turn, smoothness, forward angle);
  Wave on top (move / rotate / scale amplitude, loop length, ease, speed follows the mouse).
- Panel 🕹 Motion Pilot in Animate mode with presets; shortcut in 🏃 Poses & animation.

**E3. Click actions** - S
- On click / hold / release: play a clip once, toggle loop, fade in / out, jump to a pose, fire an FFD preset, show / hide;
  on the object or anywhere.

**E4. Characters by mouse** - M
- Walk / run at mouse speed with flip, head look-at, hand reach (IK), library motions on click.

**E5. Path, flock, many objects** - M
- Scrub along a path by the mouse; **Flock** (leader + followers, delay none / uniform / random min-max); several objects / characters at once.

**E6. Scenery by mouse** - M (rain / ripples need F1 / F2)
- Swipe = wind gust travelling along the swipe through grass and trees; click = camera / object shake burst, hold = handheld noise;
  hover / distance = light brightness, speed = shimmer, click = flash; clouds dragged with lazy mouse;
  physics: click = drop, click = shatter at that point, drag-release = throw, cursor = magnet / blower.

**E7. FFD and clips by mouse** - S (needs C1, A3)
- Squash on speed, FFD preset on click, clip speed by mouse.

**E8. Puppet Stage (optional, later)** - M - DONE 2026-12-31
- Hotkey triggers for motions / expressions / props / VFX, camera shots on hotkeys with target tracking.

### Phase F - VFX (particles and water) - needed for rain, fire, sparks in scenery

**F1. Particle system** - L
- Emitters: point, line, area, along a shape, from the cursor; rain, snow, sparks, embers, smoke, fireflies, dust, splashes, confetti;
  forces = the existing physics modifiers (gravity, air, vortex, attractor, collision); vector or picture particles; keyable;
  GPU instanced drawing. Fills the empty VFX mode.

**F2. Water: ripples from a point + waves** - M (needs A1)
- Ripple rings at a point / the cursor on any water, wave height, splash particles.

**F3. Fire upgrade** - M (needs F1)
- Particle flames + embers + smoke on the fire generator; fire drives light flicker.

**F4. Impact FX** - M (needs F1)
- Speed lines, impact frames, flashes, shockwaves.

### Phase G - 3D

**G1. 3D layer view** - M
- A toolbar button turns the canvas into an orbitable 3D view: every 2D layer as a card standing in depth, grid floor, the 3D world
  objects too; 3D move gizmo (X / Y / Z) to place layers in depth; toggle back to the camera view.

**G2. 3D rig standard + 3D pose widget** - L
- One 3D skeleton standard per body type (human first, then quadruped, bird, spine / fish): every joint has a real 3D rotation.
- The 2D characters are driven by PROJECTING the 3D rig at their view angle (persons already keep two angles per bone - this
  becomes a full 3D rotation per bone); animals / custom bones get their own 3D template.
- Floating 3D pose widget: a 3D mannequin, orbit, rotation rings per joint, drag hands / feet (IK), floor contact, mirror, key it.

**G3. The whole library rebuilt in 3D (owner 2026-12-05: "every pose and animation created from the 3D rig")** - L (needs G2)
- Library format = 3D rotations per joint (poses) and per joint per frame (animations); thumbnails rendered from the 3D rig.
- The 665 poses / 164 animations converted to 3D: each was drawn for ONE view (front or side), so the conversion is approximate -
  the known axis is kept, the missing one starts at 0 / a sensible default; every entry is then checked in the widget and fixed where
  it looks wrong (a review pass, category by category, shown to the owner).
- New poses / animations are made in the widget (pose, key, in-between styles) and saved to the library; "My poses" too.
- Applying a library item to any character = project it at the character's view (one walk reads right from front, side, 3/4, back).

**G4. 3D motion import (projection)** - L (needs A3, G2)
- Import BVH (free mocap libraries exist), FBX later; retarget onto the 3D rig standard, then everything below; imported motions
  can be saved into the 3D library.
- Panel: small 3D preview with transport; **Projection angle** (-180..180), Lock to hip, Ground offset, Hand / Foot contact, Root
  motion, Flip body; **Motion offset** neck / torso / hip; **Z-axis** depth walking (bigger as it comes closer); Foot rotation;
  Back character; hand drawings + auto hand flip; Camera tracking; Apply to timeline as a clip; key editor with constraints
  (lock end effector, keep bend direction, flip hip, key full body / part).

### Phase H - Environment tools and AI

**H1. AI views (Google Flow copy-paste)** - M - DONE 2026-12-31
- Environment mode: select objects -> AI views -> the app copies the snapshot + prompt and opens Flow; paste results back (Ctrl+V /
  drop files) into a gallery: Use as background / Again; Trace to vector after H2.

**H2. Image to vector (Stage 4, per the approved mockups)** - L - DONE 2026-12-31
- Trace with live preview and presets; pick objects (scenery, props, characters); make a generator from them; clean-up tools.

**H3. Camerawork additions (optional)** - M - DONE 2026-12-31
- Saved shots, camera switch track, target tracking / roaming, dolly zoom, chase cam with damper.

---

## 3. Recommended order

| # | Feature | Why here |
|---|---|---|
| 1 | A1 GPU mesh + speed test (GATE) | Everything that bends depends on it; proves the stack on the owner's PC |
| 2 | A2 Focus solo | Small, immediate speed win for big scenes |
| 3 | B1 SVG import + attach + bend | The owner's first ask; first user of the mesh |
| 4 | B2 Free bones | Same mesh weights; opens objects, animals, pictures |
| 5 | B3 Spring bones | Adds life to everything rigged so far |
| 6 | A3 Timeline clips + curves | Needed by FFD clips, Motion Pilot recording, 3D motion |
| 7 | C1 FFD + presets + clips | Exaggeration for any object |
| 8 | E1-E5 Motion Pilot core | Puppeting objects and characters |
| 9 | F1 Particles, F2 ripples | Unlocks rain / fire / sparks and scenery puppeting |
| 10 | E6-E7 Motion Pilot scenery + FFD by mouse | Uses everything above |
| 11 | D1 face slots + live editor, D2 record -> animation, D3 key editor + puppet, D3b webcam, D4 head turn | Face group (owner: like Cartoon Animator) |
| 12 | B4 Limb styles, B5 sprites / sequences | Character polish |
| 13 | G1 3D layer view, G2 3D rig + widget, G3 library in 3D, G4 3D motion import | 3D group (all poses / motions from the 3D rig) |
| 14 | F3 fire, F4 impact FX | Remaining, VFX session (H1, H2, H3, E8 done 2026-12-31) |

About 45 sessions in total. Motion Pilot E1-E5 can move earlier (right after A1) if the owner wants it sooner - they only need what
exists; FFD / clips plug in later.

---

## 4. Older items still open (backlog, unchanged)

C3 rest (two-character contact, foot-locked travel along a path), C4 acting track, C8 creature pack, PSD export / round trip,
rasterize selection, raster painting, image-to-depth, colour groups + outfit variants (vector pipeline), quick perform menu,
mocap (webcam face) - optional.

## 5. Not planned (needs hardware or outside software)

iClone Motion Link, mocap suits / gloves / Leap Motion, text-to-speech (needs a paid voice service), live streaming to OBS.

## 6. Decisions for the owner

1. Approve this plan and the order (or move items, e.g. Motion Pilot earlier).
2. Webcam face tracking: APPROVED (D3b).
3. 3D motion files: BVH first (free libraries exist) - FBX also needed?
4. Model / effort for the build sessions (Fable 5.2 at high effort, or Opus 5.5 at high / xhigh).

---

## 7. A1 (approved 2026-12-05) - BUILT, see TOONER_PROJECT_NOTES.md "A1 DONE"; gate passed (60 fps on the owner's PC); next: A2

Owner decisions: plan + order APPROVED; BVH **and** FBX for 3D motion; webcam face tracking APPROVED (D3b); build sessions on
Opus 5.5 at high effort; start with **A1 GPU mesh renderer + speed test**; new session per feature; keep everything in md files.

Session rules (CLAUDE.md + TOONER_PROJECT_NOTES.md section 0): only the asked change; run only the tests that cover it (one unit file
+ one browser file); short replies, say what was not tested; branch `claude/tooner-studio-phase14q`; after push: `npx tsc --noEmit`,
CI check with `gh api "repos/shoaibdurrani3d-hash/rigtool/actions/runs?per_page=3" --jq '.workflow_runs[] | [.id,.head_sha[0:7],.status,.conclusion] | @tsv'`,
installer link https://github.com/shoaibdurrani3d-hash/rigtool/releases/download/tooner2-latest-claude-tooner-studio-phase14q/Tooner2-Setup-x64.exe
A1's UI is small (two status-bar switches + one example): describe it to the owner in one message before building it.

### A1 technical design (worked out 2026-12-05 by reading the renderer; nothing coded yet)

What exists:
- `tooner2/src/render/renderer.ts` draws every shape as an INSTANCED QUAD over its cached bitmap (atlas = one texture array).
  Instance layout `FLOATS = 50`: [0-5] affine rows (a c e / b d f), [6-9] local rect x0 y0 x1 y1, [10-13] uv rect, [14-17] tint,
  [18] page, [19] haze, [20] seed, [21] fade, [22-25] sway, [26-29] water / rim (`wa`), [30-33] style fx, [34-45] object map,
  [46] caster id, [47] additive flag, [48-49] SPARE. Attribute locations 0..12 (`sizes = [3,3,4,4,...]`, `offs = [0,3,6,10,...,46]`)
  are written in THREE places: the constructor's enable loop (~line 275), `shadowPasses`, `drawRange`.
- Vertex shader `VS` (~line 50): `l = mix(aRect.xy, aRect.zw, q)` per corner `q`, then the affine, then wind sway (`aSw`). Sway is drawn
  as several horizontal strips (instances) - the same trick works for a mesh grid.
- `push()` (~line 848, step 3 "instances") writes instances; sway = rows loop. `walk()` builds `Vis` (interface ~line 366) and culls
  by the shape's box + `pad` + `bendPad` (~line 680).
- `tooner2/src/core/skin.ts` (commit 2efced8, inactive): smooth binding by RESHAPING outlines (`skinPart`, `skinGeom`, `skinPoint`,
  `weightsAt`); wired into `applyRigs` (rig.ts: skin pass after the views pass; `RigPart.skin`, `setPartSkin`, `skinNeighbours`);
  unit test `tests/unit/skin.test.ts` (2, passing).

What to build:
1. `core/warp.ts`: `type Warp = { kind: "skin"; L: Aff; Li: Aff; b: number[]; k: number; eps: number }` (b = 10 floats per bone:
   D (6) = posed * rest^-1, rest head (2), rest tip (2); L = shape-local -> character rest space; Li = inverse of shape-local ->
   character posed space). `warpPoint(w, x, y)` (rest = L*p, weights by segment distance with power k and eps, sum of D_i*rest, back
   through Li) and `warpBox(w, box)` (sample a 5x5 grid). Later kinds: "cage" (FFD, C1); springs (B3) feed the skin's D matrices.
2. `types.ts`: `ShapeNode.warp?: Warp` - plain data, rebuilt by every applyRigs; strip it in serialize on save (optional).
3. `skin.ts`: `skinMode = { mesh: true }`. Mesh mode: `skinPart` sets `warp` on each shape and leaves `geom` = the drawn outline
   (restore `extra.skin0` if an outline-mode result is there); skip the put when the warp numbers are unchanged. Outline mode
   (`skinGeom`) stays for SVG / Blender export and comparison.
4. `renderer.ts`: FLOATS 50 -> 54, new attribute location 13 `aW0` (corner (1,0).xy, corner (0,1).xy); warp flag in d[48] (= aSc.z).
   VS: `if (aSc.z > .5) l = q.x < .5 ? (q.y < .5 ? aRect.xy : aW0.zw) : (q.y < .5 ? aW0.xy : aRect.zw);` (corners exact, so each cell is
   two affine triangles). Update the 3 sizes / offs places. `Vis.wp = nd.warp`; culling uses `warpBox`; no sway on warped shapes.
   `push(..., wp)`: grid nx x ny over the (inset) entry rect, nx / ny = clamp(round(size on screen / 20 px), 2, 24); each cell = one
   instance: rect = warped (0,0) and (1,1) corners, aW0 = warped (1,0) and (0,1), uv = the cell's sub-rect, d[48] = 1.
   The bitmap is NEVER re-rasterised for a pose change.
5. Wireframe: `meshView` flag; the Viewport overlay draws each warped shape's grid in world space; status-bar button "▦ Mesh".
6. Status-bar switch "Bend: mesh / outline" (`skinMode.mesh`, re-apply rigs) to compare speed and look.
7. Speed test example in `modes/charExamples.ts` ("15 · Speed test: bending with bones"): 3 biped characters whose limbs are ONE
   shape each spanning 2-3 bones (skinned with `setPartSkin`), torso, head; a looping procedural walk keyed on `rig.r.*` (48 frames);
   ~40 swaying plants behind. The status bar already shows "frame N ms · N fps" (Chrome.tsx ~line 161).
8. Tests: unit `tests/unit/warp.test.ts` (warpPoint equals skinPoint; box covers the bent outline; renderer-free); browser
   `tests/browser/c11mesh.cjs` (open the example, play, fps / frame ms reported, wireframe on, mesh vs outline pictures nearly equal at
   one pose, a pose change triggers no new raster jobs in mesh mode). Set `localStorage t2.charTab = "all"` in browser tests.
9. Notes entry in TOONER_PROJECT_NOTES.md; push; CI; installer; ask the owner to run the speed test on the PC (GATE: 60 fps).

Known A1 limits to state: clicking / selecting a bent part uses its unbent outline; SVG export is unbent until `skinGeom` is used
there; inner shade / masks on a bent shape do not bend yet.

---

## 8. CHARACTER EDITOR (owner 2026-12-05, approved with mockups - REPLACES the B1 sidebar UI)
Owner: "create the attach SVG system with drag and drop, it needs its separate popup UI or editor like Cartoon Animator where it shows
all the SVG parts on top as slots and I can drag and drop it on bones"; the B1 sidebar pieces (parts list, Attach button / tool, layer
order section, bend controls) and the automatic binding on import were wrong. One popup "🦴 Character Editor" with 3 tabs:
1. **① Attach parts** - SVG parts as slots along the top (thumbnail, name, "drag onto a bone" / "✓ bone"); drag a slot onto a bone
   (lights up) = attached where drawn; drop on a joint ● = bends over both bones. Right column: selected part (bone, Bend with joints,
   Smoothness, bones, Detach) + Layer order (drag, Copy to all views). Bottom: Template, Auto-attach by names (only when pressed),
   Fit skeleton (move joints), Detach all, Cancel / Done. Import character SVG opens it with NOTHING attached.
2. **② Bones & IK** - only the bones and their helpers (IK handles, body handle, pins); selected bone: FK / IK, IK chain, bend direction,
   limits, lock, pin; bone display; add / remove bone, fit joints; test pose (rest, mirror).
3. **③ 360 views** - BODY ONLY (the head has its own rig, settings and view widget in the Face rig: it can look one way while the body
   turns another). View widget 3 rows (up / level / down) x 5 (Side L, ¾ L, Front, ¾ R, Side R) + a back switch; click a circle = the
   base model faded behind; per part per view: move / scale / rotate, warp cage, edit points, hide, layer front / back; unset views
   blend from neighbours. Viewport after Done: select the body -> body turn widget (keys at the playhead); select the head -> the
   head's own widget. Views stored by (yaw, pitch) so a future 3D bone rig drives body and head views separately.
Sessions: E1 = editor window + Attach tab + remove the B1 sidebar pieces (BUILT 2026-12-05, notes "E1 DONE"); E2 = Bones & IK tab (BUILT 2026-12-05, notes "E2 DONE"); E3 = 360 views tab + viewport widgets.
Mockups: rig-editor-mockup.png, mockA.png (Bones & IK), mockB2.png (360 body views), mockC2.png (viewport widgets) - sent to the owner.

---

## 9. CHARACTER WORKFLOW v2 - APPROVED 2026-12-05 ("yes build V1"); V1 DONE, V2-V5 next (one session each)
Owner: modes like Blender (Object / Edit / Pose); the whole creation in the Character Editor (import -> rig or own bones -> attach with
IK / FK -> 360 views -> 3D pose widget); visible, editable mesh with smoothing only at joints and better smoothness; box-select of parts /
bones; remove features that offer less; clear tabs, bold headings 1-2 px bigger than settings, clear hover states, clean layout.
Mockups (scratchpad mock2, generator kept as tests/browser/mockups-character-v2.py): m1 Import, m2 Skeleton, m3 Attach (box-select),
m5 Bend & mesh, m6 360 views, m7 canvas modes.
1. **Character Editor = 6 steps** in a step bar (current = blue, done = green ✓, click any step): ① Import (SVG file, art from the
   canvas, or the stick person; parts preview with ✓ named / ? unnamed) ② Skeleton (template cards: Person, Animal, Bird, Snake / fish,
   Draw my own; ✥ fit joints, ➕ add, 🗑 delete, snap, Auto-fit) ③ Attach parts (slots, drag onto bone / joint, BOX-SELECT and Ctrl+click
   for several parts, bulk attach / bend / detach, layer order) ④ IK / FK (the E2 tab: bone settings, pins, test pose; box-select bones
   for bulk lock / limits / IK) ⑤ Bend & mesh ⑥ 360 views (body only; E3). Back / Next / Cancel / Done at the bottom.
2. **Bend & mesh (new bend model):** per bending part a BEND ZONE around each joint (above / below sizes, yellow handles on the part you
   drag); outside it the part is rigid (no extra points, no softening); inside, points TURN round the joint step by step (rotation
   blending, not matrix blending) so the elbow stays round and keeps its thickness. Bend shape presets Elbow / Round / Rubber,
   Smoothness, Keep thickness; mesh points: in the bend / elsewhere / across; the mesh shown (bright in the zone); Test bend slider + Wave.
   Today's weights soften the whole limb and pinch the elbow - this replaces them.
3. **Canvas modes** (Character mode sidebar, segmented control; Tab = Object <-> Edit, Ctrl+Tab = Pose): Object (whole character, no
   bones: size, opacity, turn widgets, props, open the editor) · Edit (one part: points, pen, add detail on top of a part, liquify,
   fill / line; other parts faded) · Pose (bones, IK handles, key / rest / mirror / auto-key, pose & animation library, 3D stage and
   timing, later the 3D pose widget). The Face rig keeps its own button (the head has its own rig).
4. **Removed / moved** (less useful or duplicated): New character section (stick person, Rig selected art, Import SVG) -> editor step 1;
   View section (8 buttons, slider) -> turn widgets on the canvas, turn presets -> Pose mode; Part and its views + views studio -> step 6;
   bone setup in the Pose panel (role, side, limits, lock) -> step 4 (turn values stay in Pose mode); tools Fit joints (J), Add bones (K),
   Bind to nearest -> step 2 / 3; Draw section -> Edit mode; Props -> Object mode; the long Examples list -> one "Examples ▾" menu.
5. **Style system** for the editor and the Character sidebar: cards with 13.5 px bold headings (settings 12 px), label / control grid,
   hover = blue outline + lighter row on every control, pill step bar, one primary (blue) button per card, help as "?" tooltips instead
   of paragraphs.
Proposed order (one session each): V1 editor steps 1-4 + box-select + style -> V2 canvas modes + sidebar cleanup -> V3 Bend & mesh ->
V4 360 views (E3) + turn widgets -> V5 link to the 3D pose / animation widget (plan D6 / G2).
**Status:** V1 DONE 2026-12-05 (notes: "V1 DONE"). The New character section moved into editor step ① already (part of item 4); the
rest of item 4 and the sidebar style are V2. Steps ⑤ and ⑥ are shown greyed ("coming next") until V3 / V4.

### V2 plan (approved 2026-12-05 "yes build V2"; V2 DONE - see the notes; mockup tests/browser/mockups-v2-modes.py -> m8)
- **Mode switch** at the top of the Character panel: ⬚ Object · ✎ Edit · 🦴 Pose + 🙂 Face (the face rig, as today). Replaces the
  Build & rig / Poses & animation tabs. Tab = Object <-> Edit, Ctrl+Tab = Pose. Remembered (localStorage, for all documents).
- **Left tool strip per mode** (only that mode's tools): Object = Select (V), Stage (G), Free transform (Q). Edit = Edit points (D), Pen,
  Curve pen, Freehand, Brush, Rectangle, Ellipse, Polygon, Star, + / − point, Liquify, Gradient, Free transform. Pose = Pose (B), Stage (G).
  Pressing a tool key of another mode switches to that mode.
- **Canvas per mode:** Object = a click selects the whole character, bones hidden. Edit = a click selects one part, the other parts of
  that character fade to 25 %, shapes drawn while a part is chosen go into that part. Pose = bones, IK handles, pins (today's Pose tool).
- **Object cards:** "▶ Examples" menu (one dropdown, replaces the list) · character card (Size, Opacity, 🦴 Character Editor…, ＋ New
  character…) · Turn (view slider + 8 view chips; stays until the V4 turn widget) · Props in hands · Character (Remove skeleton).
- **Edit cards:** Part chips · Look of the part (fill, line, picture into the shape) · the part in this view (own drawing here, hide in
  this view, shape sets, between views: morph / swap) + Views studio… (both move to editor step ⑥ in V4) · tool options (liquify,
  brush, transform) as today. With no character selected: the drawing tools + "＋ New character…" (draw, select, use in step ①).
- **Pose cards:** Pose (◆ Key pose, ↺ Rest pose, ⇋ Mirror, Auto-key, 📍 Unpin all) · selected bone's turn values (turn, forward /
  back, toward front, own view turn, ◆ keys) with a line "Bone setup is in the Character Editor › IK / FK" · Turn presets · Pose &
  animation library · 3D stage & timing.
- **Removed:** tools Fit joints (J), Add bones (K), Bind parts to nearest; bone name / role / side / limits / lock / delete / remove in
  the Pose card (all in the editor); the Examples list; the Draw section (its tools are Edit mode's strip).
- **Style:** the editor's card style for the whole Character panel (13.5 px bold headings, label / control rows with hover, blue hover on
  buttons, one blue main button per card).
- **Tests:** tests that open tabs (`.char-tab`, `t2.charTab = "all"`) switch modes instead; tests of the removed bone setup / Add bones /
  Bind controls move to the editor flow; new unit test (mode -> tools / visibility) + browser test (modes, Tab keys, fading, cards).

### V3 plan (approved 2026-12-05 "yes build V3"; V3 DONE - see the notes; mockup tests/browser/mockups-v3-bend.py -> m9, based on m5)
- **Where:** Character Editor step ⑤ Bend & mesh (enabled). Part row on top: bending parts ✓, rigid ones "＋ make it bend". Right:
  part card (Bends / Rigid), Bend shape cards (Elbow / Round / Rubber), Bend zone (above joint, below joint, smoothness, keep thickness),
  Mesh points (in the bend, elsewhere, across, show the mesh on the canvas, copy to every bending part). Stage: the part with its mesh,
  two yellow bars per joint (drag along the bone = the zone), the joint ● (a part over 3 bones: click a joint to pick it); a Test bend
  slider + ▶ Wave + ↺ (a test, not saved). The Attach step keeps only "Bend with joints" on / off (smoothness + bone chips move here).
- **New bend model** (core/skin.ts + core/warp.ts, both mesh and outline mode): the part's bones as a chain; a centre line made of the
  bones with a smooth curve at each joint from (joint - above) to (joint + below) - a cubic curve whose roundness is the smoothness. Each
  point of the drawing gets (along, across) on the REST centre line; posed = the same curve built from the posed bones, point = curve
  (along) + across x normal. So: at rest nothing moves; outside the zone the part is exactly rigid with its bone; the curve meets the
  bones exactly at the zone ends (the hand / foot still sits on the forearm / shin end); inside the zone the width is kept (round elbow,
  no pinch). Keep thickness < 100 % = the inside of a sharp bend squashes instead of overlapping. Parts over bones that are not a chain
  (e.g. a torso over the spine and both arms) keep today's weights.
- **Presets:** Elbow (zone 20 % / 20 % of the bones, smoothness 0.4), Round (45 % / 45 %, 0.8; the default), Rubber (90 % / 90 %, 1.0
  = the whole limb curves like a hose).
- **Mesh points:** rows in the bend (2-16), rows elsewhere (1-8), columns across (1-12) - the GPU grid uses these lines instead of
  today's even grid by screen size; the outline mode cuts the outline at the same rows. ▦ Mesh on the canvas shows them (bright in the
  zone).
- **Saved:** Skin gets `shape`, `zones` (per joint: above / below), `smooth`, `keep`, `mesh` {bend, rest, across}; older skins convert
  on load (soft -> zone + smoothness), they look the same at rest.
- **Tests:** unit (rest = no change; rigid outside the zone; width kept at a 90 ° bend; the end meets the next bone; presets; old skin
  conversion; mesh rows) + browser (step ⑤: part row, presets, sliders, drag a yellow bar, test bend + wave, pixels of a bent elbow, mesh
  on the canvas). Not in V3: FFD cages (D3), sleeves / cloth (D2).

### V4 plan (approved 2026-12-05 "yes build V4 and make sure multi-angle 3D motions to 2D work without flaws with every character"; V4 DONE - see the notes; mockup tests/browser/mockups-v4-views.py -> m10, from m6 + mockC2)
- **Editor step ⑥ 360 views (body only)** enabled. Right: Body view grid 3 rows (Up / Level / Down) x 5 (Side L, ¾ L, Front, ¾ R,
  Side R) + "Back half" (Side R, ¾ back R, Back, ¾ back L, Side L); yellow = this view, blue = has its own settings, grey = blends from
  its neighbours; click a dot = go to that view (a test: Done / Cancel put the view back); Mirror to the other side; Copy to neighbours.
  Stage: the character in that view, the base model (front, level) as a dashed outline behind, tools ⤢ move (drag a part = move it in
  this view), 👁 hide / show a part here, 🦴 test pose; the head greyed (its own rig). Part card: Move x / y, Scale, Turn, Hide here,
  Reset this view. "Drawing in this view" (the part's own drawing per turn view: own drawing here, Views studio - moved here from Edit
  mode). "Layer in this view": To front / To back.
- **Data:** `rig.pitch` (-1 down .. 1 up, keyable "rig.pitch" like "rig.view"); `rig.vt` = per view key ("turn:row", turn 0 / 45 /
  ... / 315, row -1 / 0 / 1) per part {x, y, s, r, h}. Evaluation (applyRigs, after the bones place the parts): per row, the set views
  blend along the turn (front-level is the base = no change; a left view not set uses its right twin mirrored); up / down rows add their
  difference to level, blended by the pitch. The offset turns / scales the part round its bone's joint; bending parts bend first, then
  move with it. Hide = the part's shapes hidden in that view.
- **Canvas turn widgets (Object mode):** the selected character gets its Body turn widget next to it (same grid; drag the dot = any
  turn / up-down in between, keys at the playhead with Auto-key, a ◆ key button). The Object mode "Turn" card shows the same widget
  (replaces the slider + 8 view buttons) + Back half + Turntable preview + the typed angle. A face (Face rig) selected: the Head turn
  widget = one row driving the face's own Turn (head up / down needs the head-turn drawings: plan D5).
- **Not in V4:** a warp cage per view (D3 FFD), head up / down (D5), the 3D pose widget (V5).
- **Tests:** unit (only front set = no change elsewhere; front + side set -> ¾ halfway; the up row adds its difference; left uses the
  right mirrored; hide; a bending part moved by its view offset; rig.pitch keys) + browser (step ⑥ grid, go to a view, drag a part, scale
  / turn / hide / reset, mirror, copy to neighbours, the base outline, the canvas widget drag sets turn + up-down and keys, the Object
  card widget, the head widget row).

### V5 plan (approved 2026-12-06 "yes build V5 exatly like you share the mockups"; V5 DONE - see the notes; mockup tests/browser/mockups-v5-motion3d.py -> m11)
Cartoon Animator's "Import 3D Motion" for Tooner 2 (plan G4; owner notes TOONER2_FEATURE_NOTES.md sections 9, 10, 13): one motion
seen from any side, live on the character, then written to the timeline.
- **Open:** Pose mode > Library card "🎥 3D motion…" (and a motion's right-click "Open in 3D motion"). A window like the Character
  Editor, for the selected character. **Live:** the character on the canvas plays the motion with the panel's settings while you change
  them; nothing is saved until **Apply to timeline** (Cancel = as before). Several characters selected = each gets the same motion and
  its own projection.
- **Left - the motion:** Library (the 164 animations by category + search, a moving thumbnail each) · Mine (saved / imported) · File
  (Import a BVH; FBX in V5b). Name, length, frames.
- **Middle - the stage:** the 2D character playing it + a **3D view** inset: grid floor, the motion's 3D dummy (left blue, right
  orange, spine green), the projection camera on a ring around it - drag the 🎥 round the ring = the projection angle; ⌂ home, ⟳ orbit.
  Transport: ⏮, play / pause (Space), loop, 0.5x / 1x / 2x, frame scrubber, frame n / N.
- **Right - tabs (bold headings, one card per group):**
  * **Projection:** Camera projection -180..180 (top-view dial with the camera on the ring + slider, ticks every 45; chips Front, ¾ R,
    Side R, ¾ back, Back, Side L -90). **Turn with the motion** (when the 3D body turns - a turn-around walk, a spin - the 2D
    character turns too: rig.view keys follow the body, so its 360 views from V4 switch by themselves). **Lock to hip** (the camera
    turns with the hips: a spin never looks flat). Apply: start at the playhead, loops, blend in from the current pose (frames).
  * **Motion:** Ground offset (lower = crouched, higher = bouncy); **Foot contact** (a foot that stands is pinned for those frames:
    no sliding, released when it lifts); **Hand contact** (the same for hands: push, climb); **Root motion** (moves across the screen /
    on the spot); **Flip body** (the same motion the other way); Speed.
  * **Body:** Motion offset Neck / Torso / Hip (0..200 %: smaller / bigger moves, e.g. a deeper bow); **Enable Z axis** + amount
    (walking toward the camera = bigger and lower on screen, away = smaller - keys the size, true depth); **Foot rotation** (feet tilt
    with the motion; off for a flat front view); **Back character** (walking backwards shows the back views).
  * **Camera:** **Camera tracking** (the scene camera follows the character - the side-scroller: projection -90 + tracking, the
    scenery slides by with its parallax depth); follow X only / X + Y; smooth; lead.
- **How it works:** library motions already hold two angles per bone (side to side + forward / back), so projection = the view the
  motion is seen from (the character's turn at each frame = projection + the motion's own body turn). A BVH is read (hierarchy +
  frames), its joints mapped to the person skeleton by name (Mixamo, CMU, Truebones names; a map card for unknown ones), and each frame
  turned into our values: the root's turn -> the view, the root's move -> body x / y (+ Z depth), each bone's 3D direction -> its two
  angles. Saved to "Mine". Apply writes ordinary keys (bones, view, body, size for Z, pins for contact, the camera for tracking) - one
  undo; afterwards they are normal keys to edit.
- **Checks (like the V4 motion check, extended):** every projection angle on the 3 kinds of character - feet on the ground, planted
  feet slide less than 1 % of the height, no pops while the body turns, no layer flicker, hands / feet at their joints.
- **Not in V5:** FBX (V5b: needs its own binary reader), motion clips on the timeline (Align / Break / Time warp - plan A3 clips),
  the 2D motion key editor with constraints, hand sprite switching (needs hand drawings per view), FFD (V6), Free bones (plan B2).
- **Decisions:** built with the proposed defaults (the owner approved the plan without changing them): (1) BVH now, FBX next (V5b);
  (2) Apply writes keys (clips later with A3); (3) after V5: V6 FFD on characters (plan C1), then Free bones (plan B2).
- **Tests:** unit (projection = view at each angle; flip; ground offset; foot contact keeps a planted foot within 1 % while the body
  moves; Z amount -> size; turn with the motion -> view keys; lock to hip; a small BVH parsed + mapped + applied) + browser (open the
  panel, pick a motion, live preview on the canvas, drag the camera on the ring, every tab's controls, Apply -> keys, one undo, Cancel
  leaves nothing, camera tracking keys) + the motion check on panel output at 8 angles.
### G3 plan - the library in 3D, selectable 2D / 3D (owner 2026-12-07: "CONVERT THE LIBRARY TO 3D, or make a new library with same poses and show it as selected option so I can use 2D and 3D for poses and animation. 3D animation and poses need to work with 3D motion rig perfectly"; mockup m14; APPROVED 2026-12-07 - 3D is the DEFAULT library, the review starts with Standing; next: G3a in a new session)
Why: a library pose is drawn from ONE view - front ("f", 301 poses / 61 motions) or side ("s", 364 / 103). The rig stores two angles
per bone (side turn seen from the front + forward swing seen from the side); a 2D pose fills only one, so it reads right only from
its own view (crossed arms show through the back, a front-drawn lotus hangs its legs straight down from the side). Proof (base
character, arms crossed / lotus with the missing angle set by hand): scratchpad poc/poc.png - right from every view.
- **Data:** a second library file `src/data/stickrigLib3d.json` with the SAME ids, names, categories (so 2D <-> 3D is one switch):
  every pose / motion key stores both angles per bone (+ root x / y, body yaw). Made by `scripts/lib-to-3d.ts` from the 2D file: the
  drawn angle is copied exactly (the 3D pose looks the same as the 2D one from its own view), the missing angle comes from RULES +
  a per-entry fix table `src/data/lib3dFixes.json` (filled in the review). Each entry: auto | checked.
- **Rules (first pass):** front-drawn -> forward swings: forearms / hands across or in front of the torso, at the face / chest, or
  raised in front -> forward (40-90 deg, by where the hand lands); sitting / kneeling / crouching / cross-legged (category + knee
  angles) -> thighs forward 45-90, shins back to the floor; standing / hanging limbs -> 0. Side-drawn -> side turns: arms hang at the
  rest spread, legs hip width, crossed legs keep crossing, a raised arm opens a little sideways. Motions: the same per key, then smoothed
  across the keys (no flicker); walks / runs: arms swing slightly across, feet hip width.
- **Review pass (with the owner):** a sheet per category - every pose on the base character in 5 views (0 / 45 / 90 / 135 / 180) -
  fixes go into the fix table and the entry becomes "checked". About 30 pose categories + the motion groups.
- **UI (mockup m14):** Pose > Library: [2D | 3D] switch (remembered), same categories; thumbnails from the 3D pose at 3/4; ✓ checked /
  • auto badge. Apply pose / animation from 3D = keys with both angles; Mirror, Exaggerate, Body parts, in-between styles unchanged.
  My poses already store both angles (shown in both). 3D Motion sidebar: Library [2D | 3D]; a 3D library motion is true 3D like a BVH
  (projection angle, Lock to hip, foot / hand contact, Z depth, the keyable 3D camera use both angles). The Pose tab's 3D widget shows
  the 3D entry on the mannequin.
- **Tests:** unit - every 3D entry seen from its drawn view equals the 2D pose (angle-exact); the "crossed / in front" set is hidden
  behind the body at 135-225; motionViews runs the 3D library motions on every kind (stick, sample svg, own art, base); browser - the
  switch, apply a 3D pose, 3D Motion with Library 3D.
- **Sessions:** G3a = converter + rules + 3D file + the switch + 3D Motion source + tests (one session); G3b(+c) = the review pass,
  category by category, owner looks at the sheets (one or two sessions).
- **Owner decisions:** 3D is the default (the switch remembers the last choice); the review starts with Standing.
- **G3a DONE (2026-12-07):** converter at run time (core/lib3d.ts, no second JSON file), fix table data/lib3dFixes.ts, the switch in Pose > Library and 3D Motion, tests. Thumbnails still 2D. NEXT: G3b review (Standing first).

### BR plan - brush engine, Photoshop-style, vector + raster (owner 2026-12-08 with two Photoshop brush videos: "the brush setting panel you have created has no options like photoshop has, I need them same with brushes. they can be raster and vector"; mockup tests/browser/mockups-brush.html -> m16; APPROVED 2026-12-08 "approved, vector default, yes abr, x2, start BR1")
One engine, one Brushes panel, one Brush Settings for the Brush tool everywhere (Environment, Character Edit + Create step, Animate, VFX);
replaces the old Brush panel and the K2b 5-section panel. Strokes are dabs of a tip stamped along the path (GPU).
- **Options bar (A):** brush picker, Brush Settings (F5), Output Vector | Raster, blend Mode (Normal ... Luminosity; Behind / Clear on
  raster), Opacity + pressure, Flow, Airbrush (build-up), Smoothing % + options (Pulled String, Stroke catch-up, Catch-up on stroke end,
  Adjust for zoom), Angle, pressure = size, Symmetry, Eraser, Save preset. Keys: [ ] size, Shift+[ ] hardness, 1..0 opacity, Shift+1..0
  flow, Alt eyedropper.
- **Brushes panel (B):** sets (General, Dry media, Wet media, Special effects, User Created), tip + live stroke thumbnails, size, search,
  reorder / into sets, New brush / New set / Tip from selection, Import .abr (sampled tips + stored settings).
- **Brush Settings (C + D):** Brush Tip Shape (tip grid, size, flip X / Y, angle + roundness widget, hardness, spacing), Shape Dynamics,
  Scattering, Texture, Dual Brush, Color Dynamics, Transfer, Brush Pose, Noise, Wet Edges, Build-up, Smoothing, Protect Texture - all
  Photoshop's settings, every jitter with a Control (Off, Fade, Pen Pressure, Pen Tilt, Stylus Wheel, Rotation, Direction, Initial
  Direction); locks; live preview. Vector only: Taper ends, Join into one shape.
- **Vector (default) vs Raster (E):** vector = centre path + pressure samples + recipe (editable with Edit points / Curvature pen /
  Width, change brush = repaint, bends with FFD / Liquify / Warp / bones, Expand = filled shapes); raster = Paint layer node (pixels,
  x2 canvas, Eraser, blend modes, lock transparency, PNG in the file, bends as a textured mesh, Rasterize a vector stroke).
- **Sessions:** BR1 engine + vector strokes (tips, dynamics, scattering, transfer, smoothing, page C); BR2 Brushes panel + all other
  sections + options bar + ~40 built-in brushes in 5 sets + .abr import; BR3 raster Paint layers + Eraser.
- **Questions:** default output Vector? .abr import in BR2? Paint layer x2 resolution (or x1)?
- **BR1 DONE 2026-12-08** (see the notes). NEXT: BR2.
- **BR2a DONE 2026-12-08:** Texture, Dual Brush, Color Dynamics, Brush Pose, Noise, Wet Edges, Build-up, Protect Texture. NEXT: BR2b (Brushes panel, options bar, ~40 brushes, .abr import, picture tips).
- **BR2b DONE 2026-12-08:** Brushes panel, options bar, 40 built-in brushes in 4 sets, .abr import, picture tips (see the notes). NEXT: BR3 (raster Paint layers x2 + Eraser).
- **BR3 DONE 2026-12-08:** raster Paint layers x2, Eraser, paint modes, Lock transparency, Rasterize / Expand (see the notes). BR plan complete.
- **Guides (owner 2026-12-08):** 📖 on section titles -> a detailed guide (options, looks, animation ideas, Save as PDF); every new feature adds its guide; older features to follow.

### K plan - character creation, tools, presets, shortcuts (owner 2026-12-08, with screenshots + an Illustrator Curvature-tool video; mockup tests/browser/mockups-k-create.html -> m15; APPROVED 2026-12-08 "yes approved, start K1, both answers yes": R + X / Y = turn up-down / sideways on characters and 3D objects; saved characters in the app user folder + Export JSON)
Owner, short: premade characters (stick person, our base character) + add complete SVG characters; the editor's first step = Create
(drawing tools, fills, brush, warp / FFD presets, layer panel with order / Alt+drag copy / symmetry / live preview; body + head only,
no face; parts named by groups as today); then an optional 360 View Creator (View Studio with a Curvature pen, background, reference
picture, shapes kept from the drawing, copy a view into another); then Skeleton + IK/FK, Attach, Bend & mesh; Finish = save to the
library (100 x 100 front thumbnail under "New character"). The editor shows ONLY the character (the screenshot shows a scene rectangle in
it). The new tools in the side toolbars of Environment, Animate, Character (old versions removed). Save preset -> JSON for brushes,
light setups, FFD modifiers, poses, animations, shown under "User Created". Settings: UI colour, fonts, snapping. Blender keys G / S / R
(+ axis), + / - (Shift = x10) for modifier / FFD intensity or 1 px / 10 px moves, Ctrl+[ / ] order - context-aware (timeline = keys,
sidebar = the focused setting, canvas = the selection).
- **K1 Characters list + save (1 session):** Character mode › Object › Characters: Ready-made (Stick person, Base character, "+ SVG…"
  = a complete SVG character into the editor), My characters (saved: JSON in the app's user folder + localStorage index, 100 x 100
  front thumbnail; ⋯ Edit / Rename / Export JSON / Delete; click = add to the scene). Finish step: Name + [✓ Save to My characters] +
  Export JSON. The editor isolates the character (everything else hidden while it is open, plain background). Tests: unit (save /
  load round trip, thumbnail), browser (save from Finish -> listed -> click adds it rigged).
- **K1 DONE 2026-12-08** (see the notes).
- **K2a Create step - drawing + layers (1 session):** new step 1 in the editor: its own canvas; tools Select, Edit points, Pen,
  Curvature pen (Illustrator: click = smooth points, hover a point = move it, drag an edge = bend smoothly, Alt-click = corner),
  Freehand with Smooth, Shapes. Layers panel: groups / names (Head, Body, arm_L…; a checklist of the parts the skeleton needs), drag =
  order, Alt+drag = copy, Symmetry (draw one half, the mirror follows live; "Make real" splits it into its own shapes, arm_L -> arm_R
  named automatically), live preview (front + a turning thumbnail). Body + head only (no face). Re-uses today's pen / path code.
- **K2a DONE 2026-12-08** (see the notes; the real canvas moves into the editor for Create).
- **K2b Create step - paint (1 session):** Width tool (drag on a stroke = thicker / thinner, Blender-like thickness brush) + stroke
  weight / profiles; fills Solid, Gradient, Freeform gradient (points of colour, new renderer fill), Pattern / image (upload, tile
  size, offset, rotation, tint); Brush with custom styles + a Photoshop-style Brush Settings panel (tip shape, size / angle /
  roundness, spacing, shape dynamics, scattering, smoothing, preview stroke); Warp + FFD (default presets + settings only, no motion
  clips).
- **K2b DONE 2026-12-08** (see the notes; Warp, Liquify and FFD added to Create at the owner's request).
- **K3 Views step + new order (1 session):** order Create -> 360 views (optional, Skip) -> Skeleton + IK/FK (today's steps 2 and 4
  together) -> Attach -> Bend & mesh -> Finish. Views before the skeleton: the parts' names give an auto-fitted skeleton in the
  background (adjusted in step 3). View Studio: Curvature pen, background colour, reference picture per view (opacity), each view
  starts from the drawn shapes (auto-turned as today), Copy from view… / Paste into this view, Reshape (FFD) + Clip as now.
- **K3 DONE 2026-12-08** (see the notes).
- **K4 Tools everywhere (1 session):** the new pen / curvature / freehand / width / brush / fills / warp / FFD in the side toolbars of
  Environment, Animate and Character, grouped (Draw · Paint · Deform); the older duplicates removed (Pen tool v1, Curve pen, the old
  brush panel…), their shortcuts kept.
- **K4 DONE 2026-12-08** (see the notes; VFX included at the owner's request).
- **K5 Presets (1 session):** "Save preset" -> JSON file (backup) + listed under **User Created** in its section, "Import preset";
  brushes, light setups, FFD modifiers, poses (My poses move here), animations (keys of a character's clip). One preset format
  {kind, name, version, data}.
- **K5 DONE 2026-12-08** (see the notes).
- **K6 Settings + Blender keys (1 session):** Shortcut settings: UI colour (accent + panel shade), font (family, size), snapping
  (default on / off, kinds, distance). G move / S scale / R rotate as modal tools (move the mouse, click / Enter = done, Esc / right
  click = cancel, type a number; X / Y = lock the axis; R + X / Y = turn up-down / side-to-side on characters and 3D objects);
  + / - = the focused setting or the selected FFD / modifier intensity (Shift = x10), on the canvas 1 px / 10 px nudges;
  Ctrl+[ / ] order (exists). Context: timeline focused = keys (G moves keys, S scales them in time), a sidebar field = that field.
- **Order (recommended):** K1 -> K2a -> K2b -> K3 -> K5 -> K6 -> K4 (K4 last: it moves the finished tools). G3b (library review)
  fits anywhere in between.
- **Questions:** R with X / Y / Z - on a flat shape only Z (on-screen turn) makes sense; on characters / 3D objects X / Y as the turn
  up-down / sideways: OK? Saved characters in the app's user folder (survive reinstall) + Export JSON: OK?

### V7 plan (proposed 2026-12-06, waiting for approval): the owner's base character + Cartoon Animator style sprite hands / feet
Owner: "I have added the character that need to be used as base model in app and in your testing of pose, animation and motion tools.
In the character I have added Head, Body, arm_L, arm_R, hand_L, hand_R, leg_R, leg_L, foot_L, foot_R. I want this system to work exactly
as cartoon animator. For hand and foot I want the same sprite system where we can change the hand and foot with some image slider like
in blender addon, that's what cartoon animator is using, or we can create new shape in Character View Editor."
- **Base model:** the owner's charactorMain.svg (hoodie, jeans, front view) becomes a built-in character: Character mode > New character >
  **Base model** (the stick person stays in the list). Its 10 groups bind to the biped bones by name: head -> head (+ neck), body -> chest
  + hips, arm_L / arm_R -> upper + lower arm (one drawing bent at the elbow with the V3 bend mesh), leg_L / leg_R -> thigh + shin (bent
  at the knee), hand_L / hand_R -> hand SPRITE parts, foot_L / foot_R -> foot SPRITE parts. Joints auto-fitted (shoulder at the sleeve
  top, elbow half way, wrist at the cuff; hip, knee, ankle). Every character test (pose, 3D Motion, record, library motions, FFD on a
  character) uses this model from then on.
- **Sprite parts (the CTA sprite switch):** a part can hold several drawings ("sprites"): fist, open, point... Selecting the part shows an
  **image slider** in the sidebar - a strip of thumbnails you scroll / drag through (like the Blender image-switch add-on); the one under
  the marker is shown; ◆ keys it at the playhead (a step key on the part's "rig.s.<part>" row; the timeline row shows small thumbnails
  at its keys). [ / ] = previous / next sprite. Each sprite can have its own drawing per turn view (front / 3/4 / side / back, V4).
  The pivot (wrist / ankle) is set per sprite, so a new hand still sits on the arm.
- **Starter sprites in the base model's style:** hands x 12 (relaxed, open, fist, point, thumbs up, peace, OK, grip / hold, wave, palm up,
  claw, pinch) and feet x 6 (flat, tiptoe, heel, side, lifted, back); left ones mirrored from the right; drawn as SVG in the same flat
  colours as the owner's file.
- **Character View Editor - new shapes:** + Sprite: import an SVG / PNG, duplicate one and edit it (pen / direct select / shape tools),
  or draw a new one; rename, reorder, delete; set its pivot; per view.
- **Pose tools:** the pose library and hand-gesture presets carry sprite choices; Copy / Paste pose and Motion record key them too.
  3D Motion / BVH fingers -> the nearest hand sprite comes later (V7b).
- **Questions for the owner:** (1) is "_L" the character's OWN left (the right of the picture in a front view) or the left of the picture?
  In the file arm_L is on the picture's left (x 0..65), so I would read the names as picture sides unless told otherwise; (2) shall I draw
  the 12 + 6 starter sprites in the file's style, or will you send the drawings; (3) Base model as the default New character?
- **Process:** this plan -> mockup m14 (the image slider in the sidebar, the sprite strip on the timeline, the editor's + Sprite) ->
  approval -> build (a new session: one feature per session).
### V6 plan rev 2 (2026-12-06, owner: "the ffd modifiers you are adding are ... just showing scale x and y stretches not the proper custom look cartoon animator give ... I need exactly the same style of FFD with same or better quality"; "don't start creating things, first tell me how"; with the Enlivening Moves video: "check the presets we need to have in library, create all of them") - replaces the cage maths and the presets of the plan below; the rest of it (card, layers, keys, clips, on top of bones, spring in V6b, no part targets yet) stays
Why the first try looked cheap: it used a Bezier (Bernstein) cage - the art never reaches the points you move, every point pulls a little on
the whole object, so every edit reads as an overall X / Y stretch; and its presets were formulas (scale about a line), not shaped motions.
What Cartoon Animator does (owner's videos, frame by frame): the art sticks to its lattice points (the dinosaur's head lunges, turns up,
bends forward while the body and legs stay); several points move / turn / scale as one piece (a box with handles round the selected
points); any columns x rows fitted to the art (the dinosaur: 5 x 4); keys are written by themselves, with transition curves; presets are
shaped multi-key cage motions (curved edges, fans, trapezoids, page curl, bent-top shear, round expansion, V / ^ wing shapes, melt, drip);
layers stack (Additive) with an overall intensity; clips work on any prop / picture / text / character, and on top of character motion.
- **Engine (new):** an INTERPOLATING cage: the art passes exactly through every lattice point; between points smooth bicubic (Catmull-Rom)
  blending, so a local edit stays local and curves stay smooth (option Straight = flat cells; 2 x 2 perspective = a true projective map).
  Grid 2..9 columns x 2..9 rows, fitted to the art (a character: its rest box). Drawn on the GPU as a dense mesh warp (kind "cage", on top
  of the bones' own warp): nothing is re-rasterised per frame, so playback stays smooth; the CPU path for export.
- **Editing like CTA:** click / Shift+click / box select points; the selected points get a transform box (move, rotate handle, scale
  corners, stretch edges); soft falloff (optional), mirror, nudge, reset selection, copy / paste a cage shape between keys.
- **Keys + curves:** auto key at the playhead; about 12 curves as thumbnails (Linear, Smooth, Accelerate, Decelerate, Ease in-out,
  Pause & move, Anticipate, Overshoot, Bounce, Elastic, Hold, Step); keys dragged on the timeline.
- **Library = all the Enlivening Moves clips, our own versions** (made here, not copied): each clip a keyed cage animation built from
  shape tools (bend, bulge, taper, lean, twist, wave, squash keeping volume, collapse to a point, V / ^ wings, drip / melt) with real
  timing (anticipation, overshoot, settle); Transform / Entrance / Exit clips also key the object's position, size and turn; L / R =
  mirrored, 1S / 2L / 3E = timing / size variants of one move. 147 + 5 sample blobs:
  - Special Effects (50) - Entrance (12): Cautious L / R, Extend, Grow, Plop Down, Pump Up, Reveal L / R, Show Up L / R, Shy L / R.
    Exit (12): Hide L / R, Wiggle & Withdraw, Jump & Implode, Melt, Slip Out L / R, Sucked Away L / R, Squeeze & Exit, Vortex,
    Jiggle & Withdraw. Effect (26): Bend & Rebound L / R, Breathe, Breeze, Cheer, Contract, Disturbed, Jiggle Left & Right, Jiggle Up &
    Down, Point, Puff Up, Pulse, Sag, Scared, Squeeze Up, Squeeze, Stretch & Tremble, Stretch Top, Sway, Throb, Turn Around, Turn L / R,
    Wiggle, Wind L / R.
  - Perform & Interact (71) - Move (22): Drift Off, Flap Fast / Slow, Flop, Flutter, Happy Kicks, Hop 1S / 2L / 3E, Leap L 1S / 2L / 3E,
    Leap R 1S / 2L / 3E, Leap Slow L / R, Skip L / R, Swim, Waddle, Wriggle. Perform (26): Body Slam, Bop, Cheer L / R, Impatient, Peep
    L / R, Puff L / R, Rise, Roll Up, Shift L / R, Shove L / R 1S / 2L / 3E, Smothered, Snore, Stroll, Topple, Tornado, Weep, Wobble.
    Interactive (23): Blown L / R, Cower, Erupt, Hit L / R, Knock L / R, Knocked Up, Look L / R, Nudged L / R, Pull L / R, Rebound L / R,
    Scream L / R, Stab L / R, Wobble, Yell.
  - Combination (15): Alarmed, Attack, Chatty, Cheerful Dance, Faint, Graceful Dance, Jump & Glide, Panic, Poked, Provoke, Rant,
    Search, Slip & Fall, Weep, + one of our own (its label never shows in the video).
  - Transform (11, they move the object too): Cheer & Jump, Crawl, Drift, Fly, Fly Fast, Fly Slow, Hover, Jellyfish, Jump & Glide,
    Jump L / R.
  - Bonus: 5 sample blob characters of our own to try the clips on.
  The editor's quick shapes (the ~40 the owner chose: basic, squash & stretch, shear, convex / concave) become one-click cage shapes /
  short motions made with the same shape tools.
- **Thumbnails:** drawn with the real engine on a sample blob; they play on hover; hover also previews on the selected object.
- **Phase order (owner 2026-12-06: "we will create the spring and free animate tool in later phase right?" - yes):** V6 = FFD (engine,
  arc in-betweens so a turned region keeps its size, the editor, the clip library) -> V6b = Spring (on FFD layers, then spring bones) ->
  Free Bones (plan B2, the free animate / puppet tool on any object) -> V7 = the owner's base character + sprite hands / feet.
- **Done so far (2026-12-06):** engine + GPU cage warp + 16 clips (2edb815); "add option to add as many rows and columns we want to make it
  smooth and some extra smoothing options" -> grids up to 64 x 64, Softness (exact <-> extra smooth B-spline, corners exact), Mesh detail
  Normal / Fine / Ultra, subdivide, relax (6a31ff1); "make the dino animation with high smooth quality ... without any edges issues" -> a
  fine GPU mesh by default under FFD (the neck outline had small facets), stretched parts drawn sharper, a 6.5 s dinosaur showcase at 2x
  (c7b0134; tests/browser/ffd-dino.cjs, the owner's art is passed in with ART=dir, not kept in the repo).
  Owner 2026-12-06 "continue here, start with the arc fix" -> **arc in-betweens** (src/core/ffd.ts `arcSeg` / `arcPts`, on by default,
  layer param `arc: false` = the old straight lines): between two keys every lattice edge (across, down, both diagonals) turns by its own
  angle while its length goes from one key's to the next, and the points are fitted to the edges (least squares; one banded Cholesky per
  pair of keys, kept on the parsed key; ~0.1 ms a frame on 5 x 6, 3 ms on 64 x 64). Edges of cells that only turn / scale between the
  keys weigh most, cells that bend or shear (a neck) take the slack; points that do not move stay exactly put; Overshoot / Elastic carry
  the turn past the key. A head turned 40 / 90 / 120 deg keeps 99.6 %+ of its size half way (straight: 94 / 71 / 50 %). Turns are measured
  in the real shape (box width / height). Unit test ffd.test.ts "arc in-betweens"; video: straight vs arc on the dinosaur (ARC=0 / 1).
  Owner 2026-12-06 "continue with the FFD editor and complete the free animate, spring tool like cartoon animator have with all the
  spring preset and options" + "your FFD doesn't have falloff / radius effect" -> **built (d5c27d0 + this commit), Animate mode** (it
  was a placeholder): ▦ FFD Editor (F), 🦴 Free bones (Shift+B), 🤸 Pose bones (P); Spring in the bones panel and on FFD layers.
  - FFD Editor (as CTA's: Ctrl/Shift click, box select, RTS + numeric, Mirror H / V + Mirror edit M, Flip, Align x6, Average A, Align
    to root, Intensity - / +, Reset selected / all R, Set key, presets 1-6, Additive, Load / Save presets, Show bones B) + FALLOFF
    (radius % of the box + Smooth / Linear / Sharp / Round curve; the dashed circle shows the reach; mirrored twins too), layers
    (add, rename, on / off, solo, delete, intensity keyable), lattice Cols / Rows 2..64 (keys resampled), Subdivide, Mode, Softness,
    Mesh detail, Arc in-betweens, keys with curves, 47 still shapes in 6 tabs (Basic, Squash & Stretch, Shear, Convex & Concave,
    Perspective, Acting; core/ffdShapes.ts), the 16 motion clips, Mine (save shape / clip, .t2ffd file), Spring on FFD (preset,
    Bounciness, Speed, Gravity, Strength, anchor side). Timeline: FFD keys on the layer row (orange, click = go there).
  - Free bones (core/freeBones.ts, modifier "bones", one per target; any object, group or part): Add Bone (click chain / drag /
    start on a tip = child), Add Pin, Edit (joints / bones), Remove, Clear All, Mirror, Duplicate, Break, Connect, Insert, Reduce,
    Align, Smoothness, bone colour / size / opacity. The art follows a distance blend of the bones (pins 4x), drawn on the GPU mesh
    (cage warp: bones, then FFD). Pose: drag = turn, tip = IK (CCD, 4 bones), Alt = move, Shift = stretch, double-click = rest, Rest
    pose key; keys are modifier keys p.r_/s_/x_/y_<bone> (eased), named rows in the timeline.
  - Spring (CTA's Spring editor): groups of bones, 10 presets (Stiff, Firm, Default, Bouncy, Rubbery, Jelly, Hefty, Floppy, Light,
    Wispy) + Bounciness, Speed, Gravity (bone lengths / s^2), CW / CCW limits, Stretch, Squash, Translate; simulated in world space
    (Verlet, 4 sub-steps, 2 s settle before frame 0), cached on the anim object + settings.
  - Not yet: mask editor / mesh density controls of CTA's bone editor, chain-react groups across objects, structure templates, bake
    spring to keys, FFD key dragging on the timeline (keys are retimed in the panel list for now), the remaining 131 clips.
- **Order:** (1) this plan; (2) the engine + unit tests; (3) about 12 clips across the tabs + a side-by-side video old cage vs new
  cage (head lunge, head turned up, squash) on a character and a prop -> the owner approves the look; (4) every clip + the editor
  (card, cage tool, timeline rows, library, clips).
### V6 plan (first version; cage maths + presets replaced by rev 2 above; approved 2026-12-06 "~40 presets, spring in V6b, no part targets yet"; then "yes free bones next, build V6"; owner: "start V6 FFD plan and mockup"; mockup tests/browser/mockups-v6-ffd.py -> m12)
Cartoon Animator's FFD Editor for Tooner 2 (plan C1; owner notes TOONER2_FEATURE_NOTES.md sections 1 and 8): a cage round ANY object,
group, character or character part; bend it by its points; it keys itself; presets and your own FFD clips stack on top of each other
(and on top of bone animation) with an intensity each - squash & stretch, anticipation, exaggeration, breathing, wobble.
- **Open:** select anything > Animate mode toolbar **▦ FFD** (or the Pose mode Library card's **FFD** tab for a character; right-click
  an object > FFD…). The FFD card docks on the right; the cage shows on the canvas. Esc / the card's ✕ closes it (keys stay).
- **The cage on the canvas:** a grid round the target's box - 2x2, 3x3, 4x4, 5x5 (default) or 6x6. Click a point, Shift+click / drag a
  box for several; **Move** (drag), **Rotate** and **Scale** the selected points round their centre (handles like the Free transform
  tool), arrow keys nudge. **Soft select** (0..100 %): neighbours follow with a smooth falloff (the owner's "intensity" while editing).
  **Mirror X** edits the left / right twin points together. **Smooth** mode = the art bends in smooth curves (the Bezier cage the A5
  Lattice uses); **Perspective** mode = the 2x2 cage maps the art as a flat card seen at an angle (a sign, a box side, a screen).
  ↺ Reset points (all / selected). The art updates live while you drag (GPU warp, as the bones' bending).
- **Keys (automatic):** moving points at a frame writes an FFD key there (the whole cage at once), shown as diamonds on the target's
  timeline row "FFD · <layer>"; drag keys to retime, Delete removes. **Transition curve** between two keys: Linear, Ease in-out, Ease
  in, Ease out, Bounce, Elastic, Hold (a chip on the timeline between the keys, and in the card). Auto key can be turned off (then
  the cage is a still shape).
- **Layers (additive):** each FFD on a target is a layer: "My edit" (keys) or a preset / clip (a bar on the timeline: start, length,
  loops, speed). Layers ADD their point moves; each has an **Intensity** slider 0..200 % (0 = off without deleting, keyable), an eye,
  a solo, ⋯ (rename, duplicate, move to another object). Order does not matter (they add).
- **Preset library (6 groups, ~40 built in for V6, more later):** Basic (centre out, round expansion, one side scale, perspective tilt,
  centre rotation, ripple), Squash & Stretch (squash, stretch, squash-stretch, every direction, "stay on the ground", "keep the
  volume"), Shear / speed (speed off, sudden stop, lean into a turn), Convex & Concave (bulge, pinch, belly, hourglass), Acting
  (breathe, doze off, jump, emote happy / sad / scared, in-and-out, heartbeat, yawn), Elastic (jelly wobble, wave, shake, settle).
  Each card shows a moving thumbnail; hover = preview on the selected object live; click = add as a layer at the playhead; drag onto
  any object. Options per preset: Loop / once, Length (frames), Direction (for the directional ones), Anchor (bottom / centre / top).
- **FFD clips (Mine):** "Save as clip" stores a layer's keys (cage size + moves in box units, curves, length) by name; apply it to
  anything - it fits the new target's box. Kept with the file and in a user library (localStorage, like V5's Mine).
- **Spring on FFD (V6b, not in V6):** per layer, the cage points follow the target's motion with a spring (stiffness, damping, anchor edge): a jelly
  character lags on a jump and wobbles after landing; uses the jiggle deformer's spring solver.
- **Characters:** the cage is in the character's own space at its rest box (it moves / turns with the character, not with each pose)
  and bends the POSED drawing - FFD on top of bone animation, the library motions and 3D motion (V5). Target = the whole character (part
  targets - the head only, a hand - later, not in V6). With V4 views: one cage for every view (the box follows the character's turn).
- **How it is built:** a new modifier type "ffd" (core/ffd.ts): { nx, ny, mode, keys: [{ f, pts: number[] (dx, dy per point in box
  units), ease }], clip?: { id, start, len, loops, speed }, intensity, spring? }. Evaluated per frame (keys + curves -> point moves,
  layers summed, spring added) and drawn as Warp kind "cage" in the renderer (per corner of the shape's mesh, as the skin warp);
  the CPU path (`deformPts`) for export / outline mode. The A5 Lattice modifier keeps working; "Convert to FFD" turns one into a layer.
- **Not in V6:** FFD driven by the mouse / Motion Pilot (E7), FFD inside face expressions (face phase), clip editing Align / Break /
  Time warp (A3), 3D (bent) cages.
- **Decisions (owner 2026-12-06):** (1) ~40 presets in the 6 groups (more later); (2) Spring on FFD in V6b; (3) no part targets yet -
  whole objects / characters first; (4) order after V6: Free bones (plan B2)? - still open.
- **Tests:** unit (identity cage = no change; a moved point bends the art smoothly, the corners exact; perspective 2x2 = a projective
  map; keys + every curve interpolate; layers add; intensity 0 = the art unchanged, 200 % = twice; a clip fits a new box; spring:
  lags then settles; on a character after bones; save / load round trip; the GPU warp = the CPU outline within 0.5 px) + browser (open
  FFD on a prop, drag a point -> a key on the timeline, box select + scale, soft select, mirror, perspective on a 2x2, add a preset ->
  a clip bar, intensity, save as clip -> Mine -> apply to the character during a walk, undo) + pictures (a sheet of every preset).
### V5.1 plan - DONE 2026-12-06 (V5.1a true 3D, V5.1b canvas + sidebar, V5.1c Pose tab + Motion record; see the notes) (approved 2026-12-06 "yes build V5.1, true 3D first" - widget floating, Reduce keys 60 % by default; owner's video + "keep it on the canvas ... show the widget and the settings in the right hand sidebar"; mockup tests/browser/mockups-v5b-canvas.py -> m13)
3D Motion moves onto the main canvas, becomes a tool to MAKE poses and motions (not only apply them), records bone drags, and its
camera is keyable. Replaces the V5 window.
- **No window, one canvas:** Pose mode > **🎥 3D motion** turns the right sidebar into the 3D Motion panel and puts the **3D widget** on
  the main canvas (a floating card next to the character: the 3D dummy of the character's current pose on a grid, the projection
  camera on its ring; drag the card to move it, ▾ to fold it, ✕ = leave 3D Motion). Everything plays on the main canvas with the
  main timeline and its transport (Space, loop, speed) - no second canvas, no second timeline. Esc / ✕ leaves; keys stay.
- **The sidebar panel (tabs):** **Motions** (the 164 library motions + Mine + BVH import, search, categories) · **Pose** (below) ·
  **Projection** (dial, angle, chips, turn with the motion, lock to hip) · **Motion** / **Body** / **Camera** (the V5 settings).
- **On the timeline, many motions and poses:** **＋ Add at playhead** puts the chosen motion there as keys (blend in from what is
  before it, blend out into what comes after); add another one later at another frame - a walk, then a fight idle, then a pose.
  Each added motion is one undo and shows as a labelled band on the character's timeline row (name, projection); click a band =
  its settings come back in the panel and change it live (re-made in place); ✕ on the band removes its keys. The preview is live
  while you change settings (only the band being edited is re-made).
- **Keyable camera:** the projection angle has a ◆ (and the timeline row "3D camera"): key 45 deg at frame 0 and -90 at frame 48 and the
  camera orbits during the motion - every frame is projected at the keyed angle (curves as other keys). Camera tracking (follow,
  smooth, lead) keys the scene camera as before.
- **Pose tab - make poses with the widget:** the 3D dummy shows the character's pose at the playhead. Click a joint in the widget
  (or a bone on the canvas): **FK** = drag to turn that bone (in 3D: across the view = side to side, up / down = toward / away from
  you; the turning ring shows), **IK** = drag a hand / foot and the arm / leg follows (the elbow / knee bends its own way); the 2D
  character follows live, from the projection angle. **Auto key** writes the pose at the playhead (or ◆ Key pose). Mirror pose,
  Copy / Paste pose, Reset bone. The 665 library poses are here too (search, categories; click = keyed at the playhead, blend
  frames), and **Save pose** keeps yours in Mine.
- **Motion record (bones):** **● Record** - the timeline plays (at 0.25x / 0.5x / 1x, optional 1 s count-in, loop the range) and
  whatever bone / hand / foot you drag (FK or IK, on the canvas or in the widget) is keyed on every frame while you hold it; let go
  and drag another one on the next pass (layering). Only the bones you touch get keys in the recorded range; **Reduce keys**
  (0..100 %) thins them to the fewest keys that keep the curve; one undo per pass.
- **True 3D for every view (fixes "hands and legs cutting out on rotation"):** today a bone's on-screen angle is a blend (side x cos +
  forward x sin, shortened), so a pose aimed at the camera collapses seen from the front / back (Fight Idle's guard: the forearms
  hang down at 0 and 180 deg). New: each bone's two angles are turned into its 3D direction down the chain (a parent's forward swing
  carries its children), turned by the view and projected - screen angle + length from the real projection; the per-view rests
  (V4) stay; posing / IK / the 3D widget use the same maths. Checked like V4: every library motion x 8 views x 3 kinds.
- **Speed:** one canvas; a drag shows a draft (done 2026-12-06), only the edited band is re-made, the widget is a light SVG.
- **Not in V5.1:** FBX (V5b), hand / finger poses, the 2D motion key editor with constraints, Motion Pilot by mouse (E6).
- **Decisions for the owner:** (1) the widget floats on the canvas (draggable, foldable) - or docked at the top of the sidebar?
  (2) Record keys every frame and then Reduce (default 60 %), or keep every frame? (3) True 3D first (it changes how every motion
  looks from the front / back), then the panel - or all together?
- **Tests:** unit (true 3D: a forearm raised toward the camera points up seen from the front; the old views unchanged where nothing
  points at the camera; IK reaches in 3D; every motion x 8 views x 3 kinds: ground, joints, no pops; keyed camera angle -> the view
  per frame; two motions added at two frames = both bands, blend between; record: a drag during playback -> keys on that bone only,
  Reduce keeps the curve within 1 deg) + browser (3D Motion on the canvas: the widget + the sidebar, no second canvas; add two motions,
  click a band and change it; key the camera at two frames; pose a bone in the widget (FK) and a hand (IK) -> keys; record a drag ->
  keys; undo; the dial drag stays smooth).
