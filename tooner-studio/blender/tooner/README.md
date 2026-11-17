# Tooner for Blender: stages 14A to 19

Drawn characters in Blender with limbs that go from real joints to rubber hose to elastic, a pose and animation
library that works on any character, and in-betweens you control.

## Install
Zip the `tooner` folder, then in Blender: Edit › Preferences › Add-ons › Install from Disk › pick the zip, and enable
**Tooner**. The tools are in the 3D view's sidebar (press N) › **Tooner** tab, and File › Import › Tooner character (.svg).

## Character
- **Character from SVG**: name the SVG groups `head`, `torso`, `right_arm`, `left_arm`, `right_leg`, `left_leg`, and
  `hat` / `hair` / `cap` for things that bounce on their own. Every shape comes in as a flat filled mesh with its
  exact colour, in drawing order, sized to the height you set.
- The auto rig uses the same bone names for every character (`hips`, `head`, `hat`, `upper_arm/forearm/hand .R/.L`,
  `thigh/shin/foot .R/.L`), so poses and presets work on all of them.
- **Limb style**, separately for arms and legs, and keyable: 0 is normal (a hinged elbow and knee), 0.33 soft, 0.66
  rubber hose (one smooth arc that bends the way it is drawn), 1 elastic (a longer noodle bow that stretches thin).
  Every value in between works. Under the hood: hinge bones, plus a bendy-bone "hose" rig, mixed by the style.

## Poses
- 42 built-in poses. New ones traced from your pose sheets: run (4 phases), walk (2), star jump, leap, long jump,
  hurdle jump, jump-up kick, fight stance, guard, jab, punch, high kick, side kick, sneak, low crouch, cast, blast,
  kneel cast, blown back, stumble, sit cross-legged, hug knees, kneel, sit on edge and squat.
- Built-in poses, plus **Save current pose** to your own library. Poses store where each bone points rather than
  its angles, so a pose made on one character fits any other.
- Apply with **Blend** (part way from the current pose), **Exaggerate**, **Mirror**, and only to some parts
  (body, head, hat, arms, hands, legs, feet). **Key at frame N** adds it to the timeline with the in-between below.

## In-between (how one pose turns into the next)
- **Style**: smooth, snappy (overshoot and settle), elastic (wobble), bounce, stepped (pop), linear. **Strength**
  sets how much.
- **Hold (breaks)**: the old pose waits before it moves. **Anticipation**: a small wind-up the other way first.
- **Overlap**: parts further from the body arrive later (head, arms, then forearms and hands, then the hat).
- **Per part**: e.g. the hat elastic and the hands snappy, while the body stays smooth.
- These are ordinary Blender keyframes, so you can fine-tune them in the Graph Editor.

## Animations
- Presets: wave, surprised jump, angry stomp, panic flail, shrug, and (from your pose sheets) run cycle, walk cycle,
  sneak, jump, punch combo, high kick, magic blast and knocked back, with a speed setting. Cycles loop; a key can
  `"swap"` left and right limbs (the other step) or `"mirror"` (face the other way).
- **Save keys as animation preset**: your keyed poses within the scene or preview range become a preset in your library.

## Library
- **The whole Tooner library is here**: 665 poses (standing, sitting, kneeling, lying, action, martial arts, yoga,
  sports, emotions, office, anime and all the combo sets) and 164 animations (locomotion, walk and run styles,
  idles, gestures, fights, sports loops, everyday tasks…). They were converted with Tooner's own pose solver, so they
  match the app. Hip moves are in leg lengths, so short-legged characters still sit and lie on the ground.
- **Stick-figure pictures**: every pose and animation has one (blue = left limbs, orange = right; animations are an
  onion skin of their keys). The Poses and Animations panels show them as a picture grid (12 per page) and a big
  picker, with **category** and **search** filters. Click a picture to use it; a pose is applied straight away.
  Poses and animations you save get their own picture.
