# Tooner 2: Character plan (body rig, face rig, creatures) - read before any character session

Owner's brief, 2026-12-02. This replaces the "Stage 5 Character" and the character parts of "Stage 6 Animate" in TOONER2_PLAN.md.
How it works matters more than how much it does. Each phase below is ONE new session.
Animation style: the one already known from the owner's references in TOONER2_PLAN.md (cut-out puppet cartoon of the western / story videos,
snappy cartoon timing with overshoot). Do not ask the owner about style again.

## 0. Mistakes from Tooner Studio we must not repeat

| Tooner Studio problem | Rule for Tooner 2 |
|---|---|
| Rigs and clips were built for one stick / humanoid layout; other characters needed name-matching hacks (`libraryDrive`, `canonName`, `humanoidJoints`) | Bones have **roles**, not names. Clips and poses talk to roles. Any character works once its bones have roles. |
| Both arms and legs ran in FRONT of the body (also in the Blender add-on) | A **depth solver** decides every frame which limb is in front and which is behind, from the facing and the limb's own swing. It is part of the core, not a fix added afterwards. |
| Walk / run only played left to right | Clips are stored as **motion in the character's own space** (forward / side / up). The facing and the ground plane decide how it looks: walking away from the camera moves up the screen, gets smaller and shows the back. |
| The face kit floated off the head or turned twice | The face is a **child of the head bone** (or of any object it is put on) and has its own turn slider. There is exactly one place that turns it. |
| Shot-pack tracks stacked on top of clips (arms stuck out) | Every channel has **one owner at a time**. Layers blend explicitly (replace / add, with a weight). |
| Fake 3D (cards, volume) was heavy and broke from the side | Stay **2D**. Turning comes from view sliders (part swaps + morphs), not from 3D geometry. |
| Poses snapped into place | A pose is applied as a **short animation** (Blend + Exaggeration), never a snap. |

## 1. Body rig (works for any 2D character)

**Bones.** A free tree of bones: head, length, angle, parent; IK chains on any pair; per bone limits. Each bone has a ROLE (spine, neck,
head, upper arm / forearm / hand, thigh / shin / foot, tail, wing, ear, antenna, jaw, extra) and a SIDE (left / right / centre).
Templates to start from: biped, quadruped, bird, insect (6 legs + wings + antennae), fish / snake (chain), plus custom. The "simple
changes" are: drag joints onto the art, add / remove bones, set role + side. Parts bind automatically by overlap, layer name or SVG group.

**Depth solver (front / back).** Each part has a draw slot relative to the torso: in front of the body, behind it, or by rule. The rule
looks at the facing (below) and the limb: from the side, the far arm and far leg are behind the torso and the near ones in front; from the
front or back, a limb swung toward the camera comes forward and one swung away goes back; seen from behind, everything is reversed. A hand
can be keyed "in front" / "behind" for a moment (a hand behind the back, an arm across the chest). It works for any role, so a dog's far
legs and a bird's far wing also go behind.

**Facing and views.** A character has a facing angle (8 views: front, 3/4 front L / R, side L / R, 3/4 back L / R, back). For each view,
parts can swap to another drawing or morph (the slider system, section 4). There is no redrawing of the whole character for each view.

**Direction of travel.** A clip (walk, run, crawl, fly...) has a direction option: left / right, toward the camera, away from it, any
angle, or "follow a path" drawn on the ground. The character moves along the ground plane (the 3/4 ground view from Stage 3). Its size
follows the distance, its view follows the direction (walking to a house with the camera behind = back view, moving up the screen,
legs swinging up / down instead of side to side) and the depth solver keeps the limbs right.

## 2. Poses and animation

**Pose presets with Blend + Exaggeration** (the Blender add-on idea, made better). Choosing a pose (salute, wave, point...) does not snap.
It plays a short move from the current pose:
- **Blend**: how long and how smooth the move is.
- **Exaggeration**: from low to high, it adds anticipation (a small move the other way first), overshoot, settle, and drag (the shoulder
  leads, the elbow and hand follow a few frames later).

Both are sliders and can be keyed. The pose's strength (0 to 100 %) is a slider too, so half a salute is possible.

**Clips and blending.**
- Clip layers: a base clip (walk), extra layers on top (wave while walking, breathing, look-at), each with a weight and a mask (which bones it moves).
- Changing clips crossfades with the steps lined up, so walk to run never slides the feet. Feet stay planted (IK foot lock).
- The same blending applies between a pose and a clip.

**FFD motion tools (a must for characters, like Cartoon Animator's FFD).** FFD = a free-form cage over the WHOLE character (or one part,
an animal, a prop or a group), animated on top of the bone animation:
- **Cage editor**: grids from 2x2 to 6x6 points. Drag the points, key them on the timeline, and soft selection moves the neighbours too.
- **FFD motion presets**: bounce, squash, stretch, jelly wobble, lean, tall / short, bend, breathe, shake, inflate, twist, wave, curl and
  look-ahead. Each is applied with the same Blend / Exaggeration / strength sliders as poses, and loops or plays once.
