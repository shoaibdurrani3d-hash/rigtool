# StickRig — Stick Figure Rigging & Animation for After Effects

> **New:** [Tooner Studio](tooner-studio/README.md) is the standalone Windows app (3D camera, timeline, video export), built on the same library.

A dockable After Effects panel for creating rigged stick figure characters and animating them with a pose library and premade animations, including IK/FK and rubber-hose limbs.

## Install

1. Run `npm run build`, or use the prebuilt `dist/StickRig.jsx`.
2. Copy `dist/StickRig.jsx` to:
   - **Windows:** `C:\Program Files\Adobe\Adobe After Effects <version>\Support Files\Scripts\ScriptUI Panels\`
   - **macOS:** `/Applications/Adobe After Effects <version>/Scripts/ScriptUI Panels/`
3. Restart After Effects and open it from **Window → StickRig.jsx**. It docks like any other panel.
4. Turn on **Edit → Preferences → Scripting & Expressions → Allow Scripts to Write Files and Access Network**. This is only needed for saving custom poses.

It needs AE CC 2018 or later, because it uses `createPath` in expressions. It works with both the JavaScript and Legacy ExtendScript expression engines.

## What's new in 1.4 (Stage 3: the big library)

- **665 poses** (249 hand-authored, plus 416 gesture × body combinations) and **164 animations**.
- **New pose categories:**
  - **Sports:** tennis, golf, archery, cycling, skiing, fencing, ballet, swimming, boxing, baseball…
  - **Emotions:** panic, I dunno, yay, boo-hoo, OMG, nom, strong, love, devilish…
  - **Office & Explainer:** presenting, idea, phone call, handshake, briefcase, laptop, chart…
  - **Anime & Comic:** hero landing, power-up, dramatic point, energy blast, ninja run, villain hand-over-face…
  - **Combos:** 35 front-view and 26 side-view arm gestures (with matching hand shapes and faces) on standing, walking, sitting, kneeling, floor-sitting, lunging and jumping bodies.
- **New animation categories:**
  - **Walk & Run Styles:** happy, sad, proud, angry stomp, swagger, zombie, robot, limp, moonwalk, and walk + phone/texting/wave/talk/coffee/reading…
  - **Emotion Idles:** trembling, panicking, sobbing, laughing hard, sleepy nodding, yawn, sneeze…
  - **Gestures & Talk:** presenting, phone talk, handshake, beckon, counting on fingers, shh…
  - **Sports Loops:** jump rope, dribble, jump shot, tennis, golf, batting, pitching, swim, cycling, kayak, skateboard, ski, archery, fencing, weightlifting, burpee, yoga sun salutation…
  - **Anime & Action:** power-up, energy blast, sword combo, super jump, flying kick, super flight, comic fall, ninja hand signs, teleport dash, villain laugh.
  - **Everyday Tasks:** drink, eat, scroll phone, sweep, stir, dig, knock, hammer, paint, check watch, sit down on floor, lie down, get up, put down.
- **Searchable browser with thumbnails:** type in *Search* to find any pose or animation by name, category or tag (e.g. "phone", "sad", "sit wave"). A thumbnail of the selected item shows beside the list.
- **Auto easing:** animations can carry their own easing (e.g. Robot Walk is stepped, the anime moves are snappy). *Easing → Auto* uses it.

## What's new in 1.3 (performance + saving fixes)

- **About 5× lighter rigs:** a character now has around 65–90 live expressions instead of 370.
  - Only the parts you use are built: hand and foot styles, torso, dress, cane, face and accessories.
  - Controller icons, and hand and foot colors and widths, are baked in rather than computed every frame.
  - Transition and path code goes into expressions only while those features are on.
  - Changing one of these options in the panel rebuilds just the affected layers, keeping your keys, parenting, attached faces and props.
  - If you edit them directly in Effect Controls, click *Rig → Update Rig*.
- **Saving animations records what you actually see:** IK-handle animation, loop cycles, transitions and overlap are included.
  - Recording samples at 24 fps, then keeps only the keys needed.
  - Forward travel is saved and scaled to each character.
- **Copy Work Area to another character** (*Mix* tab).

## What's new in 1.2 (Stage 2: motion engine)

- **Transitions** (*Motion* tab): Smooth, Snappy, Overshoot, Bouncy, Elastic, Anticipate, or Anticipate + Overshoot between any two keyframes.
  - **Strength** runs from low to high, and **Bounces** sets the elastic frequency.
  - The amount can be set separately for body, arms, legs and head (0 % = plain keyframes).
  - It's live, in expressions, so your keys are never changed. You can switch styles at any time, and it combines with Overlap and the frame feel settings.
  - `preview/transitions.html` shows each curve at low, mid and high strength.
- **Mix** tab:
  - **Layer** one animation onto a body part (e.g. Walk + Wave on the right arm, Run + Talk on the face), or **blend** two (e.g. Walk 70 % / Tired Walk 30 %, kept in sync).
  - **Modifiers:** energy (exaggeration), stride, arm swing, bounce, lean, head tilt and mood.
  - Apply the result, or **save it as a new animation**.
- **Sequencer:** chain clips (e.g. walk ×2 → jump → wave). They're placed back to back at the playhead, with automatic blends and continuous forward travel.
- **Save your own animations:** *Save Work Area as Animation* records the active character's keyed motion (any rig keys, IK switched to FK first) into the **Custom (Saved)** category, optionally as a seamless loop. **Export / Import Pack** shares custom poses and animations between projects or channels.
- **Path follow:** select a shape layer path or a masked layer and click *Motion → Follow Selected Path*.
  - Walk and Run with *Move forward* then travel along the path at stride-synced speed, so feet don't slide.
  - Options: auto face direction, tilt to the slope, height offset, start %, and looping.

## What's new in 1.1 (Stage 1)

- **Character manager:** the *Character* menu at the top of the panel picks which character every tool acts on, however many there are in the comp.
- **With face / without face:** "No face" creates a blank head plus a magenta **Face Anchor**. Select your own face layers and click *Look → Attach Selected as Face*. The anchor follows the head, its size and Head Turn. You can switch the built-in face on or off at any time (*Show Face*).
- **Clean controls (Duik / RubberHose style):** there are no null objects any more. Bones are invisible guide layers that show as small clickable joint circles (orange = right, blue = left, yellow = center). *Look → Controls Display* sets their size and opacity, and turns joints, bone lines and IK controls on or off.
- **Hands:** None, Dot, Cartoon Glove or Solid. Seven gestures (relaxed, open, fist, point, thumbs up, peace, grab) can be keyed per hand, with hold keys.
- **Feet:** Line, Oval Shoe, Sneaker, Boot, Bare Foot, High Heel or None.
- **Body styles:** Stick, Bean, Box and Muscular, morphing continuously (e.g. 1.5 = halfway from bean to box).
- **Line quality:** Spine, Arm and Leg Curve (each bends the limb as one smooth arc), Body Arc (bends the whole figure), Squash/Stretch, Line Detail (extra points), Wobble, and per-part width.

## Panel tabs

| Tab | What it does |
|---|---|
| **Create** | Builds a character (Man / Woman / Old Man / Child), with limb style (Stick / Rubber Hose / Half Bendy), head shape (round / rounded square / wide), dot hands, facing, size, line width and color. |
| **Poses** | 147 poses in 10 categories: standing, sitting, kneeling, lying, dynamic, martial arts, yoga, everyday, medical and expressive. Applies a key at the playhead with optional mirroring. You can save your own poses to a Custom category. |
| **Animate** | 52 animations across locomotion, idle & gestures, action & fight, everyday, and exercise & play. **Loop forever** (endless, seamless cycle) or **Insert at playhead** (time-based, with repeats and a blend-in). Also: speed, easing style, frame feel (on twos/threes), move-forward travel and face animation. |
| **Look** | Body style and morph, curves, arc, squash/stretch, line width, detail, wobble and boil. Hand and foot styles, hand gestures, face switch and face attach, and controller display. |
| **Motion** | Transition styles with strength, bounces and per-part amounts, overlap, and path follow. |
| **Mix** | Layer or blend animations, modifiers, sequencer, saving animations from the timeline, and export/import packs. |
| **Rig** | Seamless IK↔FK switching per limb, and hunch. Also key all, mirror pose, flip facing, select controls, show/hide rig layers, and delete. |
| **Props** | Chair, Stool, Table, Box, Ball, Sign and Bed, drawn in the same line style and sized to the character. Can be attached to either hand. |

## How the rig works

Each character is a set of layers named `Name | Part`:

- **`Name | CTRL`** (red ground ring, guide layer). Move, scale or rotate the whole character here. Its **Effect Controls** hold every setting: colors, head size, width and roundness, face (Head Turn, Mood, Mouth Open, Brow, Eyelids, Auto Blink), accessories (Hair, Tuft, Glasses, Mustache, Dress, Cane), IK blends and flips, Loop Cycle, Travel Speed, Overlap, Posterize FPS and Line Boil.
- **Bones** (shy guide shape layers that show as joint circles): Hips → Spine → Chest → Neck / Arms, and Hips → Legs → Feet. Poses and animations keyframe these. Click a joint and rotate it for FK.
- **IK targets** (orange = R, blue = L guide layers). Set the limb's *IK* slider on CTRL to 100, or use *Rig → To IK*, then move the target. The foot follows the IK target's rotation.
- **Art layers** (locked): paths that expressions draw through the bones. *Rubber Hose* bends limbs smoothly, from 0 (sharp stick joints) to 100 (rubber hose).

Poses are stored as joint angles. When one is applied, it's solved for each character's own proportions and **automatically grounded**, so the lowest point touches the floor. The same walk then works on the child and the old man. Walk, run and similar cycles calculate their forward travel speed from the character's own stride.

## Development

```
src/core.js    math, character presets, pose solver, tracks
src/rig.js     rig spec: every layer, parent, effect and expression as data
src/poses.js   pose library
src/anims.js   animation library
src/ae.jsx     After Effects: build rig from spec, keyframing, tools, props
src/ui.jsx     ScriptUI panel
tools/build.js bundles to dist/StickRig.jsx and checks it parses as ES3 (ExtendScript)
tools/test.js  runs the generated expressions in an AE expression mock (tools/aemock.js)
tools/e2e.js   runs ae.jsx + ui.jsx against a mock of the AE scripting DOM (tools/aedom.js), then renders the result
tools/preview.js renders pose/animation contact sheets to preview/
```

```
npm install
npm test            # build + 3,400+ rig checks + preview/rig-render.html
npm run preview     # preview/poses-man.html, preview/anims-man.html
```

`npm test` checks that the bone hierarchy matches the solver for every character, both facings and many poses. It also checks IK reaching its targets with natural elbow and knee bends, IK-off restoring FK, loop wrapping, posterize stepping, overlap delay, travel speed, grounding, and that every pose and animation key solves.
