# Character animation: Animation 2D + Animation 3D — workflow, features, roadmap

Written 2026-12-11. Nothing is built yet: this is the plan only.

Sources studied (all of them, top to bottom):
- The Cartoon Animator 5 online manual, "Using 3D Motions" (all 15 pages). I also read the 14 pages it links to: 2D Motion Key Editor, Constraints, Lock Keys, End Effector Rotation, Keep End Effector Angle, Customizing End Effectors, Custom Rig GUI, Bone Hand, Hand Pose Editor, Sprite Editor hand switches, Layer Keys, G3 360 characters / Dummies, Z values in 3D View.
- All 68 manual clips plus your zips: Camera Projection, Posture Adjustment, Enabling Z Axis, Root Motion, Foot Rotation, Flipping Hand.
- 12 tutorial videos, frame by frame (no sound):
  - Getting Started
  - Camera Projection
  - 2D Body & Hand
  - Fine-tuning & Multi-angle
  - 3 promo videos (Instant 2D from 3D, Side-scroller, Hand/Body/Toe)
  - End Effectors: Biped, Non-biped, Custom & Free Bone
  - CrazyTalk Animator 3: Simple Free Bone, Multi-Sprite Free Bone

How to read the markers:
- **[seen]** = shown in the data.
- **[assumed]** = the data does not show it; I copied Cartoon Animator (CTA) as closely as I could.
- **[new]** = my own addition to save clicks.

---

## 1. The Cartoon Animator 3D Motion workflow, top to bottom

This is the order CTA uses in every video, from an empty stage to a finished animation.

### Stage A — Get the character ready (before any motion)

1. **Pick a character with a fixed human skeleton (G3 Human).** [seen]
   - Bones: Hip, Torso, Neck, Head, Thigh, Shank, Foot, Foot2, Toe for each leg, and Arm, Forearm, Hand for each arm.
   - Every character is drawn for ONE facing angle: Front 0, Front Side -45, Side -90, Back Side -135, Back 180.
   - The head is a separate 360 head.
2. **For the cleanest result, use a "Dummy for 3D Motion".** [seen]
   - There are 5 dummies, one per angle, built at 1:1 bone scale.
   - A motion made on a dummy can later be moved onto any other character, whatever its size (retarget).
3. **Each body part is a sprite holder.** [seen]
   - One bone can hold several pictures, switched in the Sprite Editor.
   - Example: foot sprites "Foot_B", "Foot", "Foot(0)" and "Empty"; 30 hand-shape sprites.
4. **Choose the hand type** (Composer > Body > Hands). [seen]
   - **Sprite Hand:** one bone per hand; shapes are switched as pictures.
   - **Bone Hand:** 22 bones per hand (2 for the hand, 4 for each finger), so the fingers animate smoothly. Templates come drawn three ways: Palm Front, Palm Up, Palm Down.
   - The two hand types cannot share hand animation.
5. **End effectors** are the "IK targets" (hands, ankles, toes, head). [seen]
   - Template characters already have them.
   - Free-bone characters get them in Composer: "Edit End Effector", then click bones.
   - These bones refuse one: root, branch bone, first bone under a branch, middle bone of a short chain.
   - "Create Custom Rig GUI" takes a picture of the character, which becomes the dummy in the Motion Key Editor.

### Stage B — Bring the 3D motion in

6. **Find a 3D motion.** [seen]
   - The built-in "3D Motion" folder has: Change Pose, Dance, Female_Idle, Female_Walk, Hand Pose, Male_Idle, Male_Walk, Walk Bump Object.
   - Other sources: the iClone library, ActorCore, and Mixamo FBX (converted with 3DXchange). The free Motion Link plug-in streams motion live.
7. **Drop the motion on the character.** [seen]
   - Ways to do it: drag onto the character, double-click it, the toolbar "Import 3D Motion" button, or menu Animation > Import 3D Motion.
   - The **Import 3D Motion** panel opens with the link already on ("Link Activated", red).
   - From then on, the 3D dummy and your character move together.

### Stage C — Convert (the Import 3D Motion panel)

