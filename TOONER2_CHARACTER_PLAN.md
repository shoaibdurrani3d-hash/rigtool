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

## 5. Animals, insects and birds (owner, same day)

Ready characters, each on its template skeleton with its own animation presets, so they can be dropped into scenes:
- **Animals** (quadruped): dog, cat, horse, deer, cow, rabbit, fox, bear; walk, trot, run, gallop, sit, lie down, eat, look around,
  tail wag, ear twitch, idle breathing.
- **Birds**: sparrow, crow, eagle, duck, owl, pigeon; fly (flap), glide, take-off, land, hop, peck, perch idle, a flock spawner.
- **Insects**: butterfly, bee, dragonfly, ant, beetle, firefly; fly (wing flutter), hover, zig-zag path, crawl (tripod gait), land.
- **Fish / others**: fish swim (body wave), snake slither.

They use the same rig, depth solver, direction-of-travel, Blend / Exaggeration and FFD modifier as people. In a scene they can walk or
fly along paths, and as ambient crowds they work through the existing generators and path scatter.

## 6. Phases (one new session each)

| Phase | What | Done when |
|---|---|---|
| C1 Rig core | Bone tree with roles / sides / limits, templates (biped, quadruped, bird, insect, chain), FK + IK, auto bind of SVG / drawn parts, bone editing on canvas | A biped, a dog and a bird drawn in SVG are rigged in under 2 minutes each and pose correctly |
| C2 Depth + views | Depth solver, 8-view facing, part sliders for view swaps / morphs | Side-view walk: far arm and leg behind the body on every frame (a pixel test); back view correct |
| C3 Motion library + direction | Role-based clips (biped / quadruped / bird / insect presets), direction of travel on the ground plane, path follow, foot lock | Walking toward a house with a back camera plays the back-view walk moving up the screen and getting smaller |
| C4 Poses + blending | Pose presets with Blend / Exaggeration / strength, clip layers, crossfades with step sync | Salute plays anticipation -> overshoot -> settle; walk -> run with no foot sliding |
| C5 FFD motion tools | Cage editor (keyed points, soft selection), FFD motion presets with Blend / Exaggeration, layering on bone animation, auto Squash & Stretch modifier (volume keep), own presets, Blender export as shape keys | A bouncing ball and a jumping dog squash on landing; a character plays bounce + lean presets on top of a walk |
| C6 Face rig | Face style gallery, slider sets, expressions, age + detail sliders, lip-sync | Baby, young man and elder made from one face by sliders only |
| C7 Build canvas + face on anything | Slots canvas (pen / brush), drawn slider states, face on any object | A drawn mouth with 3 states lip-syncs; a face put on a tree follows its sway |
| C8 Creature pack | The ready animals, birds and insects with their presets | Each one plays its presets in a scene and exports to Blender |

Open questions for the owner (answer at the start of C1): which character art comes first (your own SVG characters, or Tooner
draws them from templates)? And which comes first after the rig: the face (C6) or the motion (C3)?