- Plain JSON files, so you can copy, share and edit them:
- Built-in: `tooner/library/poses` and `tooner/library/animations`.
- Yours: Blender's user scripts folder › `tooner_library` (Animations › **Open my library folder**).

## Face kit (stage 14B)
- **Add face kit** (Face panel) puts a Grease Pencil face on the selected character's head, under the hat, as wide
  as the head and following the head bone. Every part is its own layer: ears, eye whites, irises, pupils,
  highlights, upper and lower lids, brows, nose, lips, the inside of the mouth, upper and lower teeth, tongue, the
  mouth line, and the folds around the mouth. Lines stay sharp at any size.
- **35 expressions** that really morph. Every part keeps the same points in every expression, and a Geometry Nodes
  modifier blends stored per-point offsets. Sliding from happy to bored moves each point in a straight line: the
  crescent eyes open and the lids come down half-way, with no pops. Expressions mix (rage 90 + shocked 20) and key
  with the same in-betweens as the body (snappy, elastic, bounce…).
- **On-screen controls** next to the face: joystick balls for eye direction, brows (height and angle) and mouth
  (smile and open), a slider for each eyelid, and an expression slider that morphs between any two expressions you
  pick. Drag them (G) and key them (K); they add to the panel sliders.
- **Mouth**: as a line (opening shows the inside, teeth and tongue) or as a lips shape. Lip-sync shapes: rest, A, E,
  O, U, M-B-P, F-V, L.
- **Line style**: crisp, soft, sketchy (pencil jitter that can re-roll every frame) or marker. These are
  ordinary Grease Pencil modifiers after the morph, so you can add or change your own.
- **Your library**: *Save face as expression* stores the face as it looks now, including any mix, controls or hand
  edits, as a new expression on the face and as a file. Every new face gets your saved expressions. *Save part as
  shape* and *Use shape on part* reuse a drawn shape on any face; it is resampled so every expression still morphs it.

## Line shape: smooth ↔ wavy (stage 14B.2)
- **Smooth → wavy** slider (with keys): lines go from a clean arc to a wavy, rippled line, like the reference sketch.
  **Round → zigzag** sharpens the waves; **wave height** and **wave length** size them; **ripple speed** makes the
  waves travel along the lines. Presets: smooth, wavy, zigzag, ripple and wobbly.
- It's a Geometry Nodes modifier: strokes that wave get more points, and every point moves sideways by the wave. A
  filled shape (brows, lips) waves along its long side, so it keeps its thickness. The wave is laid out across the
  face, so the mouth line, the inside of the mouth and the teeth wave together, and it fades out at the ends so the
  corners of the mouth stay put.
- How much each part waves is the `wave_w` attribute: lips, mouth and brows 1, ears 0.3, eyes 0
  (`gpwave.set_part_wave(face, "ears", 1.0)` to change it).

## Feature packs: eye and lip sheets as face styles (stage 14B.2)
- **Eyes** and **Lips** style selectors: *Default* (the face kit above) or any feature pack. The default parts stay
  on the face and come back when you switch back.
- **Load feature pack** takes an SVG, PSD, PNG, JPG… sheet with one drawing per grid cell: eyes with their brows (kept
  together), or mouths. It finds the grid (drawn lines, empty gaps, or the rows × columns you give) and traces every
  drawing into smooth Grease Pencil outlines: ink with its holes (ring eyes, eye shine), plus each colour separately
  (tears, blush, tongue, drool). Every drawing gets the same slots and point counts, so any one morphs into any
  other; parts a drawing doesn't have grow out of a neighbouring part. The pack is saved to your library
  (`face_packs/<name>/eyes.json` or `mouth.json`, plus thumbnails) and works on any face.
- **Built-in pack "Doodle"**: your 45 eyes and 45 mouths.
- **Picker and sliders**: a thumbnail grid and an **Eyes slider** / **Lips slider**. Each change keys an animated
  morph from the drawing showing to the new one over N frames (snappy, smooth, elastic, bounce, linear, or cut).
  This gives the quick expression changes from the reference videos. Turn off *Key the change* to just look.