8. **Set the camera angle (Projection tab).**
   - Drag the Camera Projection slider (-180…180), or click a preset: -180, -135, -90, -45, 0, 45, 90, 135, 180.
   - Match it to how the character is drawn: Front ≈ 0, Front Side ≈ ±45, Side ≈ ±90, Back Side ≈ ±135, Back ≈ ±180. [seen]
   - Rotating the 3D view with the mouse also changes the projection. [seen]
9. **Fix turning motions.** [seen]
   - **Lock to Hip:** the camera follows the hip direction, so limbs don't bend badly when the body turns. It can make the feet slide, which you fix later.
   - **Flip Body:** when the motion turns round, the character mirrors to its other side. Props swap hands; the fix is a second prop plus show/hide keys.
10. **Ground (Projection tab, "Motion" group).** [seen]
    - **Ground Offset:** moves the floor up or down, e.g. to crouch on a slope.
    - **Hand Contact / Foot Contact:** on by default, so sitting, kneeling and push-ups touch the floor. Turn them off for swimming or space walking.
    - **Root Motion:** walks on the spot (no X/Z travel). Use it for path animation and game loops.
11. **Posture and depth (Body tab).** [seen]
    - **Motion Offset Neck / Torso / Hip** (about -90…90): gives the walk a personality, or bends it for a slope.
    - **Enable Z Axis** (on) with strength 0–600, default 300: the character grows as it walks toward the camera and shrinks walking away. Lower it if a prop blocks the character; raise it for a dramatic walk past the camera.
    - **Foot Rotation** (on): turn it off when the foot sprite is drawn from a different angle than the motion, otherwise the foot spins wrongly.
    - **Back Character** (off): turn it on for back-facing characters at ±180, otherwise the left and right limbs cross.
12. **Hands (Hand tab).** [seen]
    - With sprite hands the tab only shows: "This character has sprite hands, to use hand mapping you need to apply bone hands in the Composer Mode."
    - With bone hands, each hand gets two buttons and the tab has one checkbox:
      - **Palm Facing:** front (palm lines) or back.
      - **Hand Flip:** fingers fold down or up, matching palm-down or palm-up hand art.
      - **Auto Hand Flip** (on): the hand turns over by itself, following the wrist in the 3D motion.
13. **Preview tools.** [seen]
    - Play, stop, previous/next frame, start/end, loop and a frame box.
    - Speed list: 0.25x to 4x.
    - Mark-in and mark-out to trim; Set Start (Ctrl+[) and Set End (Ctrl+]).
    - 3D view tools: Home, Zoom, Pan, Rotate, Camera Tracking.
    - **2D Camera Tracking** keeps the character on screen while previewing.
    - The border between the 3D view and the settings can be dragged.
14. **Apply to Timeline.** [seen]
    - The body becomes ONE motion clip on the Motion track; head moves go to the Facial Clip / Head track.
    - The link turns off ("Activate Link") and the character plays the clip once.
    - Drop the next motion and apply it too: clips line up, and "Align with previous motion" (right-click > Align > by bone, e.g. LFoot) stops the body jumping.

### Stage D — Fine-tune (CTA calls this "Optimizing the converted motions")

15. **Sprite Editor (S).** [seen]
    - Swap a foot or hand picture at any frame, e.g. a front foot instead of a side foot for a back walk.
    - These are sprite keys on the Sprite track ("LFoot_S").
16. **3D View (camera toolbar).** [seen]
    - Watch from above and drag the character's blue arrow to fix its depth against props.
    - The mouse wheel also changes Z.
17. **2D Motion Key Editor (K).** [seen]
    - Views: "Image View" (a dummy picture) or "Hierarchy View" (the bone tree).
    - Constraints:
      - End Effector Rotation (1)
      - Keep End Effector Angle (2)
      - Stretch Bone (3)
      - Keep Bend Direction (4)
    - Buttons: "Reverse Joint Angle (5)" and "Flip Hip".
    - Set Key Options: "Full Body" or "Selected Part", plus "Set Key" and "Reset".
    - Locks: on the image (Ctrl+click). Lock keys turn red when all locks are on and grey when any lock is off.
    - E: move a bone on its own.
    - Fix technique shown: put neutral keys before and after a bad stretch, then move the foot or forearm in between. The keys sit on bone tracks (e.g. "LFoot_T") **on top of** the clip.
