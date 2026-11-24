# Designing a character for clean videos in Tooner Studio

This is what to change in your character art (SVG) so it rigs, moves, collides and renders cleanly in 3D sets.
Each point says what goes wrong without it.

## 1. Size: tell the scene how tall the character is

- In a story, give the height in metres on the cast line:
  `Rusty = assets/rusty_rig.svg (kit kiwi) | height: 1.3m | joints: bouncy 0.9`
  Head to toe, hat or helmet included. Without it, a character in a 3D set is **1.25 m**.
- Pick it against the props: a door is about 2 m tall, a window opening 1–2 m, a table 0.75 m, a trampoline mat
  0.8 m off the ground. A character taller than the opening it should go through *will* look wrong, and can't fit.
- In the editor: Rig panel › Scale. 1 m = the project's *units* (Project settings: usually 180 or 250 px).

## 2. One group per body part, named for its bone

Name the SVG groups (any of these spellings work): `head`, `torso`, `upper_arm_R` / `lower_arm_R` / `hand_R`, the
same with `_L`, `upper_leg_R` / `lower_leg_R` / `foot_R`, the same with `_L`. Hats, helmets, hair, glasses: put
them **inside the head group** (or name them `hat`, `helmet`, `hair`) so they turn with the head and the camera
frames them.

- Two ways to draw limbs, both fine:
  - **one piece per limb** (`arm_R`, `leg_L` — like Rusty): it bends as a rubber-hose curve (Rig panel › Bend);
    smooth and cartoony, no visible elbow;
  - **two pieces** (`upper_arm_R` + `lower_arm_R` + `hand_R`): hard elbows and knees, like a cut-out puppet.
- Hands and feet as **their own groups** (`hand_R`, `foot_L`) so they turn at the wrist / ankle and can be swapped
  for hand / foot poses.
- Physics makes **every part collide** when a character goes limp (head, torso, upper and lower arms and legs);
  the art follows those bones either way.
- Draw the arms and legs **straight and relaxed** (arms slightly away from the body, legs straight down).
  Bent art turns into bent bones, and elbows / knees then fold the wrong way.

## 3. Joints where they really bend

The pivots come from where parts overlap: shoulder at the top of the upper arm, elbow where upper and lower arm meet,
and so on. Give each joint a little overlap (a round end, like a cut-out puppet) so nothing gaps when it bends:

- upper and lower arm overlap 5–10 % of their length at the elbow;
- the head overlaps the neck / torso top;
- the legs overlap the bottom of the torso.

## 4. Feet: draw them pointing the same way the character faces

In a **side view**, both toes point the same way (forward). In a **front view**, draw the feet as seen from the
front (short, toes down) or both slightly outward — not one pointing left and one right. Keep the **sole flat at the
bottom**: the lowest point of the feet is where the character stands; anything lower (a shadow, a line under the
feet) lifts it off the ground.

## 5. Outlines and edges

- Close every outline (no open paths around a filled shape) and keep strokes **4 art units or thicker** so they
  survive scaling down for wide shots.
- **No white or light stroke around the whole silhouette**, no outer glow, no semi-transparent outline. In 3D the
  character is a cut-out standing in the world: a light rim reads as a white border around it. A dark outline (like
  Rusty's) is ideal.
- Avoid very thin details far outside the body (a long antenna, a floating sparkle): they make the card big and can
  get clipped in close-ups. Make them separate objects attached to a joint instead.

## 6. Views: draw more than one to look good from every angle

A character drawn only from the **front** is a flat cut-out: from the side it is edge-on (thin as paper) and from
behind it shows the front art mirrored. For shots that orbit or go around a character, add views:

- **Front + side** (minimum for a character that turns and runs), drawn at the same size with the same part names;
- **¾ and back** for camera orbits and characters walking away.

Rig panel › Views: add each drawing as a view; the right one is picked from where the camera is. Or set the rig to
**3D turn** (Rig panel › 3D turn) so the body narrows and limbs layer correctly as it turns.

## 7. The face

Use the face kit on the head (the `(kit kiwi)` in the cast line) rather than drawing eyes / mouth into the head art:
expressions, blinks, lip sync and the quick expression pops of the reference videos all work on the kit. Leave the
head shape plain where the face goes.

## 8. Physics set-up that looks right

- **Dives through windows**: give the character a tucked collider while it dives (Physics › Collider size,
  e.g. 0.5 × 1.0 × 0.5 m for a 1.3 m character) and make the opening wider than that.
- **Trampolines**: Soft body modifier on the trampoline. Stiffness 0.4–0.6 for a deep dip and a high throw; damping
  0.05–0.15 so it settles after 2–3 bounces. Rebound over 1 on a Bouncy modifier gives the first bounce a boost and
  fades after that.
- **Glass**: Breakable, strength 1.5–3 m/s, 10–25 pieces, and a zone so the frame stays.
- Bake with **Jolt** (default). Raise substeps (240) if something fast passes through something thin.

## Quick checklist

- [ ] `height:` set (or rig scale) to a real size, smaller than the doors / windows it uses
- [ ] parts grouped and named per bone, hats / hair inside the head group
- [ ] limbs drawn straight and relaxed, joints overlapping
- [ ] feet pointing the facing direction, soles flat at the bottom
- [ ] dark closed outlines, no white rim or glow
- [ ] front + side views (¾ and back for orbit shots)
- [ ] face kit on the head
