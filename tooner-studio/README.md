# Tooner Studio

A Windows desktop app for rigging and animating characters for YouTube videos. It's the standalone successor to the StickRig After Effects panel, and shares its pose and animation library.

## Phase 14J: parts stay in the plane, bending humanoid legs, two-bone torso, idle life everywhere
- **Parts face**: every rig (human rig, custom skeleton, new or old) now defaults to "Stay flat in the character's plane"; "Face the camera" (character or per part) still gives the old billboard look. Stick figures / premade characters are true 3D joints, nothing billboards.
- **Humanoid legs bend**: a whole-leg (or arm) drawing is bound to the limb's first bone as a *bending* part (it used to be bound rigidly to the shin). "Auto bind parts" re-does it for old rigs.
- **Two-bone torso**: Lower torso (pelvis -> waist) and Upper torso (waist -> chest). New `waist` joint (Auto pivots; old projects get it computed). Art mapped to TORSO = upper bone, HIPS = lower. The library's spine value keeps a straight spine (old projects look the same); track `spine.bend` (degrees) bends it 40 % lower / 100 % upper; the upper torso follows the library spine a hair late. Custom humanoid skeletons get "Lower torso" (root, legs) + "Upper torso" (neck, head, arms), with the per-bone Elastic follow-through.
- **Idle life on every rig**: Breathing / Sway / Legs / Arms / Head / Speed also drive animal / bird / fish skeletons and humanoids with the library off (by bone name); the chest bone breathes on every skeleton.
- Tests: `tests/phase14j-{facing,legs,spine,life}.test.ts`.
## Phase 14K: groups, marquee, solo, drags that survive the panels
- **Groups**: select layers (Ctrl / Shift click, or drag a box) -> Ctrl+G; Ctrl+Shift+G ungroups. Nested, fold, rename, hide, lock; the gizmo on a group moves / turns / scales every vector layer inside, keys on the group apply to all, children keep their own keys.
- **SVG import** builds groups: layers named `NN-mid-Foo-part` / `-shapes` / `-propN` with the same Foo become one group; an SVG group with named sub-groups becomes a group of them ("Group parts of one object").
- **Marquee**: drag on empty space with Select (Shift adds, Alt removes). **Solo**: S in the Outliner / Timeline (not saved; export ignores it unless asked). The selected row is clearly highlighted and scrolled into view.
- **Drags** keep following the mouse over panels and past the window edge (Esc cancels, release / Enter / click confirms).
- Tests: `tests/phase14k-*.test.ts`. Not tested in the real app.

## Phase 14L: shot packs use layer groups
`npm run shots` now builds groups: scene objects named `NN-<role>-<Name>[-part|-shapes|-propN]` become one group `<Name>`, the backdrop roles one group each ("Sky", "Far"), and every rigged character a group named after its uid (rig + face kit). Move / scale / hide / solo the group to move body and face together; keyframes stay on the children. `report.csv` has a `groups` column. Test: `tests/phase14l-shot-groups.test.ts`.

## Phase 14I: shot packs -> animated projects (`npm run shots`)

Turns a pack exported from the Remotion cartoon (one scene SVG, one MP3 and one timeline JSON per shot, plus the rig bodies and face kits) into one `.tooner` project per shot,
already animated: open it and fix only what is wrong (bones, faces, camera, sound).

```
cd tooner-studio
npm run shots -- <packDir> <outDir> [shotId ...]        # all shots in <packDir>/shotdata when no id is given
```
`<packDir>`: `shotdata/<id>.json`, `shots/<id>_scene.svg`, `shots/<id>.mp3`, `characters/bodies/<rig>_rig.svg`, `characters/faces/<face>_face.svg`.
`<outDir>` gets `<id>.tooner` per shot and `report.csv` (layers, rigged characters, keys, held objects, silhouettes, labels, kids' extra fields, warnings).
Per shot: 1920x1080 / 30 fps project, the audio, the scene as parallax vector layers (names stay), one rigged character per `chars` entry (humanoid custom skeleton, arms / lean / head /
hips / stance / position / size / flip keyed) with a face kit on its head (expressions at emotion changes, lip sync from `talk`, auto blink) and the camera move. On-screen labels, held
objects, silhouettes and kids' extra fields are not built (listed in the report). Test: `tests/phase14i-shots.test.ts`. Code: `src/engine/shotProject.ts`, `scripts/shots-to-projects.ts`.

## Phase 14H: gizmo on bones, "Parts face", face kit on any head bone

- **Gizmo on a selected bone** (custom skeleton): rotate ring at its joint (FK), move arrows for the root and IK tips, a length handle (S) on the tip. G / R / S switch
  (until you press one, the default is used). A drag keys the value when Auto-key is on (sets it without keys when off) and is one undo step. A rig without a bone selected shows the move gizmo.
- **Parts face** (Rig panel, plus a per-part dropdown in the Parts list: Like the rig / Face the camera / Stay flat / Follow body). "Stay in the character's plane" is the default
  for new rigs: parts keep their places when the camera orbits (no billboards piling up); the torso never billboards unless you pick it. Old projects keep the old look.
- **Face kit on a custom skeleton**: the head bone is found whatever it is called (HEAD, " head ", Head 1), the kit follows the part on that bone even when the art is not named head / face / skull
  (it used to jump to its free spot), and sits on the bone when there is no head art.

## Phase 14G: humanoid rigs play the library, face kit on the head

- **Wide-shouldered humanoids** ("+ Rig my art", 12 parts, arms hanging from shoulders far off the body column): the human rig starts the arms at the art's own
  shoulder pivots and eases any reach toward the body centre line, so a hand never crosses the body in Walk (stick figures are unchanged).
- **Humanoid custom skeleton** (bones named Torso, Neck, Head, Shoulder R/L, Arm R 1/2, Hand R, Leg R 1/2, Foot R...) now plays the same 665 poses / 164 animations:
  each bone turns to the direction its joint pair has in the human rig (same joint angles), the hips move / bob with the pose. Your own rotation tracks stack on top.
  Rig panel: "Plays the poses / animations library" switch.
- **Face kit** ("+ Face > Your face kit SVG…" / premade kit) with a rig selected (or the only rig in the scene) attaches to the rig's head: sized to the head art's box,
  centred on it, follows the head bone, turns with the character; the kit's own head circle is hidden. Face kit panel: "Attach to head: <bone>" / "Detach".
  A flat rig drawn from the front now shows the face (it used to turn to profile).
- Tests: `tests/phase14g-humanoid.test.ts`, `tests/phase14g-facekit.test.ts` (fixture `examples/assets/humanoid-felix.svg`). Not tested in the app / Windows build.

## Phase 14F: shots work (camera, lights, gizmo, split / merge)

For a whole shot imported with **+ SVG layers**:
- **Camera**: vector layers are flat 2D layers. Roll turns the whole frame about its centre (no stretch or shear); a small yaw / pitch /
  pan parallax-shifts each layer by its depth. Backdrop rectangles (sky, ground, a black page) that reach a frame edge grow automatically
  so no edge or white page shows at any camera pose; no layer is dropped while any part is in the frame.
- **Lights**: "Lit by the scene's lights" now works on vector layers: *Object* layers get the cel band, rim light and a cast ground shadow,
  *Backdrop* layers the ambient tint; point lights fall off by the layer's distance. Untick it for **No light** (sky, moon, flames, glows;
  names like sky / moon / torch / flame are imported that way). Panel: Light as (Auto / Object / Backdrop), Casts a shadow.
- **Gizmo**: a selected vector layer shows the Move / Rotate / Scale gizmo (G / R / S, Select tool; Direct Select A still edits points).
  Auto-key (toolbar) or the ⏱ stopwatch keys the change at the playhead; several selected layers move together.
- **Split / merge**: imported layers remember their sub-groups. Inspector > Parts (or right-click in the Outliner): *Split into parts*
  (one layer per sub-group, same place and order, keyframes copied) and *Merge selected layers* (Ctrl / Shift+click in the Outliner).
- Test shot: `examples/assets/shot-night-yard.svg`. Tests: `tests/phase14f-*.test.ts`.

## Phase 14E: SVG as vector layers

**+ SVG layers** (toolbar), **SVG as vector layers…** (Library, Shift+A Add menu): each top-level group of an SVG
(an Illustrator layer: `sky`, `hills`, `house`…) becomes one editable vector layer named after it; loose top-level
shapes go into one layer named after the file. Every path keeps its own fills, strokes, gradients, opacity and dashes;
the layers keep their places (the art fills the frame like a picture). Option: parallax depth from order (back = sky,
front = foreground). X, Y, Z, rotation, scale, opacity and parallax depth have the ⏱ stopwatch; Direct Select (A) /
Pen (P) edit the points, a click picks a shape and its look shows in Appearance; **Save shape key** + a keyable weight
morphs the drawing (same point counts needed, the panel says when they differ). Ambient motion and "Lit by the
scene's lights" work on them. Test scene: `examples/assets/layered-scene.svg`.

## Phase 13: the Blender bridge — Tooner makes the characters, Blender renders the world and does the physics

