# StickRig — Stick Figure Rigging & Animation for After Effects

A dockable After Effects panel for creating rigged stick figure characters and animating them with a pose library and premade animations, including IK/FK and rubber-hose limbs.

## Install

1. Run `npm run build`, or use the prebuilt `dist/StickRig.jsx`.
2. Copy `dist/StickRig.jsx` to:
   - **Windows:** `C:\Program Files\Adobe\Adobe After Effects <version>\Support Files\Scripts\ScriptUI Panels\`
   - **macOS:** `/Applications/Adobe After Effects <version>/Scripts/ScriptUI Panels/`
3. Restart After Effects and open it from **Window → StickRig.jsx**. It docks like any other panel.
4. Turn on **Edit → Preferences → Scripting & Expressions → Allow Scripts to Write Files and Access Network**. This is only needed for saving custom poses.

It needs AE CC 2018 or later, because it uses `createPath` in expressions. It works with both the JavaScript and Legacy ExtendScript expression engines.

## Panel tabs

| Tab | What it does |
|---|---|
| **Create** | Builds a character (Man / Woman / Old Man / Child), with limb style (Stick / Rubber Hose / Half Bendy), head shape (round / rounded square / wide), dot hands, facing, size, line width and color. |
| **Poses** | 147 poses in 10 categories: standing, sitting, kneeling, lying, dynamic, martial arts, yoga, everyday, medical and expressive. Applies a key at the playhead with optional mirroring. You can save your own poses to a Custom category. |
| **Animate** | 52 animations across locomotion, idle & gestures, action & fight, everyday, and exercise & play. **Loop forever** (endless, seamless cycle) or **Insert at playhead** (time-based, with repeats and a blend-in). Also: speed, easing style, frame feel (on twos/threes), move-forward travel and face animation. |
| **Rig** | Seamless IK↔FK switching per limb, plus style sliders: rubber hose, line width, overlap/follow-through, line boil, head size and hunch. Also key all, mirror pose, flip facing, select controls, show/hide rig, and delete. |
| **Props** | Chair, Stool, Table, Box, Ball, Sign and Bed, drawn in the same line style and sized to the character. Can be attached to either hand. |

## How the rig works

Each character is a set of layers named `Name | Part`:

- **`Name | CTRL`** (red ground ring, guide layer). Move, scale or rotate the whole character here. Its **Effect Controls** hold every setting: colors, head size, width and roundness, face (Head Turn, Mood, Mouth Open, Brow, Eyelids, Auto Blink), accessories (Hair, Tuft, Glasses, Mustache, Dress, Cane), IK blends and flips, Loop Cycle, Travel Speed, Overlap, Posterize FPS and Line Boil.
- **Bones** (shy nulls): Hips → Spine → Chest → Neck / Arms, and Hips → Legs → Feet. Poses and animations keyframe these.
- **IK targets** (orange = R, blue = L guide layers). Set the limb's *IK* slider on CTRL to 100, or use *Rig → To IK*, then move the target. The foot follows the IK target's rotation.
- **Art layers** (locked): paths that expressions draw through the bones. *Rubber Hose* bends limbs smoothly, from 0 (sharp stick joints) to 100 (rubber hose).

Poses are stored as joint angles. When one is applied, it's solved for each character's own proportions and **automatically grounded**, so the lowest point touches the floor. The same walk then works on the child and the old man. Walk, run and similar cycles calculate their forward travel speed from the character's own stride.

## Development

```
src/core.js    math, character presets, pose solver, rig spec (layers + expressions as data)
src/poses.js   pose library
src/anims.js   animation library
src/ae.jsx     After Effects: build rig from spec, keyframing, tools, props
src/ui.jsx     ScriptUI panel
tools/build.js bundles to dist/StickRig.jsx and checks it parses as ES3 (ExtendScript)
tools/test.js  runs the generated expressions in an AE expression mock (tools/aemock.js)
tools/preview.js renders pose/animation contact sheets to preview/
```

```
npm install
npm test            # build + 3,400+ rig checks + preview/rig-render.html
npm run preview     # preview/poses-man.html, preview/anims-man.html
```

`npm test` checks that the bone hierarchy matches the solver for every character, both facings and many poses. It also checks IK reaching its targets with natural elbow and knee bends, IK-off restoring FK, loop wrapping, posterize stepping, overlap delay, travel speed, grounding, and that every pose and animation key solves.
