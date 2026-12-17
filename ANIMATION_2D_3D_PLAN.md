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

## 5. Roadmap (updated 2026-12-12)

One feature per session, as your rules say. Every phase ships with its 📖 guide entry (each option with 2–3 examples) and its own test.
Mockups: `tooner2/tests/browser/mockups-a3d.html` (4 sheets).

| Phase | What you get | State |
|---|---|---|
| **2D** Animation 2D clean-up | Animations tab opens again, duplicates and the 2D/3D switch removed, Angle row | **done** (e099010) |
| **M0** Study + mockups | 360 Head study (section 7) + 4 mockup sheets: Animation 3D tab + Import 3D Motion window, Body / Hand tabs, 360 Angle Creator, fine-tune editors | **done**, waiting for your OK |
| **F1** Head from your own layers (face sheet F1) | Layer Manager 🗂 for a rigged character's head: features found by name, ✂ mask by the Face in every view, ✂ Auto mask (eyes, brows), ● onto the Head bone, drag = order, ▾ menu; SVG import keeps named face groups inside the head | **done** |
| **F2a** 360 Head Creator + Quick Head Turn Setup (face sheet F2) | head turn (keyable), pad Quick / 9 / 25 / Full 360, Transform + layer order per point, Copy / Paste, Mirror, Average, Reset / Clear, Onion, Preview; Quick setup with Auto Masking / Layering | **done** |
| **F2b** 360 Head Creator: Deform + Sprite + Weight | lattice 2×2 / 3×3 / 4×4 + Perspective per point (blended), Sprite switch per point, Weight zones for order / sprite | **done** |
| **F3** Facial Animation Setup (face sheet F3) | expressions per feature (Deform / Transform / Drawing), Sprite / Smooth Mode, mirror | **done** |
| **F4** Face Key Editor + Face Puppet + head gizmo + timeline (face sheet F4) | Face Key Editor (Ctrl+K: Morph dummy + drag, head turn / tilt keys, Template styles × strength, Detail Settings, Default Key, Transform / Deform one feature at a frame, Reset Sprite / All / Default Pose, Mirror), Face Puppet (profiles, Full Face Control presets, Solo features, weights, Blend, Preview Space, Record Ctrl+Enter), timeline Head / Face / Eye / Face motion rows, example 19 | **done** (+ the 🎯 head-turn gizmo on the canvas) |
| **F5** Voice / Lips tracks | 👄 Voice & Lips window (Animate): voice clip link / import (🗣 Voice row with its wave), Lip-sync from the voice, Lips from text, 13 mouth shapes = hold keys on the 👄 Lips row (double-click = window there), keys added later win, the voice clip carries its lips, example 20 | **done** |
| **F6** Facial Clip track | Face Puppet takes recorded as ONE clip (anim.fclips) on the 🎬 Facial Clip row: drag = move, right edge = loop, Ctrl + edge = speed; keys added inside its range win; Break / Flatten / Delete / rename / speed / loops in the Face Puppet window; example 19 take as a clip | **done** |
| **F7** Blending facial clips | overlapping clips crossfade; Blend in / Blend out frames + Ease / Linear curve; touching clips hold the pose through the next fade-in; ↔ Blend into the next; timeline ramps + gold drag dots; example 19 crossfade | **done** |
| **F8** Facial clip copy / paste + library | copy / cut / paste clips (Ctrl+C/X/V, right-click menu, Face Puppet list) also onto another character (carried by part); 📚 Facial Clip Library: 13 ready-made clips made for the character + User Created (★ To library, JSON presets), ▶ watch, double-click / drag onto a 🎬 row or the character; example 21 | **done** |
| **F9** Microphone + Text to speech | 🎙 Record voice (level meter, play the timeline while talking, trim) and 🗣 Text to speech (Windows voices in the desktop app + Built-in voices everywhere, speed, volume, Listen) -> a voice clip at the playhead + its lips in one undo; example 22 | **done** |
| **F10** Lip key strength | each Lips key 0-200 % (in its value; moves / copies keep it): Smooth Mode scales the mix, Sprite Mode sizes the drawing; slider (one undo), presets, All the voice's keys, 🔊 from loudness; Lips row label; example 23 | **done** |
| **3D-1** Import 3D Motion window + Projection tab | Animation 2D / 3D tabs in Pose; drop-on-character opens it linked; 3D view + tools; playback (speed, mark in/out, loop); 9 presets; Lock to Hip, Ground Offset, Contacts, Root Motion, Flip Body; camera trackings; Reset; auto projection; fix chips. Old 3D Motion widget retired. | **done** (window + Animation 3D tab, mark in / out, example 24) |
| **3D-L** Our 3D motion library | Made by me for our biped (no Mixamo): the 164 animations converted with real depth + new true-3D motions (turns, walk toward / away from camera, sit, kneel, dance, gestures with finger poses). Each checked from 5 angles (picture sheets to you). | **done** (24 own true-3D motions in 5 categories + bone mapping: any biped from a stickman to a full body with shoulders; example 25) |
| **3D-2** Body tab + toe bone | Neck / Torso / Hip offsets, Z axis + strength, Foot Rotation, Back Character (auto); toe bone so feet roll and touch | **done** (degrees + presets, Z 0 - 600, Back Auto / On / Off, toe bones + Toe Roll, example 26; + Ben fit round) |
| **3D-4** Motion clips | Apply to Timeline makes a clip (body + head); speed / trim / loop on the clip, Align with previous (by a foot), Collect, Flatten; your fixes layer on top | **done** 2026-12-15 (🎥 Motion row + ✎ Fixes row, 🎞 Motion clip window, Break / Flatten / Collect, Blend in + CTA curves, Align Feet / Hip, example 28; mockup tests/browser/mockups-3d4-clips.html) |
| **3D-A** 360 Angle Creator | CTA's 360 Head Creator for every part: angle points (Quick / 9 / 25 / Full 360), per point Transform, Deform (2×2 / 3×3 / 4×4 + Perspective), Sprite (with Weight timing), Layer (with timing), Mask; Quick setup, Copy / Paste, Mirror (pairing), Average, Onion, Preview, Reset / Clear | ✅ built 2026-12-14 (both CTA methods: Sprite + Smooth path morph with pen / FFD; window + pose check) + Ben setup round + finish round 2026-12-16 (raised arm behind the head, seat from behind, every-frame check) |
| **3D-6** Motion Key Editor (K) for rigged characters | Image / Hierarchy view, Constraints 1–4, Reverse Joint Angle, Flip Hip, Full Body / Selected Part, Set Key, locks + red / grey lock keys, E key | **done** 2026-12-15 (window 🤸 Shift+K - K is Play; 🤸 Pose keys + ⇋ Flip Hip timeline rows; example 29) |
| **3D-7** Sprite Editor (S) + Hand tab + Hand Pose Editor (H) | Part sprites with angle tags and **Auto by angle** (back foot when walking away, no keys); Hand tab for sprite hands (Auto Hand Flip, Palm Facing, Hand Flip); gestures by style | **done** 2026-12-15 (🖐 Sprite Editor Alt+S, ✋ Hand Pose Editor Alt+H - S / H are taken; Hand tab; 🖐 Sprites timeline rows; example 30) |
| **3D-8** Layer Editor (L) | Keyable layer order on rigged characters (Send to Front / Back, Top / Bottom, Release) | **done** 2026-12-15 (⧉ Layer Editor Alt+L - L is taken; ⧉ Layer keys row; example 31) |
| **3D-5** Bone hands | Optional 22-bone hands (palm front / up / down) for smooth finger motion | **done** 2026-12-16 (Pose › Hands & feet › Hands: Sprite / Bone hand; ✋ Hand Pose Editor gestures + finger curls; ✋ Fingers row; example 32) |
| **3D-9** Save, retarget, multi-angle, 3D View, FBX | Save a clip as "my 3D animation", retarget to any character, multi-angle helper, 3D View button for depth, FBX import (BVH works today) | **done** 2026-12-17 (★ Save to My 3D motions + retarget by leg / arm length; ◆ projection keys in a clip + ⧉ Multi-angle copies; 🧊 3D View Alt+V; FBX binary / text with fingers -> bone hands; example 33) |
| **3D-B** 3D motion on free-bone characters + dummies | CTA Stage A items 5 and 2: End Effectors, map a free-bone character to the 3D skeleton, Custom Rig GUI, 3D motion on G3 / free-bone characters; 3D Motion dummies at 5 angles | **done** 2026-12-17 (🧍 Human body in the Bone Editor: Human bones from layer names, ✋ end effectors, map, 📷 Rig GUI; 🎥 3D Motion window -> one clip on the bone rows; Ready-made › 🧍 3D Motion dummies; example 34) |

