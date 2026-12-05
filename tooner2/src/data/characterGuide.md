# Tooner 2 - how to make a character SVG and rig it

A copy-ready example is `TOONER2_SAMPLE_CHARACTER.svg` (open it in your drawing program and look at its layer names). The video `TOONER2_CHARACTER_GUIDE.mp4` shows every step below in the app.

## 1. Draw it like this

- **Front view, standing straight**, arms hanging down a little away from the body, legs slightly apart (the "A pose").
- **One group (layer) per body part.** Everything inside a group moves together: put the eyes, mouth and hair inside the head
  group, the buttons inside the torso group, and so on.
- **Arms and legs** can be ONE shape each (they bend smoothly at the elbow / knee - drop them on the joint in the editor), or split into
  upper + lower pieces (each piece follows its own bone).
- **Overlap the pieces a little at the joints** (shoulder under the torso, hand over the wrist end of the arm) so no gap shows when
  they turn.
- The order of the groups in your file is the starting draw order (top of the layer list = in front). You can change it later in the
  editor (Layer order).

## 2. Name the groups like this

Names are not case sensitive. Write the side as `_l` / `_r` (or `left` / `right`), separated by `_`, `-`, `.` or a space.
**L and R are the CHARACTER's own left and right**: in a front view, `arm_r` is on YOUR left.

| Body part | Name it | Goes on bone |
|---|---|---|
| Head (with face, hair, hat inside) | `head` | Head |
| Neck | `neck` | Neck |
| Body / torso / shirt | `torso` (or `chest`, `body`) | Chest |
| Hips / pelvis / belly | `hips` (or `pelvis`, `waist`) | Hips |
| Whole arm, ONE shape (bends at the elbow) | `arm_l`, `arm_r` | Upper arm + Forearm (bends) |
| Upper arm only | `upper_arm_l`, `upper_arm_r` | Upper arm |
| Forearm only | `forearm_l`, `forearm_r` | Forearm |
| Hand | `hand_l`, `hand_r` | Hand |
| Whole leg, ONE shape (bends at the knee) | `leg_l`, `leg_r` | Thigh + Shin (bends) |
| Thigh only | `thigh_l`, `thigh_r` | Thigh |
| Shin only | `shin_l`, `shin_r` | Shin |
| Foot / shoe | `foot_l`, `foot_r` | Foot |
| Sleeve / trouser leg over a limb | `arm_l_sleeve`, `leg_r_pants` | the same as the limb (bends) |
| Tail, wing, ear, antenna, jaw | `tail`, `wing_l`, `ear_r`, `antenna_l`, `jaw` | Tail / Wing / Ear / Antenna / Jaw (animal templates) |

Anything else (`scarf`, `bag`, `belt`...) is fine: it imports as a part and you drag it onto the bone you want in the editor.

## 3. Save the SVG so the names are kept

- **Illustrator:** File > Export > Export As > SVG; in the options set **Object IDs** to **Layer Names**. (Tooner reads Illustrator's
  `arm_x5F_l` and `head_1_` style names correctly.)
- **Inkscape:** name the layers / groups in the **Layers and Objects** panel (that name is the `inkscape:label`); save as Inkscape SVG or
  Plain SVG.
- **Affinity Designer:** the layer names are exported as ids; Export > SVG.
- **Figma:** frame or group names become the ids; Export > SVG with "Include id attribute" on.
- Gradients, strokes and several shapes per group are fine. Images inside the SVG are not read (use vector shapes).

## 4. Rig it in Tooner

1. **Character** mode > **🧍 Build & rig** > **📥 Import character SVG…** and pick the file. Choose the template first if it is not a
   person (Rig selected art as: Person, Animal...).
2. The **🦴 Character Editor** opens. Every part is a **slot** at the top; nothing is attached yet.
3. **Drag each slot onto its bone** (the bone turns white when you are over it). Drop an arm on the **elbow joint ●** (or a leg on the
   knee) so it bends in one piece. Or press **Auto-attach by names** to do every correctly named part at once.
4. If the bones do not sit on your art, press **Fit skeleton** and drag the joints onto it (the art never moves).
5. Click a part to change its bone, its bending or to Detach it; drag rows in **Layer order** to put parts in front / behind.
6. Press **Done**. Reopen it any time: select the character and press **🦴 Character Editor…** at the top of Build & rig.

## 5. Rubber / elastic arms and legs

**You need only ONE shape per arm and per leg** (`arm_l`, `leg_r`...). Two shapes are not needed for bending.

- **One shape (rubber look):** draw the whole arm as one straight tube of even width with rounded ends. In the Character Editor drop
  it on the **elbow joint ●** (a leg on the **knee**). It now bends in one piece - no seam, no gap, no hard corner.
  Then set **Smoothness** (click the part, right column):
  - `0` = a tight bend close to the joint (a real elbow),
  - `0.5` = a soft bend,
  - `1` = the whole limb curves like a rubber hose (the classic 1930s cartoon arm).
  Check it right away with **🦴 Test pose** (drag the forearm) or **▶ Test motion**.
- **Two shapes (hinge look):** `upper_arm_l` + `forearm_l` are rigid pieces that turn at the elbow like a puppet; let them overlap
  at the elbow (a round end) so no gap opens. You can still tick **Bend with joints** on each piece to soften the seam.
- **Sleeves / trouser legs** over a limb: one shape named `arm_l_sleeve` / `leg_r_pants`, dropped on the same joint - it bends with
  the limb.
- **Good to know:** bones turn but keep their length for now, so a limb bends but does not stretch longer. Stretchy "noodle" limbs that
  grow to reach a target, keep an even width and curve in one arc are the planned **Limb styles: rubber hose** feature (plan item B4).
- Drawing tips for rubber limbs: an even width all along (a tapering limb looks pinched when it bends), enough length, the hand /
  foot as their own parts on top (`hand_l`, `foot_r`), the limb drawn behind the torso.