- **Layering**: FFD motions stack on the bone animation and on each other (weights). Keyed cage poses can be saved as your own presets.
- **Auto squash & stretch** (below) is one FFD motion.

**FFD Squash & Stretch modifier.** A separate modifier in the modifier stack, usable on any character, animal, prop or group:
- A free-form cage (2x2 up to 5x5 points) that keeps the volume.
- Automatic from motion: it stretches along the speed and squashes on landing and impact.
- Manual: drag the cage handles and key them.
- Settings: amount, stiffness, the base point it squashes onto, volume keep and the axis.

It reuses the deformer pipeline (`core/deform.ts`, like Lattice and Squash) and exports to Blender as shape keys (round 10d).

## 3. Face rig

1. **Start from a face style.** Face rig opens on a gallery of ready faces (round, oval, square, long, heart, chibi, western cartoon,
   anime, animal muzzle and beak). Head-shape sliders and liquify refine it quickly.
2. **Slider sets per feature**: eyes, brows, eyelids (upper / lower lines), mouth / lips, nose, ears, hair.
   - A set = a style picker plus sliders (size, position, spacing, tilt, shape morphs).
   - Expression sliders: blink, look, smile, open, angry, sad.
   - Every slider can be keyed.
   - Lip-sync drives the mouth set.
3. **Age and detail sliders.** Age runs baby -> child -> teen -> adult -> elder and changes the proportions (eye size, head / face ratio,
   nose, jaw). Detail sliders, each 0 to 100 %:
   - wrinkles (forehead, eye corners, smile lines)
   - eye bags and lid lines
   - beard and moustache (several caps)
   - glasses (several frames)
   - freckles and blush
4. **Build canvas.** A "Build" button opens a drawing canvas with SLOTS (left eye, right eye, mouth, nose, brows, ears, extra).
   - Draw with the pen or the brush (colour, border, path width).
   - Drawing one slot several times makes the states of a slider: the mouth closed at 0 and open at 100, morphing in between.
   - The drawings become a new slider set in the library.
5. **Face on anything.** Put the face on a character's head bone or on ANY object (a tree, a cup, a rock). It follows that object's
   motion, turns with the view slider and is drawn as part of it.

## 4. Slider system (shared by body, face and creatures)

One mechanism everywhere: a **part slider** = an ordered set of drawings or morph targets for one part, and a value that picks or morphs
between them. A hand slider can run open -> fist -> point, a head turn slider front -> 3/4 -> side, a wing slider up -> down. Sliders
are keyable and can be driven by clips and the facing. This is how views and expressions change without redrawing the character.

## 4b. Multi-view characters by sliders (the full solution - Tooner Studio did NOT have one)

**Why Tooner Studio failed.**
- It tried to make ONE front drawing turn with maths: squashing (14N), flat 3D cards (14P), extruded volume (14Q). Seen from the side
  that becomes a sliver or a slab, never a drawn side view.
- The face kit lived outside the body and turned separately.
- The bones did not know about views.
- There was no way to give a part its own drawing per view.

**The rule in Tooner 2.** Every view is a real DRAWING. Maths only blends between drawings that belong together.

1. **Views.** 8 directions around the character:
   - 0 front, 45 3/4 front, 90 side, 135 3/4 back, 180 back, on the right and left sides.
   - The left views are mirrors of the right ones, made automatically.
   - Optional TILT rows (seen from above / below) only for the parts that need them (head top, feet). Without them a small vertical
     squash is used.
2. **Every part has a view slot strip** - torso, head, upper arm, forearm, hand, thigh, shin, foot, hair, hat, props.
   - A slot holds that part's drawing for that view.
   - Empty slots use, in order: the mirror of the opposite side, then the nearest drawn view.
   - Minimum per part: front, 3/4, side, back (+ 3/4 back for head / torso) = 4-5 drawings, giving all 8 views.
   - Stick limbs often need one drawing for all views; feet and hands need 3.
3. **Drawing a new view** (the view editor):
   - Click an empty slot. The neighbouring view shows as an onion skin.
   - "Start from neighbour" copies its shape. You then move points, add points and change parts with the pen / direct select
     tools, so the point order stays the same.
   - Because of that, the two views can MORPH smoothly. A shape drawn from scratch SWAPS instead (held, with an optional 1-frame smear).
   - Turntable preview: the whole character spins through the views to check them.
   - A completeness bar shows which slots are still empty.