- **Morph between any two**: A, B and A → B (keyable), plus X / Y / size to place the pack on the face.
- **Lip sync** uses the pack's mouths when the lips are a pack (the mapping is in the pack file, `"visemes"`).
- Wavy lines work on pack shapes too.

## Stage 15A
- **Default character** (Character panel): a built-in rigged character with hair front and back layers. The fringe
  sits in front of the face. Add as many as you like; each new one stands next to the last.
- **Several characters** in one scene: importing another SVG works (fixed a crash after characters or materials were
  deleted).
- **Lighter rigs**: one mesh per body part instead of one per SVG shape (Rusty: 79 objects → 7), and the bendy-limb
  helper rig is hidden. That helper was the big white boxes around the parts.
- **Hair layers**: name SVG groups `hair_back` and `hair_front`. Any group with *front* in its name goes in front of
  the face.
- **Show / hide parts**: the Character panel lists every body part (view and render toggles). The Face panel has
  *Face parts* buttons for eyes, brows, nose, ears, mouth, teeth, tongue and folds, which also cover pack parts.
- **Pack face is the default face** (*New face: Pack: Doodle*). It has blink (each eye closes to a line, brows and
  tears stay), look (the pupils move), and **Turn** besides X / Y / Size, all with key buttons. The on-screen blink
  sliders and look ball drive it.
- **More pack parts**: brows, nose, ears and hair sheets, besides eyes and lips. See `FEATURE_PACKS.md` for how to
  make your own packs.
- **Alive** (Animations panel): breathing, head drift, arm and leg sway added on top of any animation, with
  strength and speed. *Remove* takes it off.
- **Walk along a path**: *New path* puts a curve in front of the character; edit it, select it with the
  character, and *Walk along path* makes it walk (or run, sneak…) from the current frame to the end of the path,
  facing the way it goes.

## Stage 15B (fixes)
- **No more lag in Pose Mode**: the on-screen control board used to hang on the head bone, so every bone move
  rebuilt the whole face (pose update 8 ms → 1 ms). It now hangs on the character, so it still moves with the
  character but posing doesn't touch it. The pose and animation lists are also cached instead of being re-read for
  every panel redraw.
- **On-screen controls work on pack faces**: the look ball moves the pupils and the two blink lines close each eye.
  The new **Eyes bar** and **Lips bar** morph through the pack's drawings as you drag them; key them like any
  control. Their first notch (far left) is "off", which leaves the panel picker and slider in charge. Controls that
  only drive the classic face (brows, mouth box, expression slider) are hidden while a pack replaces those parts.
- Bigger, cleaner board, laid out beside the face.

## Stage 16A
- **The limb style really works now**: Arms and Legs go normal → soft → rubber hose → elastic. Before, the two
  rigs were mixed by a weight blend that Blender's armature multi-modifier doesn't honour, so limbs stayed stiff
  hinges. Now below 0.2 the hinge bones move the limb, and from 0.2 the bendy hose bones do, curving more as the
  style goes up. Only one rig deforms a limb at a time, which is lighter too. (Characters made before this update:
  use **Re-bind** once.)
- **Grease Pencil body** (Character panel › Mesh | Grease Pencil): the same SVG as Grease Pencil, one object per
  part. SVG strokes become real GP lines, fills become GP fills, holes are cut out. Same bones, weights and limb
  style. **Lines** applies crisp / soft / sketchy / marker to the whole body, and any GP modifier works on it.
  Switch back and forth any time.
- **Rig setup** (step by step, instead of one click):
  1. pick a **rig type**: Biped, Biped without hands / feet, or Body + head;
  2. **Rig setup: start** brings in the SVG with the bones placed on it but not bound, and opens **Edit bones**:
     only this character, from the front, bones on top; drag bone ends (G) and scale (S) over your drawing;
  3. for each part choose what it **Follows** (body, head, hat / hair, an arm, a leg), whatever its name;
  4. **Finish setup** binds everything. Later, **Edit bones** + **Re-bind** redo it (the Grease Pencil body too).