18. **Hand Pose Editor** (inside the Motion Key Editor, bone hands only). [seen]
    - Hands Facing: Up, Up Flip, Down, Down Flip.
    - Gesture styles: Natural, Number, Sign, Hold, Reach, Open.
    - Apply To: Both Hands / LHand / RHand.
    - Buttons: Flip Hand, Show Bone.
    - Tracks: "RFinger_T", "RHand Facing".
19. **Layer Editor (L).** [seen]
    - The body part list: Hip, LArm, LForearm, LHand, RArm … RToe.
    - Buttons: Send to Front, Send to Back, Move to Top, Move to Bottom, Release.
    - It makes keys on the Layer track, e.g. so a hand comes in front of the hip only while it crosses.
20. **Path for root motion.** [seen]
    - At the clip's last frame, drag the character along the slope; a transform key and path line appear. Loop if needed.

### Stage E — Save and reuse

21. **Save the result.** [seen]
    - Set the end frame and "Collect Clip".
    - Save as a Perform in the Custom library; the head moves are saved too.
    - Dropping it on any other G3 character **retargets** it to that character's limb lengths: "3D Motion → Projection → 2D Motion → Retarget" (Getting Started 4:30).
22. **Multi-angle scenes.** [seen]
    - Give the same 3D motion to characters of different angles, each with its own projection. In the video: Front at 0, Front Side at -45, a flipped Front Side at 45.
    - Then add a camera move and render.

---

## 2. Every feature and editor this needs, with Tooner 2 today

**Key fact about Tooner 2 today:** there are two separate character systems.
- **Rigged characters** (Character mode) have views/turnaround, the pose and animation library, 3D Motion and hand sprites.
- **Bone characters** (Animate mode) have the CTA editors built in P0–P6: Motion Key Editor, Layer Manager, layer-order keys.

Animation 3D must bring the CTA editors to the **rigged** characters.

| # | CTA feature / editor | Tooner 2 today | Work needed |
|---|---|---|---|
| 1 | Fixed human skeleton | 16 bones; no Foot2/Toe, no fingers, no twist | Add a toe bone per foot (for Foot Contact and Foot Rotation) |
| 2 | Facing angle per character | Full 360 views (5 drawn + mirror), so ours is better | Keep; the projection drives our view |
| 3 | Sprites per part (Sprite Editor) | Hand sprites (54) on Pose > Hands & feet; **no foot sprites, no angle sets, no editor window** | Sprite Editor window + foot sprite sets |
| 4 | Sprite Hand / Bone Hand | Sprite hands only | Optional bone hand (22 bones, 3 templates) |
| 5 | End effectors + locks | Rig has 2-bone IK and pins (not keyable) | Shared with the Motion Key Editor (row 17) |
| 6 | Built-in 3D motion library | **No real 3D motions.** Ours are 164 stick animations with guessed depth (none reviewed) | Real mocap files are needed (see section 5) |
| 6b | FBX / BVH import | BVH only, no fingers; FBX "comes next" | FBX import + finger joints |
| 7 | Drop motion on character → panel opens, linked | Opens our 3D Motion widget + sidebar | New "Import 3D Motion" window, CTA layout |
| 8 | Projection slider + 9 presets | Slider; presets 0/45/90/135/180/-90 only | All 9 presets; 3D-view rotate changes projection |
| 9 | Lock to Hip, Flip Body | Both exist (`lockHip`, `flip`) | Move into the new panel |
| 10 | Ground Offset, Hand/Foot Contact, Root Motion | All exist | Move into the new panel |
| 11 | Neck/Torso/Hip offset, Z axis + strength, Foot Rotation, Back Character | All exist | Move; check Z strength 0–600 matches CTA |
| 12 | Hand tab | **Missing** | New |
| 13 | Preview tools (speed list, mark in/out, loop, Link button, camera tracking 2D + 3D, resizable border, Home/Zoom/Pan/Rotate) | Partly (play, speed, follow) | Complete the set |
| 14 | Apply to Timeline = a **motion clip**; Align with previous; Collect Clip | We write plain keys + a "band" record; **no clips** | Motion clips for rigged characters |
| 15 | Sprite keys | Hold keys on `rig.p.<part>` exist | The editor window only |
| 16 | 3D View to edit Z | Our 3D stage exists (C2b) | Link it: a "3D View" button + Z arrow |
| 17 | 2D Motion Key Editor | Exists for **bone characters only** (P6) | Make it work on rigged characters, plus Flip Hip, Reverse Joint Angle, Set Key Options, lock keys red/grey |
| 18 | Hand Pose Editor | Missing | New (bone hands); a sprite version for sprite hands [new] |
| 19 | Layer Editor + layer keys | Rig order is fixed per view and re-sorted every frame; **not keyable** | Keyable layer order on rigged characters |
| 20 | Transform key + path for root motion | Exists | Nothing |
| 21 | Save Perform + retarget | "Save to my library" exists (keys) | Save a clip with head; retarget by limb length |
| 22 | Multi-angle | One character can already turn | CTA way + one-character way [new] |

