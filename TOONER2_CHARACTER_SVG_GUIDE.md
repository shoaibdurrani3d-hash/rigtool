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

The **🦴 Character Editor** goes step by step. The steps are at the top: the current one is blue, done ones get a ✓, click one to go back.

1. **Import** - **Character** mode > **🧍 Build & rig** > **＋ New character…** > **Choose SVG file…** (or drop the file on the card).
   Every part is listed: "✓ named" parts can attach by their names, "? unnamed" ones you drag onto a bone in step 3.
2. **Skeleton** - pick a card: Person, Animal (4 legs), Bird, Insect, Snake / fish or Draw my own. **Auto-fit to the parts' shapes**
   (Person) moves the joints onto your arms, legs, body and head. ✥ drag any joint that is off (the art never moves), ➕ add bones,
   🗑 delete bones.
3. **Attach parts** - every part is a **slot** at the top: drag it onto its bone (the bone turns white). Drop an arm on the
   **elbow joint ●** (or a leg on the knee) so it bends in one piece. **Auto-attach by names** does every named part; **Attach the
   rest** puts the others on their nearest bone. Drag a box on empty space (or Ctrl+click) to select several parts and attach them
   together, rigid or bending. **Test pose** / **Test motion** check it live; drag rows in **Layer order** for front / behind.
4. **IK / FK** - click a bone for its settings: name, role, side, FK / IK, bend direction, limits, lock. Drag a box for several bones.
   **Bend & mesh** (step 5) sets how arms and legs bend - see section 5.
5. **360 views** (step 6) - click a dot on the right to look from that side (Side L … Front … Side R, Up / Level / Down; ⟲ Back half
   for the back). Drag a part = move it in THAT view only (an arm a bit behind the body in ¾, the head lower seen from above); its
   card has Scale, Turn, Hide here and Reset. Views you did not set blend from their neighbours, the left side uses the right side
   mirrored (⇋ Mirror, → Copy to neighbours). The dashed outline is the front view. "Drawing in this view" gives a part its own
   drawing for a view (a profile nose, the back of the head) and opens the 🎨 Views studio.
6. Press **Done**. Reopen it any time: select the character and press **🦴 Character Editor…** at the top of Build & rig, or
   double-click the character. To turn the character, use the dot widget in **⬚ Object › Turn** (or the same widget next to the
   character on the canvas): click a dot or drag between dots; ◆ keys it at the playhead.

## 5. Rubber / elastic arms and legs

**You need only ONE shape per arm and per leg** (`arm_l`, `leg_r`...). Two shapes are not needed for bending.

- **One shape (rubber look):** draw the whole arm as one straight tube of even width with rounded ends. In the Character Editor drop
  it on the **elbow joint ●** (a leg on the **knee**). It now bends in one piece - no seam, no gap, no hard corner, and it keeps its
  width through the bend (no pinched elbow). Then set the bend in step **⑤ Bend & mesh** (click the part in the row on top):
  - **Bend shape:** `Elbow` = a short, tight bend (a real elbow), `Round` = a round bend (the default), `Rubber` = the whole limb
    curves like a rubber hose (the classic 1930s cartoon arm).
  - **Bend zone:** the two yellow bars on the part show where the bend starts and ends - drag them along the bone (or use Above joint /
    Below joint). Outside the bars the part is rigid. **Smoothness** = how round the curve is; **Keep thickness** below 100 % lets the
    inside of a very sharp bend squash instead of folding over.
  - **Mesh points:** rows in the bend (more = smoother), rows elsewhere (few are enough), columns across; tick "Show the mesh on the
    canvas too" to see it while you pose. **Copy to every bending part** gives every arm / leg the same settings.
  Check it right away with **Test bend** (the slider on top) or **▶ Wave**; in step ③, **🦴 Test pose** or **▶ Test motion**.
- **Two shapes (hinge look):** `upper_arm_l` + `forearm_l` are rigid pieces that turn at the elbow like a puppet; let them overlap
  at the elbow (a round end) so no gap opens. You can still tick **Bend with joints** on each piece to soften the seam.