- A character standing away from the scene centre keeps its Grease Pencil body together (fixed).

## Stage 17A: moods, liquid fill, emotion symbols (Tooner › Mood panel)
- **One-click moods** (keyed from the current frame for *Frames*): Furious, Annoyed, Sad, Gloomy, In love, Embarrassed,
  Shocked, Confused, Dizzy, Sleepy, Idea!, Nervous, Sick, Frozen, Electric, On fire, Joy, Angel, Heartbroken,
  Frustrated. Each one is a liquid fill + symbols + the face's drawings (pack eyes / lips, or a classic expression),
  all ordinary objects and keys you can then change. *Add to what's there* stacks moods.
- **Liquid / mood fill**: colour fills the head, clipped to its outline.
  - Where from: *from a side* at any **Angle**, *from a point* (**Origin**), or *from the edges*.
  - The front's shape: flat, wave, bumps, zigzag, drips, blobby — **Shape A**, **Shape B** and **Morph A → B**, with
    **Amplitude**, **Frequency** and **Wobble** (moving over time).
  - **Level** 0..1, keyed with **Fill / Drain** using the in-between styles (snappy, elastic, bounce, smooth…).
  - **Particles** inside, any mix of bubble, star, heart, sparkle, drop, square, ring, flower, dot, note, skull, bolt:
    amount, size, speed (negative = sinking), spin, sway.
  - **Colours**: liquid (solid or gradient), surface line, particles. *Key shape + colours* keys everything, so
    different keys later morph one look into another (direction, shape and colour together).
  - Presets: Rage, Gloom, Love, Sick, Freeze, Embarrassed, Electric, Joy. Several fills can sit on one face.
- **Emotion symbols** (30 built in): anger vein, # vein, sweat drop(s), tears, sparkles, ZZZ, ?, !, !!, ?!, hearts,
  broken heart, light bulb, dizzy stars, spiral, scribble, steam, shock lines, emphasis ticks, gloom lines, blush,
  music notes, bolts, dots, burst, rain cloud, fire aura, halo, slime drips.
  - Every symbol is an SVG; each `<g id>` group is a **part** (its own Grease Pencil layer, turning about its centre).
  - **Single** animations move the whole symbol: pop, bounce in, float, pulse, wiggle, spin, shake, fade, drip.
  - **Multipart** animations move part after part with a **Delay**: stagger pop, rise in sequence, radiate, drip in
    sequence, twinkle, orbit, flicker, pulse in sequence, split.
  - Place: top right / left, above, forehead, cheeks, eyes, around (behind the head), halo. Strength and length.
  - **My symbols folder**: drop your own SVGs there; name the groups to choose the parts.

## Stage 17B: your fixes + objects in hand (14C)
The sidebar is now in separate tabs: **Tooner Rig** (character, bones), **Tooner Pose** (poses, in-between),
**Tooner Anim** (animations, objects in hand), **Tooner Face** (expressions, lines, feature packs, library — each a
fold-out panel) and **Tooner Mood**.

**Face sliders**
- The eye and lip bars move both ways from the drawing the panel is showing, without limits (they wrap round the
  pack): *Bar speed* is how many drawings one full bar length goes through, *Morph zone* how much of the way between
  two drawings is the morph (the rest holds a clean drawing, no in-between distortion). Back at 0 the panel's
  choice comes back, so the sidebar sliders and expressions keep working after you use the bars.
- Every on-screen control moves without a limit; **Control multiplier** (`ctl_gain`) scales them all. Feature
  sliders take any value (soft range ±1).
- **Blinks**: single or **double blink**, or **Auto blink** over a range (*every* N frames, a chance of doubles).