---

## 3. The two setups

Both live in Character mode. **Pose** mode gets two tabs: **Animation 2D | Animation 3D**. [assumed: placement, CTA has no 2D-library equivalent]

### Animation 2D (what we had, cleaned up; no 3D Motion inside)

- **Pose library** (665 poses): blend, exaggerate, mirror, body-part chips, key at playhead, in-between styles.
- **Animation library** (164 animations) as a real 2D grid again. Today the 2D grid can't be reached because "Animations" opens 3D Motion; I will reconnect it.
- **Turnaround:** Turn widget, turn presets, view keys, Views studio.
- Hands & feet sprites, Selected bone, stepping on 2s/3s.
- **Removed from this tab:**
  - the "Library 2D | 3D" switch
  - the "🎥 Animations → 3D Motion" button
  - the 3D Motion widget, its camera and every 3D Motion option
- The 3D stage card (placing the character in the 3D world) stays, because it is about the world, not 3D motion. [assumed]

### Animation 3D (new, built like CTA)

- **The Import 3D Motion window** (dockable, like our other editor windows):
  - Name, Import Motion, Additional Info and Get More buttons.
  - 3D View with the dummy (green right side, orange left side, pop-out eyes) and its toolbar.
  - Link button and playback bar.
  - Tabs Projection | Body | Hand, with exactly the CTA controls in section 1.
  - Camera Tracking and Apply to Timeline at the bottom.
- **Then the fine-tune editors, each on its CTA shortcut:**
  - Motion Key Editor (K)
  - Sprite Editor (S)
  - Layer Editor (L)
  - Hand Pose Editor (inside K)
  - 3D View button for Z
- The current 3D Motion widget and sidebar get replaced by this window, and their engine is reused.

### Click-savers [new]

- **Projection auto-set:** when the panel opens, the projection snaps to the angle the character is drawn at (CTA makes you click -45 every time).
- **Back Character** switches on by itself at ±135…±180.
- **Flip Body suggestion:** a small "this motion turns round: Flip Body?" chip when the 3D hip turns past 90°.
- **Auto Hand Flip for sprite hands:** swaps the palm and back sprites automatically, so sprite hands get the Hand tab too.
- **"Fix" chips in the panel:** "feet slide → lock feet", "limbs cross → Back Character", "foot spins → Foot Rotation off". Each is one click instead of hunting.
- **Multi-angle on ONE character:** our characters have 360 views, so a projection key mid-clip can turn the same character, with no second character needed. The CTA three-character way still works.

---

## 4. Your earlier 3D Motion problems and the CTA setting that fixes each

| Problem we had | CTA fix (from the data) | Phase |
|---|---|---|
| Back-view arms / legs crossed | Projection ±180 + **Back Character** | 3D-2 |
| Limbs bend badly when the body turns | **Lock to Hip** | 3D-1 |
| Character faces the wrong way after turning | **Flip Body** (+ Flip Hip key in the Motion Key Editor) | 3D-1, 3D-6 |
| Shoes point backward / foot spins | **Foot Rotation off** + foot sprite from the right angle | 3D-2, 3D-7 |
| Toe-on shoe wrong at 3/4 views | Toe bone + **Foot Contact** + angle foot sprite | 3D-2, 3D-7 |
| Hips over-stretch / leg pulled | **Stretch Bone off**, **Ground Offset**, Foot Contact | 3D-1, 3D-6 |
| Feet slide | Locks + lock keys in the **Motion Key Editor** | 3D-6 |
| Hand shows the wrong side | **Palm Facing / Hand Flip / Auto Hand Flip**, hand sprite switch | 3D-5, 3D-7 |
| Hand or arm behind the body when it should be in front | **Layer Editor** keys | 3D-8 |
| Character too big, or hidden behind props | **Z Axis strength**, Z edit in the 3D View | 3D-2, 3D-9 |
| Walk looks stiff or doesn't fit a slope | **Motion Offset Neck / Torso / Hip** | 3D-2 |