---

## 6. What I need from you

1. **Your OK on the mockups** (or what to change). Nothing else blocks the start.
2. No motion files needed: I make the 3D library myself (phase 3D-L). Mixamo / other FBX / BVH files stay optional for later.
3. Foot and hand angle sprites for your own characters can be drawn later; the stick character's are made automatically.

---

## 7. How Cartoon Animator makes every part look right from every angle (360 Head study)

Sources: both 360 Head videos you sent ("2D Art 3D Power - 360 Head Creation & Performance System", "360 Animation Controls and Timeline
Editing"), the "Sprite Sequences: Smooth Mode" video, and the 17 manual pages of the 360 Head section.

**The method (manual: "The Concepts of 360 Head").** A head is many sprite layers. It turns with five techniques, stored at **angle points**
on a turn pad (left ↔ right across, up ↔ down down the pad); between two points the app blends by itself:
1. **Transformation** – move / rotate / scale a feature (eyes slide round, the nose moves to the side).
2. **Deformation** – a lattice on the feature: Control Point 4×4 (default) / 3×3 / 2×2, or **Perspective** (8 points: corners squash,
   sides skew) for a 3D look (the nose seen from the side).
3. **Sprite Switch** – a different picture at that angle when reshaping is not enough (side horn, side nose); **Weight** guide lines
   set where between two points it swaps.
4. **Face Mask** – features clipped by the face so they disappear round the edge (eyes, brows); the mask is global per layer.
5. **Layer Order** – re-order per angle (far ear behind the head, glasses rim under the nose), also with Weight timing.

**Two methods (owner correction 2026-12-14: "cartoon animator has 2 method to make the 360 works").** (1) **Sprite** = drawing swap: a
different picture (sprite / spritesheet element, SVG / PSD / bitmap) at an angle point, Weight lines set where it swaps. (2) **Smooth** =
path morphing: the part's vector paths are reshaped at the angle point (path points with the pen + the FFD lattice 2×2 / 3×3 / 4×4 /
Perspective) and morph point by point between points ("Sprite & Smooth Hybrid", v5.33: vector shapes transition through transformations
and deformations). A part can mix both. My earlier study listed Smooth Mode only for expressions - wrong; it is the second 360 method.