**Add my drawing to a pack** (Tooner Face › Feature packs): select a Grease Pencil drawing (or pick a PNG / SVG) and
it becomes a new eye / mouth / brow / ear / hair item of that pack: traced, matched to the pack's parts (eye white,
iris, pupil, lids…), saved in your library with a thumbnail and selected. New eyes blink and look like the others.

**Stretchy · wobbly in-betweens** (Tooner Pose › In-between): *Stretch* squashes and stretches the moving parts
mid-move and on landing, *Wobble* adds a decaying jelly shake after each move. Used by poses and animations.

**Hair** always rides on the head (no separate hat bone for hair), so it stays on the head in every pose.

**Your own bones — any animal** (Tooner Rig › Bones)
- Add bones in **Edit bones**, then **Re-bind**: a part named like a bone (or bone chain) follows it automatically.
- Each part's **Follows** can now also be **One bone** (pick any bone), **Bone chain (smooth)** (bends along
  `name.01, name.02…`) or **Nearest bones (smooth)** (soft bodies, blobs, jellyfish).
- **Add selected as parts**: meshes you modelled or imported become parts of the character.
- **Bone chain for part**: a chain of N bones along the selected part (tail, tentacle, fin, snake body, ear…),
  from the body end to the tip, bound smoothly.
- **Skeleton templates**: Fish, Octopus, Snake, Quadruped, Bird, Any — chains for every part named tail, fin,
  tentacle, wing, ear, body…
- **Swim / wave**: a wave travelling down every chain (swing, cycle, delay), endless, on top of other animation.
- The Grease Pencil body uses the same rules.

**Liquid fill 2.0** (Tooner Mood)
- Drawn flat: no see-through lines or stripes.
- **Gradient** that follows the liquid's shape (colour bands from the surface colour to the deep colour,
  *Gradient depth*), on / off.
- **Outside shape**: *Rough edge* and *Bump size* (noise), *Soft edge* (smooth), *Clip to head* on / off.
- **Particles**: *Shine* highlight, **Scene lights** toggle (the fill and its particles take the scene's lights),
  **Particle from picture** (a PNG / JPG / SVG traced into a particle with its colour — bubbles, coins, leaves…),
  **Use these particles** remakes them from the list and count, keeping every setting and key.
- Colour pickers for liquid, deep, line and particles.

**Objects in hand** (Tooner Anim › Objects in hand) — pick any object, then from the current frame:
- **Pick up**: the character crouches (feet planted, knees out) and leans if needed, the nearest hand reaches it,
  grabs it and brings it up to the carry pose.
- **Hold** (from now), **Drop** (falls with real gravity, bounces, rests), **Put at cursor** (places it, e.g. on a
  table), **Throw at cursor** (wind-up, snap, follow-through; it flies an arc, spins, lands and bounces).
- **Throw (they catch)** to another character, who reaches out and catches it; **Pass** hand to hand.
- Arms are keyed like any pose (limb styles still work); the object is baked to keys frame by frame — after you
  change the animation, **Bake again**. Script use: `tooner.hold.pick / hold / throw / pass_to / drop / put`.

## Stage 18: rig 2.0, quad-grid parts, effects, lip sync, head turn, picture masks
**Rig 2.0** (Tooner Rig › Joints · IK / FK) — built like the Tooner app's rig:
- `root → pelvis → (spine "hips" → head, arms) + (legs)`: the pelvis carries the legs, the spine bends the body
  without swinging the legs (no more legs hanging off the upper body).
- **IK / FK on every limb and the spine + head**: a slider each (0 FK … 1 IK, keyable, blendable). IK controls
  `hand_ik`, `foot_ik`, `head_ik` and poles `elbow_pole`, `knee_pole` (which way the joint bends).
  **→ IK / → FK** switch keeping the pose; **Pin** = IK + keyed where it is (the foot stays planted while the body
  moves). Move the pelvis down with the legs on IK: a crouch, feet on the ground.
- Every joint has a **round handle you can click** in pose mode (squares = IK controls, diamonds = poles), bones
  show as real joints in edit mode, and a list of buttons selects any joint.
- **Joint locks** (a locked joint does not turn, by hand or by IK — the limb swings in one piece) and **natural
  limits** (no over-turned elbows, knees, wrists, ankles, neck).
- Poses, animations and objects-in-hand all work with IK on (their controls follow, keyed).
- **Animation layers** (Tooner Anim › Animations › *As a layer*): an animation in its own strip — Replace / Add /
  Combine, influence slider, blend in / out, mute, remove; your own keys still add on top.

**Body parts as quad grids** (Tooner Rig › Body parts): every part, from an SVG or the default character, is one
mesh of rectangles — rows along the bones for arms and legs (shoulder → elbow → hand, hip → knee → foot), top to
bottom for the body, head and hair — each row as wide as the drawing there, the drawing on it as a picture. **X**
(across) and **Y** (along) per part. **2D plane** (no depth), **Box** (thickness, plain-coloured sides and back) or
**Tube** (round limbs, oval body); the rig, poses and animations work the same on all three. Re-bind keeps them.

**Effects** (Tooner Anim › Effects): **Wobble**, **Stretch**, **Shake** (position / size / both) on any bone or face
part, from a frame for some frames, fading out (Settle) — every slider live; several can overlap; they never touch
your keys. **Presets**: save a character's effects, add them anywhere (Jelly landing, Cold shiver, Rage tremble,
Boing, Wiggle built in). Wobble / stretch are no longer in the in-between settings.