---

## 5. Roadmap

One feature per session, as your rules say. Every phase ships with its 📖 guide entry (each option with 2–3 examples) and its own test.

| Phase | What you get | Depends on |
|---|---|---|
| **M0 Mockups** | Pictures of the Animation 2D tab, the Import 3D Motion window (all 3 tabs), and the rigged-character Motion Key / Sprite / Layer / Hand Pose editors. You approve before coding. | — |
| **2D** Animation 2D setup | The split tabs; working 2D animation grid; 3D bits removed; old broken library test fixed | M0 |
| **3D-1** Import 3D Motion window + Projection tab | Drop-on-character, link, 3D view and tools, playback (speed, mark in/out, loop), 9 presets, Lock to Hip, Ground Offset, Contacts, Root Motion, Flip Body, both camera trackings, Reset; auto projection. Old widget retired. | M0 |
| **3D-2** Body tab + toe bone | Neck/Torso/Hip offsets, Z axis + strength, Foot Rotation, Back Character (auto); toe bone so feet roll and touch like CTA | 3D-1 |
| **3D-3** Motion sources | FBX import (Mixamo / ActorCore), BVH with fingers, a starter 3D motion library, "Get More" | your motion files |
| **3D-4** Motion clips | Apply to Timeline makes a clip (body + head); clip speed/trim/loop, Align with previous (by bone), Collect Clip, Flatten; your later keys layer on top | 3D-1 |
| **3D-5** Hands | Optional bone hand (22 bones, Palm Front/Up/Down templates) + Hand tab (Palm Facing, Hand Flip, Auto Hand Flip; sprite-hand version too) | 3D-4 |
| **3D-6** Motion Key Editor for rigged characters | Image / Hierarchy view, Constraints 1–4, Reverse Joint Angle, Flip Hip, Full Body / Selected Part, Set Key, locks + red/grey lock keys, E key | 3D-4 |
| **3D-7** Sprite Editor + Hand Pose Editor | Sprite window (S) with foot angle sets and Empty; Hand Pose Editor (facing, styles, apply to, Flip Hand) | 3D-5 |
| **3D-8** Layer Editor (L) | Keyable layer order on rigged characters (Send to Front/Back, Top/Bottom, Release) | 3D-4 |
| **3D-9** Save, retarget, multi-angle, 3D View | Save clip as "my 3D animation" with head, retarget to any character, multi-angle helper, 3D View button for Z | 3D-4 |

**Order I recommend:**

`M0 → 2D → 3D-1 → 3D-2 → 3D-4 → 3D-6 → 3D-8 → 3D-5 → 3D-7 → 3D-3 → 3D-9`

- 3D-3 can move earlier as soon as your motion files arrive.
- 3D-4 (clips) is the largest engine change, and 3D-6/7/8 sit on top of it.

---

## 6. What I need from you

1. **Real 3D motion files (FBX or BVH).**
   - CTA's own ".rlMotion" files cannot be read: the format is Reallusion's own.
   - Our 164 library animations are 2D stick poses with guessed depth, not real 3D.
   - Mixamo (free account) exports FBX. Please download a starter set, at least: idle, walk, run, jump, sit down / stand up, kneel, dance, wave, talk gestures, and one with finger motion.
   - I can't reach Mixamo or other motion sites from here.
2. **Nothing else blocks the start.**
   - Foot and hand angle sprites for your own characters can be drawn later. The stick character's sprites will be made automatically.
   - The captions you mentioned are welcome but not needed: the manual text covered what the videos say.