**Point layouts.** Quick (4 points: Quick Head Turn Setup, max angle per direction 0–90°, Auto Masking, Auto Layering, Preview,
Apply), Normal (9 points), Advanced (25: ＋ points between); a "genuine 360" head puts ±90 points at the middle columns and ±180 at the
outer ones, hiding masked features at the back and sliding the mouth under the head with layer order.

**Speed tools.** Copy / Paste (part or whole face, which data, pick a point or all), Mirror (target part / all; mirror with Transform,
Deform, Sprite, Layer; Pairing Settings for your own left/right items), Average (a corner = mix of two points), Onion Layer (any points
shown faint), Reset (this point's Transform / Deform) and Clear (back to when the layer was added), Discard 360 Settings, Preview
(drag in the pad), profiles save / load, Masked View. PSD pipeline: layers named `Nose>Nose_1` become child sprites, and "Send back to
Photoshop" adds layers for every angle.

**Animating it.** Stage: Head Turn Gizmo (drag to turn, rotation handle to nod) and the Face Key Editor (Muscle / Template / Transform /
Deform tabs; Default Key, Detail Settings with morph sliders per brow / eye / nose / mouth); Face Puppet records full face + head turn
live. Facial Animation Setup has **Sprite Mode** (expressions = picture swaps) or **Smooth Mode** (expressions = lattice deforms, so
eyelids close smoothly).

**Bodies, hands, feet in Cartoon Animator.** Only the HEAD turns this way. A body is drawn for ONE angle (Front, Front Side, Side, Back
Side, Back); a turning motion uses Flip Body or a second character. Hands and feet are fixed with **sprite switching** (Sprite Editor:
Foot / Foot_B / Foot(0) / Empty; 30 hand shapes), Foot Rotation off, Auto Hand Flip, or bone hands.

**What Tooner 2 has already and what Animation 3D adds** (mockup sheet 3):

| CTA technique | Tooner 2 today | Animation 3D adds |
|---|---|---|
| Angle points | 5 drawn views + 8×3 part offsets (turn × up/level/down) | One pad for every part: Quick / 9 / 25 / Full 360 |
| Transformation | "Part in this view" move / scale / turn / hide | the same, on the pad |
| Deformation | FFD reshape baked into a drawn view | lattice 2×2 / 3×3 / 4×4 + Perspective **per point, blended** |
| Sprite Switch | a drawing per view (morph or swap) | Weight = where it swaps; angle-tagged hand / foot sprites switch by themselves |
| Mask | clip a part by another, per view | the same + global per layer like CTA |
| Layer Order | per drawn view + automatic limb depth | per point + Weight timing, keyable Layer Editor |
| Copy / Mirror / Average / Onion / Quick / Reset | copy / paste a view, onion outlines, auto turn | all of them, on every part |
| Smooth Mode expressions | face sets (picture swaps) | lattice expressions (later, with the face) |

---

## 8. The face in Cartoon Animator: every editor and option (study 2026-12-12)

Sources: your face.zip (5 tutorials, 3 transcripts, 13 manual screenshots) plus 48 manual pages (Head Types, 360 Head, Face Key Editor,
Face Puppet, Facial Animation Setup, Sprite / Smooth Mode, Layer Manager, Double Bind, Mask Editor, Sprite Editor, sprite sequences,
head timeline tracks, photo faces).

### 8.1 Two kinds of head
- **Sprite-based head** (what we copy): the face and every feature is a **sprite** = a layer holding one or more **elements** (pictures:
  PNG / JPG / SVG / video; since 5.3 an element can be a **sequence** of pictures that loops, plays once or splits into elements).
  - G1 (one angle), G2 (10 angles, a picture per expression), **G2+** (10 angles, expressions made by deform / transform of one picture),
    **G3** (one angle, expressions as pictures or deform / transform), **360** (G3 + angle points).
- **Morph-based head**: a photo stretched over a 3D-like face surface (eyes and teeth behind it). Made in the Face Creator: 4-point auto
  fit, Basic / Detailed wireframe, open-mouth points, background mask, eye / teeth templates. (Photo faces: out of scope for us unless
  you want them.)

### 8.2 The editors around a face (Composer = build, Stage = animate)
| Editor | Where | What it does (every option) |
|---|---|---|
| **Layer Manager** | Composer, right dock | Rows = layers (thumbnail, name, Condition). Condition: 👁 show/hide, 🔒 lock, ● bind bone to image (grey = off, yellow = on, half = some off), ◇ **Double Bind** (a layer's first bone also moves the layer above it: no gaps at joints), **mask** icon (clip this layer by the face). Buttons: Launch to external editor, Duplicate Layer (asks "edit mask?"), Add Image (asks "edit mask?"), Delete, menu (Invert Selected, Hide Unselected, Unhide All, List Expand / Collapse, Auto Active Bone, Thumbnail Size). Pink rows = one group (moving the parent moves all; "Move Element" / E moves one). Drag rows = draw order. |
| **Mask Editor** | Composer, toolbar | Cut a picture into a sprite without Photoshop: Pan, Zoom, Actual Size, Fit; Brush (add mask), Eraser, Lasso (fill an area), Select by Color (+ Tolerance), Inverse Mask, Clear; Brush Size / Hardness / Strength (weak = semi-transparent); Feather (soft edge) and Contract / Expand (shrink = an outline); Mask Color / Opacity (display only). |
| **Sprite Editor** | Composer + Stage (S) | A sprite's elements: click one = switch (a sprite key on Stage). Replace (file or drag), Flip, Delete, Add, Preview. For G3 / 360 heads: 5 angle icons on top = the sprite's element at each main angle point (instances marked; ✓ when replaced). 5.3: element = picture sequence (Looped / Play Once / Individual), right-click Change Thumbnail, Playback Speed, Loop Options. |
| **360 Head Creator** | Composer | See section 7: angle points, Transform / Deform / Sprite, Weight lines, mask, layer order, Quick Head Turn Setup, Copy / Paste, Mirror (+ Pairing), Average, Onion, Reset / Clear / Discard, Preview, Masked View, profiles. |
| **Facial Animation Setup** | Composer | Per feature (brows, eyes, irises, nose, mouth) a list of **expressions** (thumbnails, an animated guide shows each). For each: **Deform** (box with 12 control points; Mirror points, Control Area 0.5–1.5, Increase / Decrease Strength, Flip, Copy one expression's box to another) or **Transform** (8-point box: move / turn / scale); **Mirror Options** (current / all / by angle); Preview, Reset, Clear. **Sprite Mode** (expressions = element swaps, eye 18 / mouth 23 sliders) vs **Smooth Mode** (expressions = deform + transform of several layers, eye 12 / mouth 11 sliders; needs multi-layer eyes / mouth; switching wipes old settings). Both together: sprite switches stay smooth (5.3). |
| **Face Key Editor** | Stage (Ctrl+K, or double-click a Head / Face / Eye key) | Tabs **Morph** (pick features on a face dummy, drag in the pane = expression key; Head Orientation / Head Tilting buttons = head keys; Default Key = neutral; Detail Settings sliders), **Template** (expression style list + library, strength slider), **Transform** and **Deform** (sprite heads: move / scale / turn or lattice-deform one feature at this frame; Face button = the whole face; Reset Sprite / Reset All / Default Pose). Exact values on the property bar (X, Y, W, H, lock ratio, R) and **Mirror Forward / Reverse** for pairs. |
| **Face Puppet** | Stage | Face Animation Profile list, **Full Face Control** presets, **Solo Feature Selection** (pick features), Puppet Head, Advanced weights, "Blend data on next recording", Preview (Space), **Record** (Ctrl+Enter): the mouse drives the face live and records a clip. |
| **Head turn gizmo** | Stage | Drag on the canvas to turn the head (yaw / pitch); its rotation handle nods / tilts. |
| **Timeline head tracks** | Stage | Voice Clip (Voice, Lips: lip-sync keys), Facial Clip (Head, Face, Eye: from Puppet / Face Key Editor; later keys override the clip), Face Motion (sprite heads: Face_Transform + T sub-tracks, Face Deform + D sub-tracks, Face_Sprite + S sub-tracks). |

### 8.3 How masking works
- A mask is an **on / off per layer** (Layer Manager): the layer is clipped by the face shape, so eyes, brows, cheeks slide round and
  vanish past the edge instead of floating in the air. It is **global**: the same in every angle point (you hide a feature at an angle by
  moving it out of the face, not by turning the mask off there).
- Not-masked features (mouth, nose, ears, hair tufts) are hidden at the back by **layer order**: moved under the head at that angle point.
- 360 Quick Setup's **Auto Masking** turns the mask on for brows, eyes and mouth; "Masked View" in the 360 Head Creator only previews it.
- The **Mask Editor** is a different thing: it paints the transparent cut-out of a picture (making sprites from one image).

### 8.4 How deform (FFD) and morphing work on a face
- **At an angle point** (360 Head Creator > Deform): Control Points 4×4 (default) / 3×3 / 2×2, or **Perspective** (8 points: corners
  squash, sides skew). The lattice shape is stored per point and **blended** between points: that is the "morph" while the head turns.
- **Per expression** (Facial Animation Setup > Deform): a 12-point box per expression; the face's expression sliders blend these boxes
  (Smooth Mode = whole expressions made only this way, e.g. eyelids closing).
- **Per frame** (Face Key Editor > Deform / Transform): a key on top of everything, to exaggerate one moment.
- **Switches** (Sprite mode, sprite switch at an angle with its Weight line) are used where reshaping cannot work (side nose, horn).

### 8.5 What our face rig has today and what it needs
| CTA | Tooner 2 face today (core/face.ts) | Needed |
|---|---|---|
| Sprite head from any art (layers, elements) | Generated face from settings + SVG sets per part (picker + morph slider) | Build a head from your own layers (each feature a sprite with elements) |
| 360 Head Creator (angle points, transform / deform / sprite / layer / weight / mask) | Features on a "ball" that slide and hide by the turn (automatic, not editable per angle) | The 360 Angle Creator (section 7) on the face too |
| Layer Manager mask + order per angle | none for the face | mask toggle per feature + order per angle point |
| Facial Animation Setup (expressions by deform / transform, Sprite / Smooth Mode, mirror) | smile / angry / sad / surprise / blink / open sliders on generated shapes | expression list per feature, made by deform / transform or a picture; Smooth Mode |
| Face Key Editor (Morph / Template / Transform / Deform, Detail sliders, head keys, Default Key) | face sliders keyed in the Face card | a Face Key Editor window with those tabs |
| Face Puppet (live record with the mouse) | none | Face Puppet with presets + record |
| Head turn gizmo | Turn slider | drag-to-turn gizmo on the canvas |
| Lip-sync (Voice, Lips track) | lip-sync from audio into the mouth set (visemes) | keep; add Lips track editing |
| Sprite sequences (loop / once) | none | element = picture sequence |

### 8.6 The workflow the videos show (Basics, Full 360 Part 1 + 2, PSD Multi-Angle, head swap)
1. **Composer › 360 Head Creator** on the head (opens with the 9-point pad).
2. **Quick Head Turn Setup** first: a Maximum Angle per direction (seen: defaults Right 40, Up 30, Left 40, Down 15, set to 84 / 84 / 50 /
   30; the head updates live while the slider moves); move features on the canvas per direction (the front hair onto the head); drag
   rows in the Layer Manager (hair below the right eye at Left); Preview; Apply. The corner points are filled in automatically.
3. **Masking**: in the Layer Manager a filled black mask icon = clipped by the face, hollow dotted = not; clicking clips / un-clips that
   feature at once. Defaults masked: brows, eyes (and on the owl the beak). Masked View (in the creator) only previews.
4. **Per point**: Transform (drag; "E" / Transform Shift moves one element of a group), Deform (Control Point Default / 3×3 / 2×2 or
   Perspective 8 points; lattice density follows the sprite size), Sprite switch for features that must change shape (nose side view:
   Replace in the Sprite Editor, or from Photoshop with "Update Multi-angle": groups Center / Center-Left / Left / Right under the
   talking head; the nose bone is the pivot every nose picture centres on).
5. **Mirror** left → right (Selected / All; Transform, Sprite, Deform, Layer); for a special sprite (side nose) mirror then Flip it.
6. **Full 360**: Toggle Head Turn Layout adds points (⊕ → red ⊖); Copy / Paste (eyedropper on the source point, paint bucket on the
   target, no dialog) makes the in-between point the 90° profile and the outer point the 180° back view; at the back the masked
   features are dragged fully off the face and the un-masked ones (mouth, nose, hair tuft) go **under the face in the layer order**;
   the tail moves to the centre of the back and above the face. Layer order is stored **per point** and Copy / Paste copies it.
7. **Weight** (dotted-square icon): dashed lines + a pink zone show where the selected point's layer order / sprite applies; drag the
   line to change when it switches.
8. **Average** fixes a bad in-between (the middle point = average of the top and bottom points, per feature: nose, mouth, hair tuft).
9. Repeat for the bottom half; Mirror every point to the other side; Preview the whole pad.
10. **Stage**: turn the head with the Face Key Editor's Head Rotation Gizmo (or the canvas gizmo); Default Key = neutral; expression
    templates (Happy, Surprised, Angry, Sad…) keyed over time; perform motions drive the head too. Heads can be saved alone (Content ›
    Custom › Head ＋), dropped onto any bone, linked / unlinked to a body over time.