Tooner keeps what it is good at (rigs, poses, walks, the face kit, expressions, lip sync, its cel shading) and hands
the rest to Blender: the 3D set and objects, the camera, the sun and lamps, the render (Eevee), and **all physics**
(Blender's Rigid Body World). No more Tooner physics glitches: nothing is simulated in Tooner for these scenes.

- **Export**: `"Tooner Studio.exe" --script story.txt --blender folder [--height 640]` writes `scene.json`, one
  drawing per frame per character (`cards/<name>/0001.png …`, drawn as seen from the shot camera's side, no
  cropping), and the 3D models (`assets/*.glb`). Camera, lights and object placements are written for every frame.
- **Blender**: `blender/render.bat` (double-click on Windows) or `blender -b -P blender/tooner_render.py -- folder
  [--height 640] [--out video.mp4] [--save scene.blend]`. Or install `blender/tooner_bridge` as an add-on:
  File › Import › Tooner scene (.json), then the Tooner tab in the 3D view's sidebar.
- **In Blender each character is a cut-out card** on a physics body (a box around the character), turned to face
  the camera's side; a hidden twin card turned to the sun casts the shadow (a card edge-on to the sun casts none);
  an **armature with the rig's own joints** (hip, chest, neck, head, arms, legs) follows the drawing every frame.
- **Physics rules** — a `BLENDER:` block at the end of the story:

  ```
  BLENDER:
    - Park: ground                                    # passive mesh collider
    - Barrel: active | mass: 60kg | shape: cylinder | push: (-8, 0, 0) at 5.4s | bounce: 0.2
    - Rusty: card | mass: 20kg | tumble when hit by Barrel | react: 6.3s | launch: 1.2 | kick: 4.5 | spin: 540
  ```

  `push` = a short run-up at that speed (m/s: right, up, away), then physics. `tumble when hit by X`: Blender bakes,
  finds the first frame X touches the character, sends the body flying from there (X's speed × `launch`, `kick` m/s
  up, `spin` °/s in the card's plane), bakes again, keeps the tumble in the card's plane (a cut-out spinning across
  the screen), pans the shot's camera along with him, and switches the card to Tooner's reaction drawings
  (`react`: where the reaction starts in the story) at the real contact frame.
- **Never under the ground**: after a hit, every frame the lowest point of the actual drawing (its drawn bounds,
  exported per frame) is kept on the set's surface below it. **Never out of frame**: a character drifting near a side
  (or the head near the top) pans the camera just enough, smoothed, within each shot.
- **Rubber-hose arms keep their drawn curve**: an arm drawn as an outward arc always bends to that side (no S-kink,
  no inverted elbow), and hanging arms keep the drawing's outward angle (no arms lying across a round belly).
- **Steam** effect (white puffs) and `from Name head_top` for effects that come out of the top of the head.
- Example: `examples/blender.story.txt` (Barrel day: walk in, steaming, the barrel hit).

## Phase 12C: fixes from the 12B video — ground, full-body physics, clean cut-outs, real sizes

- **Nothing goes under the ground any more**: Jolt's terrain faced down (things fell through the hills, glass pieces
  flew off for ever); it faces up now, with a floor under the whole set as well.
- **Every part of a character collides**: when physics takes over, the character becomes a Jolt ragdoll — head,
  torso, upper and lower arms and legs, joined at the joints — so a hand hits the window frame, the head the
  trampoline, the legs the ground. Its motion is fitted back onto the rig's own joints (the art follows the bones).
- **Trampolines**: the soft-body mat is a spring surface (stiffness = how hard and fast it throws back, damping = how
  soon it settles); it never gives back more speed than it took. A rebound over 1 (Bouncy) boosts the first bounce
  and fades after it, so it bounces 2–3 times and settles.
- **Broken 3D things**: their pieces are thin slabs that tumble freely and lie flat where they land (not standing
  slivers in the air), and let the body that broke them pass for a moment.
- **Cut-outs render clean**: no white rim (the colour-space round trip that lightened soft edges is gone), smoother
  (finer detail, mipmapped), and a close-up draws only the part of the character the camera sees — never cropped or
  shrunk.
- **Real sizes**: a character in a 3D set gets a real height (CAST `| height: 1.3m`, default 1.25 m) so doors and
  windows fit; close-ups frame a drawn character by its art's own height (hats stay in); wide shots keep a set-sized
  frame; objects can be shot targets (`targets: Rusty, Wall`).
- **docs/CHARACTER_GUIDE.md**: how to draw a character so it rigs, collides and renders cleanly.

## Phase 12B: the Outliner, colliders and force fields as scene objects, Jolt physics

- **Outliner** (above the Inspector): every object in one tree, like Blender's — Characters (their faces and what they
  hold under them), 3D objects, 2D objects, Effects, Colliders, Force fields, Lights, the Camera. Click a row to select,
  the eye to hide / show (a hidden collider or field is left out of the bake), **+ Add** for colliders, force fields and
  lights. **Shift+A** over the viewport opens the same Add menu at the mouse.
- **Colliders** (box, sphere, plane, capsule) and **force fields** (wind, turbulence, vortex, attract / repel, drag) are
  objects you place and turn with the **G / R / S** gizmo, drawn in wireframe in the editor (never in renders), keyed like
  anything else. Their panel: a collider's shape, size in metres, bounce, friction and *Animated* (follows its keys and
  pushes things); a field's type, strength (m/s²; drag per second; attract with +, repel with −), reach (0 =
  everywhere), falloff, gusts / change speed, seed, and the time it is on. Wind blows along its turned X; a vortex
  turns round its turned up axis.
- **Jolt physics** (the solver of the Bake panel, loaded the first time you bake; the built-in one stays as a choice).
  Same set-up as before, worked out by a real rigid / soft body engine:
  - rigid bodies with mass, bounce, friction, drag; 3D models turn freely and their **full turn is baked** (X / Y / Z);
    flat things and characters turn in the picture plane;
  - **Animated → Dynamic** (Blender's *Animated* switched off): a body follows its keys (still hitting things on the way)
    until its time or first touch, then flies on with the speed it had plus a push;
  - impact modifiers (breakable, bouncy, soft, sticky) and zones work as before;
  - **Soft body** modifier: the object's top becomes a cloth sheet pinned at its rim (a trampoline's mat) that sags under
    what lands on it and throws it back; stiffness, damping, sheet mass, detail. Its dip is baked as the object's squash;
  - force fields push every dynamic body each step;
  - **Substeps** (60–480 a second): more for fast, thin things.
  Tuning, like Blender: heavier = harder to push by fields; stiffer mat = smaller dip and a sharper throw; more damping =
  it settles sooner; raise substeps if something fast passes through something thin.

Example: `examples/render/window_12b.tooner` / `.mp4` (the window run with a turbulence field during the flight and a
soft-body trampoline). Tests: `tests/phase12b.test.ts` (Jolt: falling and resting, animated → dynamic at a time and on
touch, rebound, fields, soft sheet catching and throwing back, colliders and fields in the bake), `tests/e2e-phase12b.mjs`.

## Phase 12A: the new scene core (one GPU scene), 3D object gizmos, paper cut-out characters

The first step of the new framework (option A). Frames with 3D models are now drawn as **one three.js scene on the
GPU, through one camera**, instead of rendering each model separately and laying 2D pictures over it:
- **3D models stay loaded as scene objects**: they are moved, not re-rendered for every character in front of them.
  The 3D part of the frame (with its depth) is kept while the set, the lights and the camera stay still, so posing a
  character in front of a set or scrubbing a still shot draws only the characters (in the park test: ~350 ms → ~80 ms
  per redraw on the software GPU of the test machine; a real graphics card is far faster). (Scenes with no 3D models
  and no turned camera still use the plain 2D path.)
- **Depth per pixel**: characters, faces, held objects and their shadows are **cards standing at their place in the
  world**, so the depth buffer decides what is in front, pixel by pixel: Rusty is in front of the glass before he breaks
  it, and the window frame hides him as he goes through. The shot and the free view agree.
- **Zoom / pan apply to 3D**: the scene camera's projection carries the editor's zoom and pan, so the set no longer
  stays put while the 2D zooms.
- **Flat (2D) rigs are paper cut-outs in the world**: drawn straight from in front of their own facing, then stood on
  their pose plane. Orbiting the camera narrows them, from behind they show the art mirrored, and their shadow is the
  cut-out thrown along the sun onto the ground (it turns with the sun and the character). They no longer turn to face the camera.
- **3D objects in the viewport**: click a 3D object to select it (a dashed box outlines it). **G** = move arrows along
  the world X / Y (up) / Z axes, **R** = rings to turn about each axis, **S** = cubes to scale (the middle square scales
  evenly). Drags set keys at the playhead like any other edit. Clicking a set's ground does not select the set (pick it
  from the layer list).
- **Feet**: a foot drawn pointing the other way (front-view art) follows its drawing and keeps the sole down, so the right
  shoe no longer points backwards.

Tests: `tests/stage.test.ts` (the scene camera projects exactly like the 2D camera with zoom / pan; the gizmo's world
axes and drags), `tests/e2e-phase12a.mjs`.

## Phase 11B: physics, colliders, impact modifiers, zones and the bake — in the editor

Example: `examples/window.story.txt` + the physics set up in `tests/e2e-phase11b.mjs` (render: `examples/render/window.mp4`):
Rusty runs at a wall, jumps (physics takes over), smashes the window's glass (only the pane breaks; its corners stay in
the frame), lands on a trampoline (bouncy only on its mat), bounces off and lands hard (ragdoll).