**Lip sync** (Tooner Face › Lip sync): load a PSD / SVG / image mouth sheet — named layers / groups are matched to
the sounds; mouth slider + bar; sound buttons key the mouth at the frame; give any drawing to a sound; a PSD template
with a layer per sound. Rules: FEATURE_PACKS.md, section 6.

**Head turn (2D)** (Tooner Face › Head turn): one keyable slider; nose, eyes, mouth, brows, hair slide across the
head by their own depth (the ears the other way) and narrow as the head turns; the feature list switches parts in /
out and sets each one's depth.

**Liquid fill mask from a picture / video / sprite** (Tooner Mood): the fill shows only inside the picture's shape
(its see-through parts, or its background keyed out: black / white / corner colour), frame by frame for videos,
sprite sheets and image sequences, looping; the picture can play too (behind or in front of the head). Size and
position sliders.

**Keys**: every **Key** button also switches **Auto Keying** on; with it on, poses, expressions, feature-pack
drawings, sounds and wave presets key themselves at the current frame. Line shape: **Key these** keys the sliders as
you set them (it used to re-apply the preset), plus a **Direction** slider (across ↔ along the line).

## Stage 19: Bob, the reference skeleton, hands & feet drawings, clean 3D and Grease Pencil bodies
**Bob is the default character** (the only built-in one). The skeleton follows the reference:
`root → pelvis → hips (lower spine) → chest → neck → head`, collar bones `shoulder.R / .L` from the neck out to the
shoulders, then `upper_arm → forearm → hand`; legs `thigh → shin → foot` from the pelvis. Joints are found on any
drawing: arms and legs by the words in their names (arm, hand, leg, foot …) and their **side by where they are
drawn** (the picture's left is the character's right) — so parts named "leg" / "leg1", or named left / right from
the viewer's side, rig and pose correctly; the neck sits on the shoulder line, the hip between the legs' tops.
Poses, animations, IK / FK, objects in hand and effects work on Bob, on new characters and on imported ones.

**Hands & feet drawings** (Tooner Rig › Hands & feet) — optional on any character:
- **Add hands & feet**: a drawing at each wrist and ankle, from a sheet (built in: *Cartoon* — 16 hands: Relaxed,
  Open, Fist, Point, Thumbs up, Peace, Grab, Rock on, OK, Claw, Wave, Call me, Finger gun, Pinch, Stop, Three; 11
  feet: Oval shoe, Sneaker, Boot, Bare foot, High heel, Sandal, Clown shoe, Slipper, Elf shoe, Cowboy boot, Flipper).