4. **The bones know the views.**
   - Each view stores the skeleton's rest layout (in a side view the shoulders sit close together and the hips stack).
   - The rest layout blends between views like the drawings. Animations (role-based rotations) play on top, so the same walk works
     in every view, and the per-view walk cycles from section 1 adjust what differs (legs up-down from the front, swinging from the side).
5. **Draw order per view.** Each view stores the part order (far arm behind the torso in a side view; arms behind in the back view).
   The depth solver (section 1) changes it only while limbs swing.
6. **Sliders.**
   - The character's VIEW slider (0-360) drives every part at once.
   - Each part can add its own offset: the head looks over the shoulder while the body faces away, or the hand turns palm-out.
   - Hands have a second slider for SHAPE (open, fist, point, grip, relaxed), so a hand is a grid: shape x view.
   - The face rig (section 3) is view-aware: features slide around the head with the view and the far eye hides in a side view.
   - Sliders can be keyed. The automatic camera-relative view (section 6b) drives the view slider.
7. **Mirroring rules.** Left parts use the right part's drawing flipped. A detail marked "do not mirror" (a badge, a hair parting, a
   sword on one hip) gets its own drawing per side.
8. **Ready-made characters and templates ship with every view filled.** Changing one only means editing the slots you want different.

## 5. Animals, insects and birds (owner, same day)

Ready characters, each on its template skeleton with its own animation presets, so they can be dropped into scenes:
- **Animals** (quadruped): dog, cat, horse, deer, cow, rabbit, fox, bear; walk, trot, run, gallop, sit, lie down, eat, look around,
  tail wag, ear twitch, idle breathing.
- **Birds**: sparrow, crow, eagle, duck, owl, pigeon; fly (flap), glide, take-off, land, hop, peck, perch idle, a flock spawner.
- **Insects**: butterfly, bee, dragonfly, ant, beetle, firefly; fly (wing flutter), hover, zig-zag path, crawl (tripod gait), land.
- **Fish / others**: fish swim (body wave), snake slither.

They use the same rig, depth solver, direction-of-travel, Blend / Exaggeration and FFD modifier as people. In a scene they can walk or
fly along paths, and as ambient crowds they work through the existing generators and path scatter.

## 6a. What the owner's reference clips show (examined frame by frame at 24 fps, 2026-12-02)

Clips: "Pink Prison Cell" (13 s) and two "Mine Salting" shorts (6 s each). Same style: 2D puppet characters in a 3D world.
1. **Flat characters in a real 3D set.** The backgrounds are 3D renders with real perspective. The camera really moves in 3D: it tracks
   alongside walkers, dollies through a cell door, cranes down to a low angle and pushes in. The characters stay flat, upright and turned
   to the camera at every angle (a low camera never tilts them). They are sized by distance, their feet sit on the floor, a door frame
   can pass in front of them, and they have a contact shadow plus a cast shadow from the set's light.
2. **Views follow the camera and the walking direction.** Walking toward the camera at an angle = 3/4 front; going into the cell =
   back view (blank head, back of the shirt). Turning is a few drawings, each held: side -> 3/4 -> front in about 7 drawings over
   20 frames (calm), or front -> back in 6 frames (quick). Face features vanish or appear with the view.
3. **Timing.** The prison clip moves on ones (smooth puppet tweening). The mine clips are completely on THREES, camera included
   (a change every 3 frames = 8 drawings per second), which gives the snappy, stepped look. It is pose to pose: transitions take
   2-4 frames, poses are held 6-24 frames, and during a hold only tiny "moving hold" drift happens. Expressions swap in ONE frame on a
   word accent, and the mouth follows speech.
4. **Bodies are simple, acting is in the limbs and face.** The torso is one blob; stick arms and legs; head tilt.
   - Gestures: arms spread, hand to the hat brim, hands on the hips, power stance.
   - Moves: the walk (small arm swing, slight knee bend), a run toward the camera, a dive, a prone landing.
5. **Effects live in the 3D world.**
   - On the floor, in its perspective: a crack decal under a stomp and a shockwave ring.
   - Around the character: red lightning, plus a dark-face overlay (the expression set changes).
   - On landing and blasts: dust puffs and an explosion behind; impacts shake the camera.
6. In all three clips the first ~2.3 s are an identical frozen start (a screen-recording artefact, not animation).

## 6b. How Tooner 2 does this (the animation system)

- **Actor on a 3D stage.**
  - A character is a billboard actor with a world position on the floor (the 3D world and ground plane already exist: `world/`,
    Stage 3 ground view).
  - Every frame: size from the camera projection, always upright, feet locked to the floor.
  - Contact shadow plus a cast shadow from the scene's key light.
  - Depth against set pieces, so it can walk through a doorway and behind a pillar.
- **Camera-relative views.** The actor has a heading. view = heading minus the camera's direction, giving 8 views with hysteresis
  (no flicker at the boundary). A view change plays a TURN: the in-between views, each held 2-3 frames, optionally with a 1-frame smear.
  Turns happen automatically when the camera orbits or the path bends, and can be overridden with a key.