Select an object, a 3D model or a character → Inspector › **Physics** (like Blender's physics panels):
- **Rigid body**: Off · Dynamic (falls, is pushed) · Static (never moves) · Animated (follows its keys and pushes
  things). Mass, bounce, friction, air drag. A dynamic body can **take over** from the start, at a time (its keys until
  then: run up, jump) or when it first touches something, with a **push** (m/s right, up, away).
- **Collider**: auto (its box) · box · sphere · capsule · mesh (a 3D model's own parts, so a window opening stays
  open); a size override in metres (e.g. a character tucked for a dive); **Show the collider** draws it in the viewport.
- **Character**: breaks breakable things it hits, or bounces off them; a hard landing goes limp (ragdoll) or lands on
  its feet.
- **Impact modifiers** (stacked, each on/off): **Breakable** (strength in m/s, pieces, how much speed the hitter keeps
  going through) · **Bouncy** (rebound — over 1 throws it back faster, a trampoline — and a squash where it is hit) ·
  **Soft** (gives and wobbles, no break) · **Sticky** (stops dead).
- **Zones** limit a modifier to part of the object: circle, rectangle, a drawn outline, or a **mask layer** (a shape or a
  picture's opaque area), with strength, a soft edge and invert. Drawn on the object's front view in the panel (drag,
  size, click to add outline points) and shown on it in the viewport. Pieces of a broken thing outside its zone stay in
  place.
- **Bake** (also under Project): frame range, **a key every N frames**, simplify (tolerance), position / rotation, and
  shot cameras following the baked motion. **Bake again** works it out from the scene as it was; **Clear bake** puts
  it back. The keys are ordinary keys, edited like any others.
- Also: 3D models squash and stretch; a "run to (x, 0, z)" in a story now reaches its point; 3D models measured in
  their own units in the editor (colliders, ground) whatever their last drawn place and size.

## Phase 11A: speed, real ground, the catch, objects on bones

- **Editor speed with 3D sets**: a set is rendered once and reused while nothing it depends on changes (posing a
  character, editing keys, scrubbing a still shot: no 3D work at all). Its picture and distance per pixel are read
  from the GPU once, and the parts in front of each character are cut from them on the CPU (before: one GPU wait per
  character per redraw). While dragging or playing, the set is drawn at half resolution with lighter shadows (exports
  are always full quality). Character lighting works on a crop around each character, not the whole frame. Posing in
  front of the park went from about 1 s to under 0.1 s per redraw.
- **The real ground of a 3D set**: characters stand on its terrain (their feet follow hills and slopes as they move),
  objects rest on it, fallen bodies lie on it part by part, cloth drapes on it, and thrown or dropped things bounce
  off its slope and roll down. The ground and hills are a surface, not boxes; rocks, trees and houses are still solid.
  The shot camera rises over a hill rather than looking through it, and a set is drawn even when its centre is
  behind the camera.
- **The catch**: the catcher uses the hand on the thrower's side (never the far hand, which would catch behind the
  body), reaching out in front of the chest.
- **Objects on bones** (Inspector › Attach): **Rotation**: *turns with the bone, stays flat (2D)* (the new default:
  a picture stays facing the camera and turns with the bone's angle on screen, so it never squashes or flips),
  *turns with the bone in 3D*, or *position only* (stays upright). **Scale with the character** is off by default.
  A bone swung past its reverse direction (an arm overhead) no longer flips the object over. **Hand-offs** blend
  over a set time (default 0.15 s) instead of popping; attaching and switching keep the object where it is.

## Phase 10E: ragdoll, cloth, elastic joints, true fracture, rules that move things

Examples: `examples/crash.story.txt` (a car knocks Rusty and Bo over: ragdoll; a scarf and a cape),
`examples/barrel.story.txt` (a 3D barrel breaks into pieces of its own mesh; a rule reacts), `examples/rebound.story.txt`
(a ball comes back at whoever threw it; picked up again where it lands), `examples/park.story.txt` (elastic throw).

- **Ragdoll**: a character hit hard (a car, `knocked back`, `ragdoll`) goes limp limb by limb — a verlet body of
  hips, chest, neck, head, elbows, hands, knees and ankles with the character's own bone lengths, braced so the torso
  stays whole and joints do not fold flat, thrown by the hit, pulled by gravity, stopped by the ground — turned back
  into the character's joint angles every frame, bone by bone, with the left and right limbs moving on their own,
  so it lands in a real lying pose.
- **Body-part hits**: what hits a character moves the part it hits — a ball on the head snaps the head away, on the
  hand flings the arm, on the shin buckles the knee — as a spring kick that holds a moment, swings back past rest and
  settles. Per character: `Bo = rusty_rig.svg (kit kiwi) | hit: strength 1 pressure 0.4 spread 0.5 arms fk legs ik
  ragdoll 150` — `strength` (how much it moves), `pressure` (how long the push holds), `spread` (how far it carries
  into the neighbouring parts), `arms` / `legs` `fk` (the limb swings from the hit joint out) or `ik` (the hand / foot
  stays, the elbow / knee gives), `stagger` (from this hard a hit: a step back), `ragdoll` (from this hard: limp;
  `no ragdoll` to never). Throws can aim at a part: `throw Ball at Bo head` (head, chest, hips, legs, knee, foot,
  hand, arm). The Character node has a "when hit" field.
- **Cloth**: `Scarf = scarf | on: Rusty neck | length: 0.7m | width: 0.13m | color: #d8403a | stiffness: 0.5 |
  wind: 0.4`, `Cape = cape | on: Bo back | length: 1m | width: 0.45m` (also `tail`, `sash`, `ribbon`, `flag`; on
  `neck`, `back`, `hips`, `head`, `right_hand`…). A verlet chain pinned to the joint, with stretch and bend stiffness,
  drag, wind gusts, the body (it cannot pass through it) and the ground; drawn as a ribbon in front of or behind the
  character (capes behind).
- **Elastic joints**: `Rusty = rusty_rig.svg (kit kiwi) | joints: elastic 0.7` (or `springy`, `bouncy`, `stiff`,
  `off`), or for everyone `MOTION: overshoot elastic 0.6`. Every joint lags fast moves, overshoots where they stop and
  settles (outer bones most: forearms, shins, head) — on walks, throws, picks, everything.
- **The throw** has real timing: an anticipation, a cock held for a beat, a snap that speeds into the release and a
  follow-through that slows; with elastic joints the forearm whips.
- **True fracture of 3D models**: `breakable: 3 | pieces: 12` on a glb object cuts its mesh into cells (a 3D
  Voronoi of its triangles) — the pieces are the model's own surface, each turning about its middle as it flies.
- **Rules start physics**: `- at 1s: Crate: push (6, 1.5, 0)`, `- when Crate hits Bo: Bo: knocked back`,
  `- at 3.5s: Vase: breaks`, `Bo: ragdoll`, `Bo: stumbles`, `Ball: kick toward Ann 5 m/s`, `explodes`. The rules run
  once over what happened to collect the physics they ask for, the physics runs again with it (chains: a push that
  makes something hit someone), then the rules run for real. The **Do: Physics** node offers these.
- **Thrown objects can hit their thrower** (after 0.3 s), and **can be picked up again** after a flight: the flight
  ends there and the reach goes to where physics left it.
- **Per-pixel occlusion**: each frame a 3D set is drawn once (its picture and its depth); in front of every character
  and object only the set's pixels nearer the camera are laid back over it — exact, and much lighter.
- Nodes: a **Cloth** node (wired from a character), **joints** on the Character node, the physics choices on
  **Do: Physics**, and the `breaks` trigger on **When**.
- **Bodies stay on top of things**: a fallen body (ragdoll) collides part by part with the ground and with whatever
  is under it (a crate, a rock, the terrain of a 3D set): hips, back, head and limbs each keep their own thickness.
- **Gizmo** (posing): bigger by default and sizeable (toolbar slider, `[` / `]`); **Local / World** like 3ds Max
  (toolbar or `Q`): Local follows the bone, World uses the scene's X / Y / Z. The **hips** have turn and twist rings
  (the whole body turns about the hip joint), every bone has its bend / open / twist rings. **Hold Shift while
  dragging** to move or turn at a quarter of the speed for fine posing.
- **World map**: the 3D set is drawn from above under everything (top and tilted views; clouds and other things high
  in the sky left out). The mouse shows a **yellow ring lying on the surface** under it: on a hill or a slope the ring
  tilts with the ground, with the height and slope next to it. **Right-click** anywhere to put something there: a
  character, an object, an effect (fire, smoke, sparks…), a lamp, the camera (standing there, still looking at its
  target) or the camera's aim. On the map docked in the Story Nodes editor it adds nodes instead (Object + Place
  Prop at that spot, an Effect, a Walk to there for the selected character).

## Phase 10D: physics, 2D in 3D worlds, holding anything, live map

Examples: `examples/crash.story.txt` (a ball breaks a crate, a car knocks Rusty and Bo down),
`examples/fireball.story.txt` (a fireball with trailing fire thrown at Bo), `examples/heavy.story.txt` (a 30 kg anvil
carried in both hands, a ball that squashes), `examples/park.story.txt` (throw and catch).

- **Arms that throw and catch**: a throw winds up out on the throwing arm's side, cocks high, releases towards the
  target and follows through; the catcher reaches up and gives with it; picking up crouches (deeper and slower when
  heavy). Either hand, facing any way (IK on top of the action).
- **Hold anything**: pictures, SVGs, sprite sheets, 3D models (glb) and particle effects can be held, picked up,
  thrown and dropped. **Objects ride on objects**: `Flames = effect (fire) | on: Fireball | mode: trail` —
  `mode: lock` moves the particles rigidly with the object (position and turn), `mode: trail` lets every particle
  keep its own physics from where it was born. Pictures and models ride too (`| on: Car | offset: (0, 1, 0)`).
- **2D characters inside 3D sets**: the parts of a set nearer the camera than a character cover it (a rock, a tree,
  a car in front), so the camera can look from behind things. Foreground clutter on the line from the camera to a
  character steps aside automatically (`clear: off` keeps everything, `clear: 2` clears 2 m around the camera).
- **Physics** (worked out at build time and baked into keys, so every render is the same), one world for 2D and 3D:
  - objects: `physics: dynamic` (or solid by default, `collider: none`), `mass: 15kg`, `bounce: 0.2`, `friction`,
    `collider: sphere | box`; thrown and dropped objects fly for real (they hit, bounce, roll);
  - the meshes of a 3D set (trees, rocks) are colliders; characters are capsules that follow their animation;
  - object events (`EVENTS:` block): `- 2.6-3.6s: Car drives to (8, 0, 0.6)` (it pushes what it meets),
    `- 2s: Crate push (2, 1, 0)`, `- 1s: Ball kick toward Bo 6 m/s`, `- 3s: Crate falls`;
  - contacts are facts for the RULES (`hits`, `touches`, `when Crate breaks: …`) and markers on the world map.
- **Impacts**: `breakable: 4` (m/s it takes) `| pieces: 9` — a picture shatters into pieces of itself, a 3D model
  into chunks, with dust and debris; characters react: a flinch and a wince for a light hit, thrown, tumbling and
  lying down for a heavy one (a car).
- **Weight**: `mass: 30kg` on something carried bends the knees, sinks the hips, leans back and pulls the arms down.
- **Modifiers** (a stack, like Blender's): `modifiers: spin 180 + float 0.1 + wobble 8 + pulse 0.1 + squash +
  jiggle + follow Bo 1.2 + look_at Bo + trail`.
- **Live world map** in the Story Nodes editor (🗺 Map tab, resizable) and the Story editor (🗺 Map): a preview build
  of the story as you edit — where everyone and everything is, the camera, lights, the paths things move along, and
  every collision — with its own clock; your project is left as it is until you build.
- Nodes: physics, mass, bounce, breaks-at, modifiers and rides-on on the Object node; a new **Object Motion** node
  (drive / move / push / kick / fall) wired into a Shot's events.
- Tooner Render: `--frames 2,2.2,2.4 --out grid.png [--crop x,y,w,h]` renders chosen moments side by side.

## Phase 10C: Story Nodes, hands and 3D sets

Examples: `examples/park.story.txt` (Rusty and Bo in a low-poly 3D park, a ball thrown and caught),
`examples/hands.story.txt` (pick up, give, drop, throw to / at).

- **Story Nodes** (🧩 Nodes in the toolbar): build the story as a node graph, like ComfyUI. Character, Object and
  3D Set nodes are the cast; a **Shot** node takes a **Camera**, a **Lighting**, the **Characters in Shot**
  (start position, facing, pose, expression, end position, what they say), **Place Prop** and **Effect** nodes and
  its rules; every shot goes into the **Story** node and they play in order of their number. A Character in Shot
  takes action nodes in time: **Animation / Pose** (any library action), **Expression** (mixes, over a time,
  overshoot), **Hands**, **Walk / Run**, **Look / Turn** and **Behaviour**.
  Logic: **When** (turns to, looks at, hits, near, expression, says, starts / ends, picks / drops / catches /
  throws / gives, arrives, at a time, every N s) → **If** (variable test, once, cooldown, delay) → **Then**, with
  **Do** nodes wired into the Then: Character, Light, Effect, Camera Shake, Sound, Variable, Physics (physics is
  worked out by the physics phase; until then the report lists it). A Then goes into a Shot (that shot only) or
  the Story (always).
  Sockets are typed and coloured, wires only join matching types; double-click (or drop a wire on empty space)
  to search for a node, right-click for menus, wheel to zoom, drag to pan, Shift-drag to select, Delete,
  Ctrl+D / C / V / Z / A, F to fit. The graph compiles live to a Story 2 script (shown on the right; "To script"
  sends it to the Story editor, "From script" turns a script into nodes) and **▶ Build scene** builds it.
  The graph is saved with the project.
- **Hands**: `hold Ball (left hand)`, `pick Hammer (right hand)`, `drop Ball`, `give Ticket to Ann`,
  `throw Ball to Bo` (caught), `throw Ball at Anvil` (a hit), `put Cup on Table`. Throw, drop, give and put use the
  hand that holds the object unless you name one (`throw Ball to Bo (left hand)`); naming the other hand passes it
  across first. The receiving hand: `throw Ball to Bo (catch left)` or `give Ticket to Ann's left hand`.
- **3D sets**: `Park = set (assets/park.glb) | size: 45m | spot: 0, 2.1 | turn: 0 | sky: #a8d4ee`. A glTF / GLB
  environment drawn by three.js through the scene camera (same position, lens and roll) and lit by the scene's
  sun and lamps, with soft shadows. `spot` is the point of the model (in its own units) that sits under the middle
  of the stage, standing on the model's ground there; things between the camera and the stage (a tree right in
  front of the lens) step aside (`clear: off` keeps them). A `.glb` prop (`Car = vehicle (car.glb) | size: 4m`)
  stands where PROPS places it.

## Phase 10B: behaviour, expression mixes, walking and logic rules

Example: `examples/blacksmith.story.txt` (Rusty walks to an anvil, hammers it; the hit fires rules).

- **Expression mixes**: `expression: concerned 70, sad 30` blends the expressions by weight (the face's expression
  sliders over its rest pose; a single full expression uses the expression itself). Changes over time:
  `- at 2s: expression -> worried 60, sad 40 over 0.4s (overshoot)`. Short ones that return: `smile 0.8s`,
  `pulse happy 60 0.8s`. One feature: `eyes: shocked`, `mouth -> smile`, `brows angry`.
- **Posture from emotion**: the body follows the face (sad drops the head and sinks, happy lifts, angry widens,
  scared shrinks). `STYLE: no posture` turns it off.
- **Layered behaviour** (on top of the action, `+` between them): `sway`, `slight_sway`, `lean_forward 0.3`,
  `lean_back`, `posture: slump 0.6 / tense / proud`, `nod`, `shake_head`, `head_turn 35° left`, `look_down`,
  `look_up`, `shiver`, `blink`.
- **Gaze and turning**: `look_at Ann (eyes | head | body)`, `gaze Fire`, `watch Bob`, `turn to Ann` / `face Fire`.
- **Walking**: `walk to left_of Anvil 0.75m`, `run from left_of_frame to Car | speed: fast | arrive_pose: stand`.
  The walk animation plays in place while the walk moves the character (eased start and stop), facing into the
  path; its length comes from the distance and pace unless you give a time range. An `end: { position: … }`
  different from the start walks there at the end of the shot.
- **Hitting / touching**: `hit Anvil with Hammer`, `hammer Anvil`, `kick Ball`, `punch Bag`, `touch Ann`: the
  action plus a hit fact at the moment of contact (for the rules).
- **Named lights** in the CAST: `LampA = light (point) | at: Anvil | color: warm | intensity: 0.6 | radius: 3m`.
- **RULES** (global or per shot), worked out at build time in story order, chained:

```
RULES:
  - when Rusty hits Anvil with Hammer:
      LampA: intensity x3 over 0.05s, back over 0.5s
      effect: sparks at contact | burst 40
      camera: shake 0.3
  - when Rusty hits Anvil delay 0.15s: Bo smiles 1.4s
  - when Bo expression excited > 50: Bo: look_at Rusty (head) 1.2s
  - when Bo turns_face to Rusty: Rusty: wave 1.2s
  - when Bo says "spark": Rusty: expression -> excited over 0.2s
  - when Ann near Bob < 1m once: Ann: expression happy 60 over 0.3s
  - every 2s while Fire: effect embers at Fire | burst 6
  - at 3.5s: key: flicker 0.6s
```

  Triggers: `turns_face to`, `looks_at`, `hits … (with …)`, `touches`, `near … < d m`, `expression NAME > v` (when it
  crosses), `is / gets NAME`, `says "word"`, `starts / ends ACTION`, `picks / drops`, `arrives at`, `at T`,
  `every T (while X)`. Conditions: `once`, `cooldown 1s`, `delay 0.2s`, `if VAR > n`. Actions: anything for a
  character (expressions and mixes, pulses, look / turn, modifiers, library actions), lights by name or `key`
  (`intensity x1.8 over 0.05s, back over 0.4s`, `off / on`, `flicker 1s`, `color red 0.5s`), `effect: NAME at
  contact / at Name part | burst 40`, `camera: shake 0.3 0.5s`, `sound: clang` (an SFX), variables
  (`set count = 1`, `count += 1`). `--report` lists every firing (when, why, what it did); the world map shows
  them as rings at the place (⚡ rule, 💥 hit).

## Phase 10A: Story 2.0 (block format) and the world map

Start a script with `STORY: 2` for the block format (the one-line format still works, and its lines can be used
inside block shots). Full example: `examples/lost-ticket.story.txt`; the whole plan: `docs/STORY2-PLAN.md`.

```
STORY: 2
TITLE: The Lost Ticket          SIZE: 1920x1080         UNITS: 1m = 180px
CAST:
  Bob = man (kit)
  Fire = effect (fire)
  Grill = prop (grill.png) | size: 0.9m
MARK fire = (0, 0, 0)
DEFINE sad_look = expression: sad 70, tired 30

SHOT 3: two-shot concern
DURATION: 5.0s
CAMERA:
  preset: two-shot | targets: Bob, Ann | movement: orbit-left (degrees: 25, speed: slow) | lens: 50mm | angle: slight-low
LIGHTING:
  key: soft_sun | intensity: 0.8 | direction: 45° left-front | color: warm
  fill: ambient_sky | intensity: 0.35
  rim: subtle
  practical: Fire | flicker: true
CHARACTERS:
  Bob:
    start: { position: left_of Ann 1.6m, facing: Ann, pose: standing, expression: concerned 70, sad 30 }
    behavior:
      - 0.0-1.5s: scratch_head (right_hand)
      - 1.5-5.0s: talk + lean_forward
      - at 2.4s: expression -> worried
    end: { expression: concerned }
    dialogue: "Wait, the roller coaster ticket?"
  Ann:
    use: sad_look
    start: { position: center, facing: Bob }
PROPS:
  Grill: position: right_of Fire 3.5m
EFFECTS:
  - Fire: particles fire_embers | continuous
  - at 3.2s: sparks at Bob head | burst
TRANSITIONS:
  in: whip 0.3 | out: dissolve 0.4
```

- **Cascading**: a shot without CAMERA / LIGHTING / ENVIRONMENT keeps the shot before's light, set and lens; a
  shot's `out:` transition becomes the next one's `in:`.
- **Who is in a shot**: the characters its CHARACTERS block names (a shot without one keeps who was there).
  Effect objects appear in the shots that place, light or use them.
- **Positions** (metres): `(x, y, z)`, `(x, y, z) relative_to Fire`, `left_of / right_of / behind / in_front_of /
  near Name 1.5m`, `center`, `left_of_frame`, `right_of_frame`, a MARK, an object. **Facing**: `camera`, `left`,
  `right`, `away`, `Name` (three quarters toward them), `profile Name`, `30° left`, `slightly left`.
- **Camera**: preset (framing), targets / focus, movement (dolly, orbit by degrees, crane, pan, punch, handheld,
  with speed), angle / height, lens in mm (framing kept, perspective changes), f-stop, path, zoom.
- **Lighting per shot**: preset or time of day, key (direction words, intensity, colour, soft / hard, none),
  fill, rim, practical lights on objects (with flicker). Each shot's rig is lit only during its shots.
- **Behaviour lines**: `start-end: action (+ more)` and `at T:`; actions from the library by any wording
  ("standing_relaxed" = Relaxed Standing), expressions in the mix (the strongest is used until the mixer in 10B).
  Layered modifiers (sway, lean, gaze…), rules, physics events and post effects are read and listed in the
  report as waiting for their phase.
- **World map** (🗺 Map): the scene from above or as a small 3D view, following the playhead: characters with
  facing arrows (dimmed when not in the shot), objects and effects, the sun's direction, lamps and their reach,
  the camera's frustum, target and its path over the whole video, set layers as walls. Drag a character or an
  object to move it.
- **Tooner Render**: `--library [file.json]` (every action, pose, expression, effect, preset and word),
  `--report report.json` (errors, missing, notes, what waits for later phases, shot times), `--contact
  sheet.png` (start / middle / end of each shot), `--shot N` (render one shot). `USE:` files are read next to
  the script.

## Phase 9.6: held objects, smooth cuts, free view, cleaner keying, light per part

- **Held in both hands**: objects attach to **Both hands (held)** and sit between the hands, as wide as the grip;
  order **Held: in front of the body, behind the arms** draws them inside the character, so the hands are over
  them. New library poses: *Holding in Front* and *Holding Up in Front* (both hands). Story props held with
  `{Name: hold wallet}` use this and appear once the hands reach them.
- **No jump between shots**: a camera path can **Blend in** (seconds) from wherever the camera was. Story shots
  that glide in (`in: punch` / `move`) do it on their own.
- **Free view (C)**: orbit / pan / dolly an editor-only view to look round the scene. The shot camera, its keys,
  paths and shots are not touched. An orange mark shows the shot camera and its target; **Camera to this view**
  puts the camera there. C again goes back to the camera.
- **Keying**: the background colour is measured from the image (generators rarely give pure #FF00FF); the rim
  next to the cut is choked and the magenta cast is taken out, so no pink outline is left.
- **Lighting per part**: on rigs (each part) and characters (head, body, arms, legs): **casts** (throws a ground
  shadow) and **lit** (takes light and shading). Parts drawn over an unlit part still cover it.
- Panels that fail to draw show the error and a Retry button instead of going blank.

## Phase 9.5: path camera, idle life, face wobble

**Camera**
- **Camera path**: draw a route with the pen tool, select it, and pick **Camera path: Target** (the camera
  flies along the path and keeps looking at a character's head or the target point) or **Free** (it looks
  straight ahead, so the path is where the middle of the frame travels). "Along path" (0 → 1) is keyed on the
  camera, so the speed is in its keys. The path is a guide: it shows while editing and never in renders.
  Each path has a time range (Used from / until), so different shots can fly different routes. Bank leans the
  camera into turns.
- **Lens (mm)** (36 mm sensor, like Blender), **Shift X / Y** (moves the frame without turning the camera).
- **Depth of field**: F-stop (0 = off) and Focus distance (0 = keep the target / followed head sharp). Things
  in front of and behind the focus blur more as the f-stop gets lower. All of them are keyable.
- Story script, per shot: `| path: bottom-right` (also bottom-left, top-right, top-left, left, right, below,
  above): the camera sweeps in from that side to the character's face over the shot. `| zoom: 1.3` zooms
  the lens at the end of the shot. `| dof: 2.8` sets the f-stop.

**Idle life** (characters and rigs): **Breathe and move while idle** adds breathing (the chest rises, shoulders
lift, the head bobs), a slow body sway and weight shifts from leg to leg on top of every pose and action, so a
character never stands frozen. Breathing, sway, legs, arms, head and speed each have an amount. Story-built
characters have it on (write `still` in the CAST options to turn it off).

**Face**
- **Wobble on expression change** (Face Kit › Face): the face stretches and settles every time the expression
  changes. Style overshoot, elastic, anticipate (squashes first) or bounce; direction up-down, sideways or
  pop; intensity and length. "Stretch the character's head too" stretches the rig's own head with it. In a
  story: `MOTION: overshoot wobble 0.15` (elastic / bouncy / anticipate pick the style).
- **Face warp**: Bulge (or pinch), Taper (top wider or narrower) and Bend sideways. All keyable, next to the
  face's squash / stretch.

**Timeline and canvas**
- **Ctrl+drag a selected key** stretches the timing of all selected keys about the far end (like After Effects'
  Alt+drag). Alt+drag still duplicates.
- **Ctrl+A** over the timeline selects every key of the selected layer (the camera's when none is selected); on
  the canvas it selects every character and object. Dragging one then moves them all.

## Phase 9: story pipeline (script → scene → video)

**📜 Story** (toolbar): write or paste a script, pick your voice audio and a background, then
click **Build scene**. You get:
- the cast with faces (face kit or legacy face)
- idle and action clips
- expressions
- lip sync timed to the words
- captions
- shots with camera moves and transitions

The project stays fully editable.

```
TITLE: The Lost Ticket          SIZE: 1920x1080 (or vertical)     FPS: 30
CAST: Bob = man (kit) | Ann = woman (legacy)      (types: man, woman, oldman, child; faces: kit, legacy, none)
CAPTIONS: karaoke               (karaoke, bold, pop, subtitle, off)

SHOT wide | dolly-in
Bob (happy) [wave]: Hello there! How are you doing today?
SHOT close-up on Ann | in: dissolve 0.5 | angle: low
Ann (surprised): Oh, hi Bob. I lost my ticket, again.
[Bob: walk]   (Ann: sad)   PAUSE 1.5
```
- Lines are written `Name (emotion) [action]: words`. Emotions use the 35-expression names
  (happy, sad, shocked, angry, crying…) plus common words such as surprised, worried or neutral.
  Actions are matched to the 164 animations and the poses by name (wave, walk, scratch head,
  crying, jump…).
- `SHOT <framing> [on names] | 3s | <move> | in: <transition> 0.4 | angle: low/high/dutch | side: 30`
  - Framings: establishing, wide, full, medium, close-up, extreme close-up, two-shot, over the shoulder.
  - Moves: static, dolly in/out, pan left/right, orbit left/right, crane up/down, punch in, shake, handheld.
  - Transitions: cut, dissolve, fade through black, wipe, whip pan, zoom.

**Word times, worked out on your computer** (no AI model, nothing online): the audio is split
into speech and pauses, and the script's known words are matched to them. Sentence and line
breaks go to real pauses, and words share the speech by their syllables. On the test voice, half
the words land within 0.05 s and all of them within 0.2 s. With no audio, lines are timed from
the text at a speaking pace. "Import word times…" takes timings from any other tool ("start end
word" lines, SRT/VTT, or JSON). Word times can be fixed per word in the caption settings.

**Shots** (🎬 row in the timeline): click a shot to change its framing, which characters it is
on, the move, angle, side, transition and timing. Shots write the camera keys (a hold at every
cut), so the viewport, picking and export all see the same camera. Transitions mix the two
shots around the cut. "+ Shot at playhead" (project panel, nothing selected) splits a shot or
adds one.

**Captions** (💬 layer): Subtitles, Karaoke (the word being said lights up and pops), One big
word, or Bold shorts. Settings: size, height, words at once, colours, outline, box, capitals,
speaker name and font. Lines and their words are editable.

**More script commands (9.1)**
- **Narration and word cues:** `NARRATOR: He was rich {Rusty: grin} once {Rusty: flat}.` is a
  voice-over (captions, no mouth). Each `{Who: what}` fires on the next word. `what` can be an
  expression, an action or pose, `hold wallet` / `drop wallet`, or an effect (Sparks, Tears…).
  `{wallet: play}` plays a prop's sprite sheet (it shows its first frame until then and holds its
  last frame after), and `{sfx: whoosh}` plays a sound.
- **Assets:**
  - `PROP: wallet = wallet-open_13x1.png`
  - `SFX: whoosh = whoosh.wav`
  - `MUSIC: theme.mp3 30%`
  - `LIGHT: Noon` (any light preset)
- **Sets:** `SET: park = sky: sky.png 4000 | hills: far.png 1500 | deck: platform.png 60` makes
  layered backgrounds at those depths, giving real parallax when the camera moves. Magenta
  (#FF00FF) backgrounds are cut out automatically, and the cast is scaled to fit the set.
- **Shot options:** `set: park`, `light: Sunset` (keyed, so the day can turn to night), and
  `in: punch 0.35`, where the camera itself moves into the new framing.
- **Files:** in the Story dialog, "Add files…" takes every file the script names. Tooner Render
  finds them next to the script.

**Tooner Render** (command line, no editor window):
```
tooner-render --script story.txt --audio voice.wav --out video.mp4 [--save scene.tooner] [--scale 0.5]
tooner-render --render scene.tooner --out video.mp4 [--from 2 --to 8] [--format mp4|webm|prores|gif|png]
tooner-render --render scene.tooner --still 3.5 --out frame.png
```
`tooner-render.cmd` sits next to `Tooner Studio.exe`. You can also call the exe directly with the
same options. Progress and errors go to `%TEMP%\tooner-render.log`.

## Phase 8.1: faces with the camera, lip sync ball, shapes as face parts, gizmos

**Faces and the camera**
- A face on a character (legacy face, face kit, face rig) is drawn with that character's head.
  An arm or hand in front of the face now covers it properly, from any camera angle.
- Legacy faces and face kits turn all the way round with the character and the camera. The
  features slide to the side, then fade out on the back of the head. "Turn with the character
  and camera" can be switched off for faces you turn by hand. The turn slider goes to ±180°.
  If an older project has hand-keyed turns to follow the camera, delete those keys or switch the
  option off.
- The legacy face's skin colour (solid or gradient) now paints the character's own head when
  the face uses it.

**Lip sync and face boards**
- A lip sync ball pad (8 mouths round a square, Rest in the middle) on both the legacy face and
  the face kit boards. Drag the ball and the nearest mouth is keyed at the playhead. The ball
  shows the current mouth.
- The legacy face gets an on-screen board: Head (turn, tilt) and Eyes joysticks plus the ball.
- The legacy face Lip sync tab has the 8-mouth text lip sync with the same timing controls as
  the face kit (speed, blend, pauses, fit to audio, frames per mouth). The result is one
  removable "Lip sync" block.

**Shapes and paths as face parts** (shape settings → Use as a face part)
- Pick the face and the part: both eyes, both eyebrows, one side, the mouth, or the nose (face
  kit). The shape is mirrored for the right side.
- It works as that part. It follows size, spacing, turn, blinks and expressions because it
  is fitted to the part's outline. Size slider. Delete the shape, or choose "Nothing", to bring
  the original back.
- Swap over time (keyed): "Shape on at playhead" / "Original at playhead" keys with Cut, Fade,
  Pop, Spin, Squash or Flip effects and a change time.
- "Turn into an object" makes any drawn shape an object you can attach to body or face parts.

**Effects and objects on face parts**: the Bone list of an object now includes left eye, right
eye, both eyes, brows, mouth, nose and face centre. "Both eyes" makes a mirrored copy for the
right eye. New particle presets: Tears and Tear stream.

**Paths: corner radius** (Illustrator-style live corners): select points with the Direct Select
tool (A) and drag the round widget inside a corner, or use "Corner radius" in the shape settings
(the selected points, or all corners).

**Gizmos and camera**
- G shows the move arrows (X / Y for a body part, X / Z depth for the whole character), and
  R shows the rotate rings. Upper arms and legs now have all three rings (bend, open, twist).
- Alt + drag orbits the camera anywhere, like Blender (Shift + Alt pans). Moving a character in
  depth is now Ctrl + drag.
- Motion chain (⛓ Chain in the timeline bar): a chain along the path the hands, feet and head
  (or the selected part) travel around the playhead. Past is blue, future is orange, arrows show
  the direction, and a curved arrow shows which way the selected part turns.

**Face layer 3D form** (face kit → Face tab): Round (sphere) or Flat plate with an Extrude
(thickness) that turns edge-on and shows its side. Corner smoothness goes from circle to rounded
square. Face rotation and squash / stretch X / Y are keyable.

**Facing**: "Keep facing (match the pose before)" in the library makes a new pose or animation
face the way the previous one does (front / side and left / right). Each clip also has a Facing
setting: Its own, Front, Three-quarter or Side.

## Phase 8: library, VFX, particles and lighting

**Objects library** (left panel → Objects tab, kept on this computer)
- "+ Object", "+ Image / sheet", "+ Video clip", "+ Sound" and "+ 3D model" all add to the library
  instead of dropping straight into the scene. Click a tile to add it at the playhead, or drag it
  into the viewport to drop it where you let go. Search, filter, and × to remove.
- Sprite sheets are recognised from the file name (`fire_8x4.png`) or the transparent gaps
  between frames. Set columns, rows, frames, speed and loop in the object's settings.
- Video clips (MP4 / WebM / MOV) are turned into an animated sprite sheet (up to 64 frames).
  Clips on black use the Screen blend, so the black disappears.
- Sounds are added as an audio layer at the playhead. 3D models (GLB / GLTF / FBX / OBJ) are
  kept for the 3D stage, which comes in a later phase.

**Particle effects**: 20 presets: fire, smoke, sparks, explosion, dust puff, rain, water splash,
water drip, confetti, muzzle flash, blood, blood drip, hit stars, impact ring, magic sparkle,
debris, bubbles, snow, wind streaks and speed dust.
- Each effect is an object: move it, scale it, or attach it to a hand (a muzzle flash on a gun).
  It starts at the playhead.
- The settings panel controls rate, burst, life, speed, spread, gravity, drag, wind, size,
  colours, fade, shape, spin, floor bounce and blend. "Shuffle" gives a new random look.
  "Save to library" keeps your version as a preset.
- Effects are worked out from the time alone, so scrubbing and export always match.

**Lighting** ("+ Light" in the toolbar)
- **Sun**: direction and height (drag the sun dial), a cel shadow side on characters and objects
  (Cel, Two bands or Soft), a rim of light on the lit edge, and a shadow cast on the ground away
  from the sun.
- **Point light** (lamp, fire glow): a warm pool of light, a glow, and shading from its
  direction. Drag the lamp's dot in the viewport to move it.
- **Ambient**: the overall light level. "Tint background" sets how much the background takes the
  light's colour.
- **Presets**: Morning, Noon, Afternoon, Sunset, Night, Moonlight, Indoor lamp, Fire glow,
  Dramatic and Ambient only.
- Every value is keyable with ⏱. Choosing a preset on an animated value keys it at the playhead,
  so you can key a whole day from Morning to Night.
- Shading follows the camera: orbit it and the shadow side stays on the side away from the sun.

## Phase 7.8: fixes and polish

- **On-screen board** keeps only Head, Eyes and Blink.
- **Expression slider on the icon.** Click an expression icon and its slider, value, range (×1 / ×2 / ×5), stopwatch, key and **＋ add** sit on the icon itself.
- **Even multi-select transforms.** Several selected parts share one pivot, so both eyes or both brows get exactly the same scale or turn.
- **Mouse handles.** A selected part shows a box: corners scale, side and bottom handles scale one way, the round knob rotates.
- **Double-click a part** opens its settings in the Layers tab.
- **Single-line mouth by default.** The mouth is one stroke while closed and opens into the mouth shape for open poses. It's selectable, movable, rotatable and scalable like any part. Corner marks are off by default.
- **Path look per layer:** Smooth, Rough, and a **weight profile** (uniform, taper, thick → thin, thin → thick, thin middle, brush) for eyes, lids, mouth, brows and lines.
- **Eye detail lines** have the brow controls: show, straight ↔ curve, curve down ↔ up, peak, position, rotation, weight profile.
- **Hands are no longer cut off by the head or body.** Each arm is drawn in front or behind by where its hand and elbow really are.
- **Colour picker dragging fixed** (the first drag did nothing).
- **Background image placement:** fixed to the screen, a wall locked to the grid (turnable, "stand on the ground"), or a floor lying on the grid, drawn with true perspective when the camera orbits.
- **Animation blending.** Tick **Overlay** on a clip to play it on top of the base clips over the same frames (walk + shiver), adding or mixing, with a strength and fade.
- **Character ring** no longer blocks the feet: a click right on a foot picks the foot.

## Phase 7.7: the 35-expression set

- **35 expressions on every face kit:** happy, sad, angry, confused, pleased, pain, scared, serious, silly, flirty, nervous, tired, shocked, irritated, WTF, rage, disgusted, confident, drunk, concerned, curious, pouty, sick, laughing, shame, incredulous, bored, snooty, cold, calm, crying, devious, pensive, excited and triumph.
- **Built from the face's own shapes** (lid close and tilt, look, eye size, closed-eye arcs, brow raise, tilt and bend, and a mouth shape), so they also work on your own art. Poses you drew yourself are kept. Older projects get an **Add the missing expressions** button, and importing new art rebuilds the set.
- **Expression icons.** The Poses tab shows a 100×100 icon per expression. Click one to get its slider (mixable, keyable, with the × multiplier) and **Add at playhead**. A yellow dot marks expressions in use. The on-screen board only lists the expressions in use.
- **Detail lines.** Each eye has a line above and a line below. They're hidden at rest, appear in the expressions that use them (tired, sick, nervous, crying), and have their own keyable **Line above / Line below** values in the Eyes tab. They're normal layers, so shape, colour, width and transforms are editable.
- **Tilted lids.** Lids posed at an angle are now padded along their own edge, so slanted lids (rage, irritated, devious) show correctly.
- **Faster edits.** Pose shapes are shared between undo copies, so the larger pose set doesn't slow down dragging.

## Phase 7.6: fixes from your projects, Duik board, faster editing

- **Points really stay put.** Your eye file showed the cause. A scaled eye was scaled around the middle of its outline, and that middle moved when you dragged a point, so the eye slid the other way. Every centre and hinge now comes from the pose, never from your edits.
- **Faces and held objects no longer vanish for a few frames.** They sort with their character, not by their own point in space. They also keep turning with the character under an orbited camera.
- **Part → layer → points:**
  - Click a part. Double-click goes inside it: its layers (eyeball, cornea, lids, shadow) light up on hover, and a click picks one.
  - Double-click a layer to edit its points. Only that layer's points show, and handles appear only for the point you pick. The parts of a lid hidden outside the eye are hidden (hold Shift to see them).
  - **G / R / S** work on parts and layers. **S then X or Y** scales one way, and there are Scale X / Scale Y sliders too.
  - **Ctrl+click** selects several parts or layers, and G / R / S moves them all.
  - The selected part's rows light up in the timeline.
- **On-screen board (Duik Angela style).** Head and eye joysticks, plus ▽ sliders for blink, every expression and the lip-sync mouths. Each section has a ×1 / ×2 / ×5 range. One drag is one undo step, and Auto-key keys the playhead.
- **Poses like pose clips.** A pose or expression now gets an end key: it blends in, holds (frames you set), then returns, or stays if you untick **return**. Drag a block's end to change the hold. **Bake** turns a block into ordinary keys.
- **Save pose that works.** Save for this part, both sides, or the whole face. The pose then appears in the pose buttons and in Whole face.
- **Blinks never rewrite your animation.** A blink is its own layer on top of the lid keys.
- **Lips.** Your SVG lips or a simple line mouth, with width and colour. Mirror the left corner mark to the right.
- **Keyable opacity for a whole face part.** Objects get facing buttons (Right, ¾, Camera, ¾ L, Left, Away).
- **Undo per gesture.** A whole slider drag, or typing in one field, is one undo step.
- **New colour picker.** A fast built-in one: colour square, hue bar, hex field, recent colours and an eyedropper.
- **Fixed background.** A background fills the frame, ignores the camera and is always behind every character and object. "In the scene" keeps the old 3D placement.
- **Viewport.** Zoom from 2% to 6400%. What's outside the frame is shown under a light gray veil.
- **Timeline.** Dragging keys no longer selects or drags the layer names.

## Phase 7.5: work on the face directly

- **Pick parts on the canvas.** Hover a face part to see a yellow outline. Click it to select the whole part: eye, brow, mouth or nose. Drag to move it.
- **Blender keys.** **G** moves the selected part, **R** rotates it and **S** scales it; X/Y locks the move to one axis, click or Enter confirms, and Esc or right-click cancels. Each change is a keyframe at the playhead.
- **Edit the whole eye.** Double-click a part, or choose **Edit eye** in Layers, to see the points of every visible layer of that part at once. Hidden layers, such as a lid parked above the eye, are left out.
- **Proper Bezier editing:**
  - A point carries its handles.
  - A smooth point keeps both handles in line.
  - **Alt+drag** breaks a handle free.
  - **Alt+click a handle** pulls it in, so that side has no curve.
  - **Alt+click a point** switches between corner and smooth.
  - Moving one point never moves the others, lids and brows included.
  - Points sit exactly on the drawn line.
- **Points slider.** Adds one point at a time (3 → 4 → 5…) without changing the shape. It replaces the old quality steps.
- **Edits and expressions together.** A path edit belongs to the pose it was made on and blends out when the face changes pose, so premade expressions keep working. **Save as pose** turns an edited shape into a pose next to angry and sad. **Update pose** bakes the edit into an existing pose.
- **Mirror → other side.** Copies an eye or brow (shapes, poses, path keys and keyed values) to the other side, flipped.
- **Expression sliders.** One slider per expression, mixable and keyable. The ×2 / ×5 / ×10 multiplier exaggerates past 100%.
- **Brows together.** Both brows are controlled together by default, with rotation mirrored. A toggle separates them.
- **Face tab:**
  - Size, spacing and height for eyes, brows, mouth and nose, separate from the face size.
  - Head turn and nod on a sphere, turning with the character automatically.
  - Sphere on/off and a flat ↔ round slider. Features squash at the edge and wrap round the head.
- **Blink options.** Choose what blinks: upper lids, the whole eye squashing to a line, the cornea only, or nothing. Auto uses lids if the eye has them and squashes otherwise, so simple dot eyes blink too.
- **One part file at a time.** **Art → Import part SVG** changes only the parts in the file. There are templates for eyes, brows, the mouth with its 8 lip-sync shapes, and the nose. Options:
  - **Fit to this face** matches like with like: an eyeball to the eyeball, a dot eye to the old cornea.
  - **Borrow missing poses** gives a new simpler style the old art's angry, sad and other motion.
  - **Brows keep their place** above eyes that moved.
- **Lid shadow fixed.** Open paths with a fill (like the shadow in the bored and sad eyes) are filled, as in Illustrator.
- **Keys:**
  - Ctrl+C / Ctrl+V copies and pastes face keys (poses, path keys, values) at the playhead.
  - **Alt+drag** in the timeline duplicates keys.
- **Character ring.** The red ring sits under the feet. Drag it to move the character without grabbing a leg.
- **3D grid.** A ground grid shows while orbiting the camera, and the timeline's ▦ Grid button keeps it on.
- **Esc steps back one level:** points edit, then part selection, then the layer.
- **One face system.** The face rig from 6.5 / 6.6 is gone from the menu. Older files that use it still open. The legacy character-pack faces stay.

## Phase 7: Face Kit (your strokes and shapes, poses, lip sync)

**+ Face → Face kit** builds a face the way you draw one: strokes and shapes of 3–4 points. The eyeball, lids and cornea are separate shapes, the lids are copies clipped inside the eyeball, and each brow is two strokes (a wider back stroke in a different colour, plus the front stroke). The premade kit uses your own angry, bored and sad eyes.

- **Poses.** Every group in the SVG is a pose: `eye left angry`, `eye brow right sad`, `mouth O`. Poses blend point for point with the ease and frame count you choose. Whole-face buttons set the eyes, brows and a matching mouth together. Each one becomes a block on the timeline, which you can drag or delete with all its keys.
- **Every part and layer is editable:**
  - visible on/off, fill, stroke, width, caps
  - path quality 1–5 (more points for smoother blends)
  - keyable opacity, position, rotation and scale for each layer and each part
- **Path keyframes, as in After Effects.** In Layers, choose **Edit points**, then drag points or handles on the canvas. Each drag is a path keyframe at the playhead, and the keys blend over time. Path keyframes get their own timeline row. Press Esc to stop editing.
- **Eyes.** Upper lid close and upper lid rotation, plus lower lid raise and lower lid rotation. Each is a separate keyable value with its own timeline row. The lids stay inside the eyeball and turn on their own hinge, so they never open a gap (sleepy, squint and suspicious work). There is a look pad, and the eyes can be linked with mirrored rotation.
- **Brows.** A Straight ↔ curve slider (0 is a straight line, 1 is your drawing, more is stronger), a curve down ↔ up value and peak inner ↔ outer. Both strokes follow together.
- **Mouth.** 12 premade mouths: neutral, smile, frown, sad, and the 8 lip-sync shapes AEI, O, U, E, L, FV, MBP and CDK. There are small marks at the left and right lip corners and under the middle of the lower lip, pinned through every pose. Each mark has its own settings:
  - line ↔ curve
  - length
  - direction: follow, fixed or flipped
  - angle
  - keyable rotate and scale
  - for the bottom mark only, keyable position
- **Nose.** An optional stroke, which you can edit like any layer.
- **Lip sync from text.** Type the line and choose **Make lip sync at playhead**. You control how many frames each mouth shape stays on screen, plus speed, blend, word gap, comma and full-stop pauses. You can also fit the result to a length or to an audio layer. You choose which of your mouths plays each shape. The result is one block you can move or delete.
- **Auto blink.** Set how often (every N seconds ± random), how long, and the chance of a double blink. **Blink at playhead** adds keyed blinks.
- **Your art.** **Download the face kit template**, draw over it in Illustrator (keep the group names) and import it with **Your face kit SVG…**. You can also use **Art → Replace art from SVG** on an animated face, and the animation stays. Both naming styles work (`eye left angry > eye ball` and `eye_L__angry`). The templates are now valid SVG with an XML header and no `--` in comments, so they open in Illustrator and Photoshop.

Also in this phase:

- **Timeline.**
  - A face sits right under its character, indented.
  - Pose keys show on rows (one per part) with the pose names.
  - Drag a row's bottom edge down to see its value curve.
- **Onion skin (🧅).** The selected layer a few frames before (red) and after (green). You can set before/after, the frame step and opacity. Ghosts are drawn behind characters and on top for faces.
- **Slider multiplier.** Every slider has a ×1 / ×2 / ×5 / ×10 button that widens its range. The setting is remembered per slider.

## Phase 6.6: professional face morphing and Duik-style controllers

- **Morphing that keeps its shape.** Every drawing of a feature, and every pose of it, becomes a dense outline matched point for point with the rest shape (rotated and reversed to line up). Blends are clean, with no twisted handles, no rounded-off corners and no popping.
- **Real shape changes instead of overlays:**
  - Eyes: an angry eye gets a straight bevelled lid, low at the inner corner. A sad eye slants the other way. A closing eye collapses to its own lid line. Happy eyes become crescents, and there are squint and wide poses. Pupils stay inside the changing eye shape.
  - Brows bend with a crisp elbow for angry and sad.
  - Mouths smile, frown, open, widen and narrow with teeth and tongue following, and a line-only mouth gets an opening so it can talk.
- **Drawn poses always win.** Name them `eye_L--white__angry`, `brow_L__sad`, `mouth--inner__open`… (they can be hidden layers). For anything you didn't draw, the pose is built from your drawing at import.
- **Duik-style controllers.** ▽ sliders on a line and joystick boxes with a dot (Head, Eye, Mouth), shown beside the face over the viewport. There are also whole-face pose sliders: Angry, Happy, Sad, Surprised, Confused, Disgust, Scared, Sleepy. Drag to set, double-click to reset. With **Auto-key** on, each move sets a keyframe, and a whole drag is one undo step. The Create tab shows every control in the same style.
- **Properties for every part:** keyable opacity, position, scale and rotation, plus fill, line, width and opacity for each sub-part.
- Typed values are kept in range (Smile −5 is treated as −1). Expressions blend with a smooth ease by default.
- **New starter art** drawn as filled, tapered shapes: Toon Classic, Big Eyes with Lids, Bold Ink (hand-inked brows, big mouth, chin line), and Minimal / Kawaii.

## Phase 6.5: face rig 2.0

**+ Face** is now a menu. Pick a starter set (Classic Cartoon, Big Eyes with Lids, Minimal / Kawaii), **Your SVG face…**, the template, or the older **Character pack** faces. With a character selected, the face sits on its head.

- **Your own face parts.** Draw a face in Illustrator or Inkscape and name the groups:

  | Name | What it is |
  |---|---|
  | `head`, `eye_L`, `brow_L`, `ear_L`, `cheek_L`, `nose`, `mouth`, `hair_front`, `hair_back`, `acc_glasses`… | parts |
  | `eye_L--white`, `eye_L--pupil`, `eye_L--shine`, `eye_L--lid_top`, `eye_L--lash`, `mouth--inner`, `mouth--teeth_top`, `mouth--teeth_bottom`, `mouth--tongue`, `mouth--line` | sub-parts |
  | `mouth--inner__smile`, `brow_L__angry`, `eye_L--lid_top__blink`… | shape keys (can be hidden layers) |

  Every part is optional. A single eye, brow, ear or cheek is mirrored for the other side, and a drawing with both eyes in one group is split. Everything is scaled to the head. **+ Face → Download the template SVG** gives an annotated example.
- **Controls instead of fixed shapes (Duik-style).**
  - Head: turn / nod / tilt.
  - Eyes: look pad, pupil size, eye style (normal, happy ^ ^, closed, heart, spiral, star, X, dot, ring), and blink / squint / wide / lid angle per side.
  - Brows: raise / inner / outer per side.
  - Mouth: open, wide ↔ narrow, smile ↔ frown, smirk, teeth, tongue, move. Cheeks.

  Each control is keyable. Shape keys named after a control are blended by it. Without keys the face still moves: lids close inside the eye white, the jaw drops (even a mouth that is just a line opens), corners smile, brows bend along their length, and pupils stay inside the eye.
- **Expressions are control snapshots.** There are 34 built in. You can build your own in **Create** and **Save** it to use on every face rig. Each applied expression is a block on the timeline (Delete removes it, dragging retimes it), with an ease and a length in frames.
- **Sphere head (optional).** Turn the sphere off for scenes without head turns. **Flat ↔ full sphere** chooses between features sliding like a card and curving all the way around. Features ride the hidden sphere, the far eye narrows, the nose stands off the surface, ears come round to the front, and nothing slips off the outline. **Turn with the character and the camera** follows a character's facing automatically.
- **Parts tab:** show, hide or remove any part; move, scale, rotate it and set its depth; recolour each sub-part (fill, line, width); replace a part from another SVG, or add parts.
- Emotions (marks + colour events), face colour (solid / gradient, keyable) and lip sync (Rhubarb, auto from audio, typed text) all work on the rig. Lip sync drives the mouth controls, so any mouth you draw can talk.

## Phase 6.1: fixes, speed and objects in 3D

- **Objects on any bone, in 3D.**
  - Attach an object to any bone: hands, forearms, upper arms, head, neck, chest, hips, thighs, shins, feet, or any bone of a custom skeleton.
  - It sits at a point along the bone in the bone's own 3D space, so it turns with the hand instead of spinning or jumping when the arm points at the camera.
  - Offset X/Y/Z and Rotate X/Y/Z are all keyable.
  - Draw order is automatic (behind the body when the bone is), always in front, or always behind.
  - Optional: scale with the character, always face the camera.
- **No jumps.** When you attach an object or change its bone, it stays exactly where it is. **Hand-offs** switch the parent from the playhead on (pass a ball from hand to hand, put a cup down) without a jump. Dragging an attached object moves it along the bone's axes.
- **Expressions are removable blocks.** Each applied expression or emotion is a green block on the face's timeline row. Select it and press Delete to remove it with all its keys, marks and colours, or drag it to retime everything together. The Expressions tab lists them with ×.
- **Emotion marks follow the head turn.** They slide around the head, narrow at the edge and fade on the far side.
- **Hand and foot sets.** A hand drawn as one picture now imports as one whole shape. Before, each loose path became its own "shape", so only part of the hand showed. Each set has Size, Along, Across, Rotate and Flip controls, and "merge into one". Embedded images in a set are drawn too.
- **Speed:**
  - Panels follow the playhead about 8 times a second while playing, instead of redrawing every frame.
  - Edits and drags copy the project about 80× faster (audio and image data are shared, not copied) and undo uses far less memory.
  - Each character's skeleton is solved once per frame.
  - The viewport no longer reallocates its canvas every frame, and the transparency checkerboard is a cached pattern.
  - The face packs, the face panel and the export dialog load only when first used.
  - No audio engine starts in scenes without sound.

## Phase 6: the face module

Click **+ Face** in the toolbar. With a character selected, the face sits on its head (features only). Otherwise you get a free face from one of the 11 character packs. The face panel has nine tabs:

- **Expressions**: 35 recipes (Happy, Angry, WTF?!…). They morph from the previous shape using the animation style row (Snappy, Bouncy, Elastic, Smooth… with frames, amount and cycles). You can delay eyes, brows and mouth separately. Colours can be linked (Happy blushes, Angry flushes red). Save your own poses.
- **Features**: 16 eyes plus kaomoji/anime eyes, 8 brows, 22 mouths plus kaomoji mouths, the A–H/X lip-sync shapes, a letter picker and Blink.
- **Adjust**: keyable size, spacing, rotation and height for eyes, brows and mouth. Also pupil look (pad) and size, lip curve and mouth stretch, with an option to keep brow thickness.
- **Turn**: head turn from −90° to +90° (keyable, or "Animate to" a preset angle). Nose and ears appear as the head turns, and hair, beard and glasses wrap with it. Plus tilt and head rotate/move/scale/squash.
- **Idle**: 68 idle loops over a time range (speed and amount) and 12 one-shot actions.
- **Emotions**: 32 presets in Anime, Comic, Kawaii and Western sets, which you can mix. There are 29 marks (anger veins, sweat, gloom lines, sparkles, lightning, steam, Zzz, hearts, ✓ ✗ ! ?, bulbs, fire…) plus 43 pack emotions. Marks come in line, flat or sticker style, sit at a smart spot and have built-in motions. Each one can be moved, resized, recoloured or retimed, and shows as a purple bar on the timeline.
- **Colours**: the face colour is solid or a gradient and can be keyed. Colour events fade in, hold and fade out: blush, embarrassed flush, rage, horror drain, shocked, sick, cold, fever, love, gloom.
- **Lip sync**: import Rhubarb Lip Sync timings (JSON/TSV) for an audio layer, generate shapes automatically from the audio's loudness, or type a line.
- **Clips**: save the face animation in the work area as a reusable clip, then apply it at the playhead or import/export it.

Face keys appear on the face's timeline rows, where you can drag, copy or restyle them.

## Phase 5: 3D posing, any-creature rigs, muscle look

- **True 3D posing:** every limb can **open / close** out of the pose plane (spread legs to sit by a fire, raise arms sideways). Lower limbs **twist** around the upper bone, and the **torso twists** against the hips. **Length** stretches any arm or leg segment and **Thickness** thickens premade limbs. Feet stay on the ground, and it all holds up when you orbit the camera.
- **Gizmo (Blender-style):** a selected part shows rings at its joint: **red = bend**, **green = open / turn**, **blue = twist**. Drag a ring to rotate, or press **R** (rotate, then **X / Y / Z** picks the ring) or **G** (grab: IK for hands/feet, hips move). Mouse-move to adjust, click or Enter to confirm, Esc or right-click to cancel.
- **Custom skeletons for any creature:** the Rig panel's **Skeleton** offers templates: Quadruped, Bird, Fish, Snake / worm, Tail / chain, and a free Humanoid built on your art's pivots. You can also **✚ Draw bones** in Edit pivots (start at a bone tip to chain it), move bone ends, rename, re-parent and delete bones, and **Auto bind parts**.
  - Posing: click a bone to pose it. It rotates (FK), the root moves, and bones with an **IK chain** reach for the mouse.
  - **Elastic follow-through** (tails, ears, antennae lag and wobble; deterministic, so exports match) and **Wave** (swimming / wagging sway along a chain) are set per bone.
  - Whole-chain parts bend smoothly through every bone (rubber hose).
- **Muscle look:**
  - **Flex 💪** grows a one-sided bicep on the inside of the elbow bend, plus a forearm bump outside. It works for strokes (premade characters, line-art rigs) and filled art. **Auto flex** pops the bicep when the elbow bends.
  - **Shape keys:** for any rig part, **+ Copy as shape** and edit its points, or **+ From SVG** (a second drawing from Illustrator, matched by layer name; point counts are matched automatically). Keyable weights morph the part (flexed muscles, puffed cheeks, squash).

## Phase 4.5: timeline and polish

- **Timeline:**
  - 🗑 on every track; right-click a track to Rename, Duplicate, Hide or Delete (double-click the name renames it).
  - The playhead has a grip, and every drag follows the mouse anywhere on screen.
  - The ruler and work-area bar stay at the top while tracks scroll.
- **Work area:** **B / N** set the work area at the playhead; drag its ends or the whole bar. Playback loops inside it, and export can render just that range.
- **Clips:** clips trim from both edges. The left edge sets a later in-point, which helps line up blends.
- **Key styles:** the diamond shape shows the style (◇ linear, ◆ smooth, ■ hold, ● overshoot/anticipate, ✦ bounce/elastic), and the tooltip shows frame, style and value. The key panel has one-click style buttons and exact value and frame fields. Keys under the playhead glow, and ◆ turns yellow there.
- **Baking:** baking keeps the transition style on the key that starts each transition. **Simplify keys** removes the in-between keys a straight line already gives.
- **Part card:** opens beside the part once and then stays put (drag its header, or 📌 dock it).
- **Joints:** **🔒 Lock joint** (IK swings the limb around a locked knee or elbow). **Natural limits** keep knees bending forward and elbows backward.
- **Audio:** **+ Audio** (MP3, WAV, OGG, M4A) adds a waveform track you can move and trim. It plays in sync, scrubs as you drag, and is mixed into MP4, MOV and WebM exports.
- **Objects:** **+ Object** (PNG, JPG or SVG) has keyable position, rotation, scale and opacity. **Follow** attaches it to a character's hand, head, chest, hips or foot.
- **Export:** 720p, 1080p, **1440p**, 4K or a custom size; whole project or work area.
- **Camera and colours:** camera **shake and shake speed** are keyable, with an **Impact Shake** preset. Head, body and fill colour keys appear as timeline rows with full key styles.

## Phase 4: animation tools

- **Pose any part:** click a selected character's body part (premade or custom rig) to highlight it. Drag it to rotate (FK); drag a hand or foot to reach (IK, the elbow or knee follows); drag the hips to move them. **📌 Pin** keeps hands or feet in place, so dragging the hips down with pinned feet makes a crouch.
- **Part card:** a floating card next to the part shows rotation, hips position, head turn, scale, muscle bulge and hand pose, each with ⏱ stopwatch and ◆ key.
- **Adjust or convert:** part changes are added on top of library clips, so the clip stays intact. **Convert to keyframes** turns the clips into keys on every body part (like After Effects); library items then insert keys at the playhead.
- **Smart transitions:** big level changes (stand to floor) pass through a kneel, and parts move with overlapping timing (legs, then torso, arms, head), so poses no longer "fall".
- **Timeline:** frame ruler (or seconds), Ctrl+wheel or slider zoom. ▸ twirls open each character's part tracks, each row with ⏱ and ◆. Click, Shift+click or drag a box to select keys; drag to retime; Ctrl+C/V copy and paste at the playhead; Delete removes. Eases: Smooth, Linear, Snappy, Overshoot, Bounce, Elastic, Anticipate, **Hold (instant)**.
- **◆ next to every stopwatch:** adds a key at the playhead with the current value, even when the stopwatch is off. Use it to hold a value before the next move.
- **Resizable panels:** drag the edges of the library, inspector and timeline; the sizes are remembered.
- **Rigs:** arm and leg spacing sliders. **Muscle bulge** (keyable) swells upper arms and thighs, for both strokes and filled art. **Width anim** keyframes width points on any stroke.
- **Gradients:** **Gradient tool (G):** drag on a shape, a rig part (in Edit pivots) or a character's head or body; Alt makes it radial. Head and body fills support gradients, and every fill has a colour stopwatch, so a face can animate from solid to a blush gradient.

## Phase 3.5: views, keyframes, editing

- **Character views:** a rig can have one drawing, or 3 to 5 (Front, ¾ Front, Side, ¾ Back, Back). The right drawing is picked automatically from the facing and camera angle; mirrored angles reuse the opposite view. Add views with **+ View from SVG/PSD** (same layer names), or **Generate ¾ Front / Back / ¾ Back** from the front view and refine them. **Auto depth** (2.5D) gives eyes, nose, hair and other features a depth, so they slide as the head turns in 3D. Use *3D turn* to see ¾ and back views; *Flat 2D* uses Front and Side.
- **Keyframing:** each property has a ⏱ stopwatch. Off means one value for the whole timeline; on means changes set keys at the playhead (◆ adds or removes a key). Keys show as diamonds on the timeline: click to select (edit the ease or delete), drag to retime, press Delete to remove. **Reset Camera** removes all camera animation.
- **Facing:** front poses now follow Facing (Away shows the back; ¾ turns them).
- **Drag-selection:** drag a box with Direct Select (A) to pick many points; in Edit pivots, drag a box (or Shift+click) to move several pivots together.
- **Edit imported characters:** click a part (in the list or on the art) to edit each shape's strokes and fills in the Appearance editor, and set its 2.5D depth. Use ✎ Edit points for Direct Select on the art. Line style applies weight ×, width profiles, colour, round caps or a brush to the whole character or one part.
- **Hands & feet:** 9 new hand gestures (Rock On, OK, Claw, Spread, Call Me, Finger Gun, Pinch, Flat Palm, Three) and 6 new feet (Sandal, Clown Shoe, Slipper, Elf Shoe, Cowboy Boot, Flipper). Hand poses can be fixed per hand. **+ SVG** imports your own hand or foot shapes: one named group per shape (`fist`, `point`, `open`…), hands drawn hanging down, feet with the toe pointing right. Gestures are matched by name, for premade characters and custom rigs.

## Phase 3: rig your own art

**+ Rig my art** imports a character drawn in Illustrator (SVG), Photoshop (layered PSD) or a PNG, and turns it into a rig that plays all 665 poses and 164 animations.

- **Preparing art in Illustrator:** put each body part on its own layer or group and name it, e.g. `Head`, `Torso`, `Pants`, `Upper Arm R`, `Forearm R`, `Hand R`, `Thigh L`, `Shin L`, `Foot L`. A whole limb in one piece (`Arm R`, `Leg L`) bends smoothly through the elbow or knee. Draw the character standing, facing front (or side view facing right), with the arms hanging down. Outline text first (Type > Create Outlines), then export with File > Export > Export As > SVG, using Styling: Internal CSS and Images: Embed.
- **Auto rig:** layer names map to bones. Illustrator's `_x5F_` escapes, camelCase, `R`/`L`/`Right`/`Left` and words like shoe, sleeve and skirt are understood. Groups made of several body parts are split. Pivots are placed where neighbouring parts meet.
- **Rig builder (Inspector):** choose a bone per part, choose bend or rigid for whole limbs, reorder parts, and use Auto map, Auto pivots, Swap L/R and + Add art. **Edit pivots** shows the art as drawn so you can drag each pivot.
- **Movement:** *Flat 2D* is a classic cut-out: limbs swing in the picture plane and Facing Right/Left mirrors the character. *3D turn* rotates the body with Facing: width foreshortens, and near/far limbs swap layers. *Limb bend* goes from straight to rubber-hose.
- Vector art stays vector: fills, gradients, strokes (with stroke weight scaled) and dashes. PSD and PNG parts are positioned bitmaps.

## Phase 2: vector editing and Illustrator-style strokes

- **Tools** (left strip): Select **V**, Direct Select **A** (points and handles; double-click a point = smooth/corner, double-click a segment = add point, Alt+drag a handle = break it, Delete = remove points), Pen **P**, Rectangle **M**, Ellipse **L**, Polygon **Y**, Star **S**, Line **\\**, Width tool **Shift+W**.
- **Appearance panel:** a stack of fills and strokes per shape. Add, duplicate, reorder, hide or delete them.
- **Strokes:**
  - weight, opacity, caps (butt/round/square), corners (miter/round/bevel) + miter limit, align (center/inside/outside)
  - dashes with up to two dash/gap pairs and *align to corners*
  - arrowheads (triangle, open, circle, square, bar) with scale
- **Width tool and profiles:** drag on a stroke to swell or pinch it at that point (Alt = one side). The ends keep the stroke weight. Profiles: Uniform, Taper Both/End/Start, Bulge, Pinch, Brush, Leaf, Ink Swell, Wedge, with a flip button.
- **Brushes and paint:** calligraphic brush (nib angle and roundness). Solid, linear or radial gradient fills and strokes; gradient strokes run within or along the stroke.
- **Pathfinder:** Shift+click shapes, then Unite, Minus Front, Intersect or Exclude. Curves are refitted, so results stay editable.
- **Characters:** every body part (arms, legs, body, head) has its own stroke stack.
  - Quick looks: clean line, ink taper, sticker outline, calligraphic, sketchy, neon, dashed.
  - Body styles stick → bean → box → muscular (morphing).
  - Hands: dot, cartoon glove, solid, with pose gestures. Feet: oval shoe, sneaker, boot, bare foot, high heel.
- Shapes live in the 3D scene, at their own depth, like everything else.

## Phase 1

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