- Click a drawing to switch (it morphs from the one before; keyed with Auto Keying on). **Follow wrist / foot** (turns
  with it, or stays upright), **Face camera**, **Size**, **Turn**, show / hide per piece; the right side is the left
  one mirrored.
- **Load hands / feet sheet**: your own SVG / PSD / image, one drawing per equal cell — hands: the wrist at the top
  middle of the cell, fingers down, thumb to the right; feet: the ankle at the left middle, toes to the right.

**3D box parts**: the sides now follow the drawing's own outline (exact silhouette, clean quads) with a plain-coloured
back — no more slabs the size of the grid. **Round line ends**: lines with round caps / joins in the SVG (Bob's arms
and legs) keep them.

**Grease Pencil body**: 2D stroke order (no shading flicker when the camera moves); every part is a closed shape with
an outline — lines (arms, legs) become closed shapes around the line, nearly-closed paths are closed, doubled end
points removed.

## Stage 20A: toon lighting on 2D characters (Tooner Light tab)
Real Blender lights (sun, point, spot, area, any colour) now light the drawn parts like a cartoon, in **Eevee**.
Each part gets a **puffed surface** baked from its own outline (a round profile across it: a head shades like a
ball, an arm like a tube, a body like a pillow), so light from the left puts the right edge of each part in shadow —
in a band, not a gradient. Parts **cast shadows** onto the 3D world (ground, walls, boxes) and receive them.

**Tooner Light › Toon lighting** (select a character):
- **Light this character**: turns it on (a *Soft* look, plus a key sun if the scene has no lights). Off by default:
  until then a character looks exactly as drawn.
- **Looks**: *Flat* (as drawn), *Soft*, *Cel* (hard band + highlight + rim), *Sunset*, *Night*, *Silhouette* (a dark
  figure with a bright rim, for back-lit night scenes), *Neon*. A look sets the character's settings, a key sun and
  a rim lamp behind (collection *Tooner Lights*) and the world colour. With **Auto key** on, the look is keyed at
  this frame — so the light can change over time (sunset at 1, night at 90 …); **Key the light** keys it by hand
  (settings, lamps and world colour).
- **Toon**: 0 = as drawn … 1 = fully lit (keyable, per character).
- **Shadow**: *Band* (where light turns to shadow), *Soft* (0 = hard cel line), *Colour* (multiplies the drawing —
  a cool purple reads better than grey).
- **Highlight**: amount and band (a brighter band where the light hits straight on; ink lines stay ink).
- **Rim**: amount, width, *Angle* (in the picture: 0 = from the right, 90 = from above, follows the camera) and
  colour.
- **Ambient**: tints everything. **GP tint**: the face, hands & feet drawings and Grease Pencil bodies blend toward
  a colour (full in *Silhouette*).
- **No light on selected**: those parts keep their drawn colours (glowing eyes, fire, a lamp); **Lit** undoes it.
- **Add a shadow ground**: a plain floor that shows the shadows.

Every setting is a property on the character's rig (`toon_*`), keyable like any other. Each character has its own
shader (*Tooner Toon <name>*), so two characters can be lit differently in the same scene. Works on Bob, new and
imported characters, in 2D, box and tube parts (box sides are lit by their own direction). The shading needs
Eevee (Material Preview / Rendered view): Cycles has no Shader-to-RGB, so render toon-lit shots in Eevee (or set
Toon to 0 for Cycles).

## Stage 20B: atmosphere — fog, light shafts, glow, flicker, grading, moods (Tooner Light › Atmosphere · moods)
**Moods**: one click for a whole look — the characters' toon light (20A) + fog + glow + colour grade, with extra
lights where the mood needs them:
*Clean* · *Clear day* · *Golden hour* (warm low sun, warm haze) · *Misty morning* (ground mist, soft) · *Moonlit
night* (cool, a moon shaft through the haze) · *Haunted* (green mist, the key light flickers, dark corners) ·
*Campfire* (a warm flickering fire light by the character) · *Neon city* (pink / cyan, strong glow). With **Auto key**
on, a mood is keyed at the frame (a day can turn into night); **Key** keys the atmosphere by hand.