- **Locomotion on the floor.**
  - Walk / run along a drawn floor path or toward a target, at a speed.
  - The heading follows the path, so the view picks itself. Walking away from a camera behind the character = back-view walk cycle,
    moving up the screen and getting smaller, all from the 3D placement.
  - The stride is matched to the projected speed, so feet never slide.
  - There are separate cycles per view (front / back legs go up-down, side legs swing).
- **Acting track (pose to pose).** A row of poses / gestures with timing.
  - Each transition uses Blend + Exaggeration: anticipation, overshoot, settle, head leads and limbs follow.
  - Holds get automatic moving-hold drift.
  - **Stepping** per character (on ones / twos / threes) and, separately, for the camera, which gives both reference styles.
    It is applied at render time, so the keys stay smooth.
- **Face acting.** Expressions are hold keys (1-frame swaps). The mouth comes from lip-sync on the voice track, with automatic blinks.
  - IDEA, "auto acting from the script": captions / script lines tagged with emotions and gestures place expression swaps on the
    accented words, plus suitable gesture presets. The user only tweaks them (the existing captions + audio feed it).
- **3D effects.**
  - Floor decals (crack, scorch, puddle) laid on the floor plane in perspective, and shockwave rings on the floor.
  - Effects attached to an actor (lightning, aura, sweat drops).
  - Animation events (land, stomp, hit) trigger dust and camera shake automatically.
- **The whole shot is made in Tooner 2.** The set (the 3D world / ground plane + generators), the camera moves, the lights, the
  characters, the effects and the shot length (timeline, voice, captions) all live in one place, so you see the characters while
  you time the shot.
  - Blender is OUTPUT only, through the round 10 export.
  - The "Blender set import" idea is DROPPED (owner, 2026-12-02): it would split one shot across two apps, timing would be decided
    without the characters, and Blender's lighting cannot come back as live lights (it is baked into the picture).

**Extra effort / risks (honest):**
- Each character needs views: see section 4b (about 5 drawings per part, mirrored to 8).
- Turns between views look best with 1-2 in-between drawings. An automatic morph between two arbitrary drawings is not reliable, so
  part swaps + a smear frame are the default.
- Occlusion with pre-rendered sets needs the depth pass.
- Foot lock under perspective needs the feet projected every frame. That is planned, not difficult.

## 6. Phases (one new session each)

| Phase | What | Done when |
|---|---|---|
| C1 Rig core | Bone tree with roles / sides / limits, templates (biped, quadruped, bird, insect, chain), FK + IK, auto bind of SVG / drawn parts, bone editing on canvas | A biped, a dog and a bird drawn in SVG are rigged in under 2 minutes each and pose correctly |
| C2 Depth + views | Depth solver, 8-view facing, part sliders for view swaps / morphs | Side-view walk: far arm and leg behind the body on every frame (a pixel test); back view correct |
| C3 Motion library + direction | Role-based clips (biped / quadruped / bird / insect presets), direction of travel on the ground plane, path follow, foot lock | Walking toward a house with a back camera plays the back-view walk moving up the screen and getting smaller |
| C4 Poses + blending + acting track | Pose presets with Blend / Exaggeration / strength, acting track (poses with timing, moving holds), clip layers, crossfades with step sync, auto acting from the script (idea) | Salute plays anticipation -> overshoot -> settle; walk -> run with no foot sliding |
| C5 FFD motion tools | Cage editor (keyed points, soft selection), FFD motion presets with Blend / Exaggeration, layering on bone animation, auto Squash & Stretch modifier (volume keep), own presets, Blender export as shape keys | A bouncing ball and a jumping dog squash on landing; a character plays bounce + lean presets on top of a walk |
| C6 Face rig | Face style gallery, slider sets, expressions, age + detail sliders, lip-sync | Baby, young man and elder made from one face by sliders only |
| C7 Build canvas + face on anything | Slots canvas (pen / brush), drawn slider states, face on any object | A drawn mouth with 3 states lip-syncs; a face put on a tree follows its sway |
| C2b 3D stage | Actor in the 3D world (billboard, feet lock, shadows, depth vs set pieces), camera-relative views + automatic turns, render-time stepping (ones / twos / threes, camera separately) | The prison-corridor shot: three actors walk diagonally toward a tracking camera in 3/4 view, the prisoner turns to his back and walks into the cell, the door frame passes in front |
| C8 Creature pack | The ready animals, birds and insects with their presets | Each one plays its presets in a scene and exports to Blender |

Open questions for the owner (answer at the start of C1): which character art comes first (your own SVG characters, or Tooner
draws them from templates)? And which comes first after the rig: the face (C6) or the motion (C3)?