- **Sleeves / trouser legs** over a limb: one shape named `arm_l_sleeve` / `leg_r_pants`, dropped on the same joint - it bends with
  the limb.
- **Good to know:** bones turn but keep their length for now, so a limb bends but does not stretch longer. Stretchy "noodle" limbs that
  grow to reach a target, keep an even width and curve in one arc are the planned **Limb styles: rubber hose** feature (plan item B4).
- Drawing tips for rubber limbs: an even width all along (a tapering limb looks pinched when it bends), enough length, the hand /
  foot as their own parts on top (`hand_l`, `foot_r`), the limb drawn behind the torso.

## 6. 3D Motion → 2D (walk, run, turn from any angle)

Any motion of the library, or a BVH motion file, plays on the 2D character as if a camera filmed it from an angle you choose.
Everything happens on the main canvas, with the normal timeline: a small **3D widget** floats on the canvas and the settings
are in the right sidebar.

1. **Pose** mode > **Library** card > **🎥 3D motion…** (or right-click a motion in the list). Select several characters first to
   give them all the same motion and settings. The widget appears on the canvas (drag it by ⠿, fold it, ✕ closes it) and the
   sidebar shows six tabs: **Motions, Pose, Projection, Motion, Body, Camera**.
2. **Motions** tab: pick a motion (search, category chips). **Mine** keeps your imported files; **📂 Import BVH / FBX motion…**
   reads a BVH file (Mixamo, CMU, Truebones, Blender, Cascadeur): its joints are found by their names. FBX comes next.
   It plays live on the canvas from the playhead - nothing is saved yet. **✓ Add to timeline** writes its keys (one Undo
   removes them all); **Cancel** (or Esc) keeps nothing.
3. **Bands on the timeline**: each added motion is a green band on the character's row. Click a band (or its line under
   **Bands** in the Motions tab) to change it: its settings come back, **✓ Apply changes** remakes it, **Remove 3D motion**
   takes the band and its keys away. Add the next motion with the playhead after the first one to chain them (walk → run → jump).
4. **Projection** tab: drag the 🎥 round the ring (the dial, or the camera ring in the widget), type the angle or click a chip:
   Front 0, ¾ R 45, Side R 90, ¾ back 135, Back 180, Side L -90. The character's 360 views (step 6) switch by themselves.
   **◆** next to the angle keys the **3D camera** at the playhead: with two or more keys the camera moves during the motion
   (the timeline shows a **3D camera (projection)** row; ◆ again removes the key). **Turn with the motion**: a turning 3D body
   turns the 2D character too. **Lock to hip**: follow every turn of the hips exactly.
5. **Motion** tab: ground offset (lower = crouched), foot contact (planted feet never slide), hand contact, root motion (moves
   across or in place), flip body, speed, loops, blend in. **Body** tab: how much neck / torso / hip motion to take, **Enable
   Z axis** (toward the camera = bigger), foot rotation, back character. **Camera** tab: camera tracking (the scene camera
   follows: X only or X + Y, smooth, lead) - with Side L -90 it is a side-scroller.
6. **Pose** tab - make your own poses: drag a joint in the widget. **IK** = a hand / foot pulls its arm / leg, **FK** = the
   bone under the joint turns. Drag the empty space (or ⟳) to orbit and pose from any side; ⌂ goes back to the start view.
   Auto-key keys it at the playhead. **Copy pose / Paste pose** carries a pose to another frame or character, and the Pose
   mode cards (pose library, mirror, key) are there too.
7. **Motion record** (Pose tab): set the speed (0.25× / 0.5× / 1×), press **● Record** - the timeline plays from the playhead.
   Drag a bone, a hand or a foot (on the canvas or in the widget) and it is keyed on every frame while you hold it; let go and
   drag another one on the next pass (**Loop the range**). **Reduce keys** (60 % by default) keeps the fewest keys that stay
   within about a degree; 0 % keeps every frame. **■ Stop** or Esc ends it. Each pass is one Undo.
