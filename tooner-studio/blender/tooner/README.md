# Tooner for Blender: stages 14A and 14B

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
- Presets: wave, surprised jump, angry stomp, panic flail and shrug, with a speed setting.
- **Save keys as animation preset**: your keyed poses within the scene or preview range become a preset in your library.

## Library
Plain JSON files, so you can copy, share and edit them:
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
- **Line style**: crisp, soft, rough (the noise can re-roll every frame like hand-drawn lines) or marker. These are
  ordinary Grease Pencil modifiers after the morph, so you can add or change your own.
- **Your library**: *Save face as expression* stores the face as it looks now, including any mix, controls or hand
  edits, as a new expression on the face and as a file. Every new face gets your saved expressions. *Save part as
  shape* and *Use shape on part* reuse a drawn shape on any face; it is resampled so every expression still morphs it.