- **Fog**: a volume box around the set (*Tooner Fog*). *Density*, *colour*, *Height* (low = mist on the ground, high
  = a haze everywhere), *Glow* (how much light glows through it: halos round lamps, beams from spot lights).
  **Light shaft**: a spot light from above / behind the character whose beam shows in the fog. **Fire light**: a warm
  flickering lamp low by the character.
- **Glow (bloom)**: anything brighter than the *Threshold* glows (*Amount*, *Size*). **Selected parts glow**: a part
  becomes brighter than white and unshaded — glowing eyes, a lamp, fire — and the bloom catches it.
- **Flicker**: select any light → *Flicker* (amount, speed); *Stop* takes it away. Fire, candles, a broken neon tube.
- **Grade** (the compositor, *Tooner Grade*): *Exposure*, *Contrast*, *Saturation*, a tint for the light parts
  (*Lights*) and for the dark parts (*Shadows*), *Vignette*.
- **Clear**: no fog, no grade (the toon light stays).

Every setting is a scene property (`atm_*`), keyable. Fog and shafts need Eevee; the grade and glow run in the
compositor (on in the render, and in the viewport with the compositor preview).

## Stage 20C: Grease Pencil depth (side views)
**Lines are real Grease Pencil strokes again**: parts drawn as lines (arms, legs, ears …) stay round strokes with
their own width, like strokes you draw yourself, so they keep their thickness when the view turns (stage 19 had
turned them into flat filled outlines). Filled parts keep their outline stroke.

Every Grease Pencil part also has real depth, on Bob, new characters and imported ones (made automatically when the
Grease Pencil look is built). **Tooner Rig › Character › Depth (side views)**, shown in the Grease Pencil look:
- **Thickness** (off by default): extra slab thickness for filled parts (stacked copies of the drawing, so they read
  as solid from the side; from the front nothing changes).
- **Spacing**: the gap between parts front to back. Parts follow the drawing's order: a part sits in front of the
  parts drawn before it that it can cover — arms and legs in front of everything they could cross, the head in
  front of the body, front hair in front of the face, back hair behind the head.
- **2D order / 3D location**: the stroke order for every Grease Pencil part of the character (face, hands and feet
  too). 2D is the default (no flicker when the camera moves).
The face sits on the head's front and the hands & feet drawings on their limb's front; in the mesh look they go
back to where they were.

### Depth & facing section (Tooner Rig › Depth & facing — no flat parts)
One place for every option that keeps a 2D character from looking flat when the camera turns:
- **Whole character — Face camera** (0..1, keyable, key button): the character turns about its up axis to face the
  camera, in both looks; at 1 it never goes edge-on (great for orbiting or tracking shots).
- **Thickness / Spacing / Lines / 2D–3D order** (Grease Pencil look): slab depth for every part, the gap between
  parts, the width of every line (wider lines keep their width at any angle), stroke order.
- **Overall depth** (×1 by default) scales every part's own **Depth** (0.3 of its narrow side by default) — every
  part has depth out of the box, in both looks.
- **Mesh look**: Depth on a part rebuilds it as a box (walls along the drawing's outline); the refresh button applies a
  new Depth amount; All on / All off for every part at once.
- **Face**: a row for each feature — Eyes, Brows, Mouth / lips, Nose, Ears, Hair — with its own Depth on/off + amount
  and Line on/off + width (in both looks; packs you switch to join their feature's row).
- **Parts**: every part listed — body parts, the **face (all its features: eyes, mouth, brows …)**, the hands & feet
  drawings — each with **Depth** on/off and its own ×, **Line** on/off and its own ×, and for the face and the hands &
  feet a **camera** toggle that turns just that part to face the camera. **All on / All off** for the lot.
