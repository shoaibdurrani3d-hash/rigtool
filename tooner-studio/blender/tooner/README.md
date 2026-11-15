# Tooner for Blender: stage 14A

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
