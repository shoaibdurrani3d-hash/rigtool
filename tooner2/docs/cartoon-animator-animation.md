# Cartoon Animator 5 (and 4): how character animation works

Scope: Reallusion Cartoon Animator 5.33 online manual (build dated 22 Oct 2025), the CA4 manual where CA5 points to it, and Reallusion feature pages. Everything below was read in the source unless marked **not confirmed** or **inference**. Anything shown only in screenshots (button order, icon layout) could not be read.

Blocked in this session: `wiki.reallusion.com`, `forum.reallusion.com`, `magazine.reallusion.com`. The official G3 bone-name list is on the wiki, so it is not confirmed here.

---

## 1. Timeline

**Opening and layout.** `F3` or the Show Timeline button. Each object has a row of main-track buttons; sub-tracks sit behind an arrow. The "Object-related Track" button shows only the picked object. The time unit is 30 fps.

**Six data types** (manual table):

| Type | Stores |
|---|---|
| Key | RTS and opacity values, tweened between keys |
| Clip | A motion segment; can be sped up, looped, blended |
| Representative key ("token") | Marker on a main track meaning "sub-tracks have keys here" |
| Switch / switch mark | Sprite element swap at a frame; a *mark* is a read-only switch driven by a voice or face clip |
| On/Off | Visibility state held until changed |
| Target-switching | Link target, changeable or removable per frame |

**Track tree of a G3 character** (names confirmed; order not confirmed):

- **Collect Clip**: empty track where you drag a range to export.
- **Transform**: whole-object keys X, Y, Z, W, H, R. Path between keys is Curve or Linear for the whole path. "Zero Key" sets a neutral key.
- **Flip**: flip keys (horizontal by default, vertical optional), held until the next flip.
- **Visible**: On/Off.
- **Link**: link / unlink keys (child inherits parent transform).
- **Opacity**: 0-100 keys, default 100.
- **Motion** (master track, holds clips). Sub-tracks are the "motion layer":
  - **Layer**: layer-order keys.
  - **Body Transform** main track (tokens) plus one `<Bone>_T` track per bone (seen: `LHand_T`, `RHand_T`, `LFinger_T`, `RFinger_T`, `Up Torso_T`).
  - **Body Sprite** main track (tokens) plus `<Part>_S` switch tracks. `_D` deform tracks also exist (`Up Torso_D`).
  - **Flip Hip** track; `RHand Facing` / `LHand Facing` tracks (bone hands).
- **Face** button opens three master tracks:
  - **Voice Clip** (clip): sub-tracks **Voice** (waveform, view only) and **Lips** (viseme keys).
  - **Facial Clip** (clip from Face Puppet): sub-tracks **Head** (rotate, tilt), **Face** (expression keys), **Eye** (eye roll and scale).
  - **Face Motion** (sprite-based heads only, clips): `Face_Transform` + T tracks, Face Deform + D tracks, `Face_Sprite` + S tracks.
- **Spring** (5.0): summary track plus one track per spring group, On/Off keys.
- **FFD** (5.0): FFD keys (lattice shapes) and FFD motion clips.
- **Path** (5.2): `Path_Progress` and `Path Offset`.

"Add Key" (button, `V`, or double-click a cell) works on Camera, Transform, Flip, Opacity, Head, Face, Eye and all T and D sub-tracks. Double-clicking a T cell opens the 2D Motion Key Editor; a Head/Face/Eye cell opens the Face Key Editor; a Lips cell opens the Lips Editor.

**Priority rules** (essential to copy):

- A character always has a one-frame blue default clip at the project start holding the Composer layer order and sprite state. Between clips, the last frame of the previous clip holds.
- Motion layer keys have "the highest priority for the bone offset". A layer key is an *offset on top of the clip*, and it "will influence the entire motion clip unless another key is added afterward". To end it, set a Reset key.
- For an *absolute* pose on a body part, first right-click the clip > **Remove Motion** > tick parts > Remove, then key.
- Sprite: S-track switch beats switches inside the clip. A **Release** key hands control back to the clip (with no clip, to the first element).
- Layer: Layer-track key beats layer keys inside the clip; Release works the same way.
- Sprite head, general features: S track > Face Motion clip > Facial Clip and Face keys.
- Sprite head, mouth: S track > Voice Clip and Lips keys > Facial Clip and Face keys > Face Motion clip.
- Morph head: Lips keys > Voice Clip; Head/Face/Eye keys > Facial Clip.

**Clip operations.**

- **Break**: `Ctrl+B` splits the selected clip at the playhead.
- **Loop**: hold the Loop button down, drag the clip's right edge; repeats show as joined rectangles.
- **Speed**: hold the Speed button down, drag the right edge (shorter is faster); right-click > Reset Speed.
- **Blend**: every clip has an empty transition rectangle at its start. Drag its left edge to set the blend length; it may overlap the previous clip. Without it the pose snaps. Default length: not confirmed.
- **Transition Curve**: right-click the *later* key (or a clip) > Transition Curve. It shapes only the segment from the previous key. Profiles: Linear, Accelerate, Decelerate, Smooth, Pause and Move, Gain Momentum before Move, Damping, Gain Momentum and Damp, Stutter Start, End in a Bounce, Stuttering Start and End, Elastic Start and Sudden End, Sudden Start with Elastic End, Elastic Start and End, Step. The Strength slider applies only to Accelerate, Decelerate, Smooth, Pause and Move.
- **Time Warp**: right-click clip > Time Warp; same profiles applied to time inside the clip. Default Linear.
- **Align** / **Align Whole Clip**: right-click > pick root, head, left/right hand or leg; pins that part to the previous clip's end pose to stop sliding. Needs a previous clip; do it before blending.
- **Sample Motion Clip** (All Parts / Optimized Keys / Selected Parts): exposes the clip as layer keys; the clip turns grey. **Flatten Motion Clip** merges layer keys back.
- **Replace**: `Alt` + drag a template onto the character replaces the clip under the playhead. Without Alt it overlaps.

**Collect Clip and adding to the library.**

1. Press the Collect Clip button, drag a range, right-click inside it.
2. Choose Export (body motion), Export Facial Motion, or Export Perform (motion plus face). G3 files are `.ctBMotion` / `.ctBPerform`; older generations use `.ctMotion`, `.ct3DMotion`, `.ctFCS`, `.ctPerform`; props use `.ctAnim`.
3. On re-import all keys arrive flattened into one clip (Voice Clip and Facial Clip stay separate).

Library route: set the start and end markers (`Ctrl+[`, `Ctrl+]`), then Content Manager > Animation > Custom > **Add**. Layer keys and constraint keys are flattened. Save as Perform to keep head rotation.

**Key editing.** Click to select; `Ctrl`+click multi; `Shift`+click range; drag across a track; double-click the track name selects all. `Ctrl`+drag a box across tracks or objects, then drag the end arrows to rescale timing. `Ctrl+C/X/V`, `Delete`, `Tab` / `Shift+Tab` for next / previous key.

Rotation tweens take the shortest path and 360 equals 0 (Reallusion support reply, CA4). A full turn needs keys such as 0, 179, 358.

**Data model (inference from the above).**

- Object: transform keys, flip keys, visibility states, link keys, opacity keys, each on its own track.
- Body: a list of clips, plus per-bone offset keys, per-part sprite switches, and whole-character layer-order keys. Lock states ride inside the bone keys.
- Face: voice clips with viseme keys; facial clips with head, face (per-feature slider values) and eye keys; per-feature transform, deform and sprite keys for sprite heads.
- Every key carries the transition curve and strength of the segment leading into it. Every clip carries speed, loop count, blend-in length, time warp and transition curve.
- Evaluation: clip pose, then layer offsets on top, with switches and layer order resolved by the priority rules.

---

## 2. 2D Motion Key Editor

Open with `K`, the toolbar button, or a double-click on a T cell.

**G3 panel.** Two bone views: Image View (dummy with lock icons) and Hierarchy View (tree). Bone display options. A **Constraints** (chain) checkbox. A **Flip Hip** button. Set-key options **Full Body / Selected Part** with a **Reset** button. A Hand Pose Editor button.

The G3 editor has no Pose or Transform tabs. Pose / Body / Face / Deform modes belong to G1/G2 characters in CA4. For exact numbers on G3, use the Property Tool Bar while the editor is open: X, Y, W, H, lock ratio, R (and Mirror Forward / Reverse for face features).

**FK and IK.**

- Constraints off: each bone is independent. Move, rotate or scale it; children follow.
- Constraints on: each branch becomes an IK chain (root shown hollow red). Dragging a bone solves the chain; rotating a bone still works as FK. No mode switch is needed.
- `E` + drag moves only the selected bone.

**End effectors and locks.**

- Human has 8 fixed end effectors: `LHand`, `LHand_Nub`, `RHand`, `RHand_Nub`, `LFoot`, `LToe`, `RFoot`, `RToe`. Quadruped 8, Wings 2, Spine 1. Free-bone characters assign their own in Composer.
- Lock icons sit beside hands and feet on the dummy; `Ctrl`+click a bone in the viewport toggles a lock. Locks act only under IK. Drag the hip and locked hands and feet stay put until over-stretched.
- Lock state is stored in the transform key. Key colour: grey = at least one lock off, red = all locks on. A red key shows an arrow to the next key, the range the lock holds.
- Locked effector tweens in a straight line; unlocked tweens in an arc.

**Options (hotkeys 1-5).**

1. **End Effector Rotation**: pinned bone stays in place but may rotate (tiptoe).
2. **Keep End Effector Angle**: pinned bone also keeps its angle.
3. **Stretch Bone**: the chain may be dragged past its length and returns later.
4. **Keep Bend Direction**: elbow or knee cannot flip.
5. **Reverse Joint Angle**: flips the bend.

**Flip Hip** mirrors limb bones across the hip; keys go to the Flip Hip track.

**Set-key behaviour.** Any drag at the current frame sets a key automatically on Body Transform and the bone's `_T` track. Reset with Selected Part or Full Body writes neutral keys for those bones. Manual tip: set Reset keys without IK locks.

**Hands.**

- Sprite hand: one bone, 30 hand poses (names not confirmed). Open Sprite Editor (`S`), click the hand, click an element; a switch key is set at the current frame.
- Bone hand (4.2+): 22 bone segments per hand. Hand Pose Editor: pick Hand Facing (Up, Up Flip, Down, Down Flip), target hand, style (Natural, Number, Sign, Hold, Reach, Open), then a pose. Pose keys go to `RFinger_T`, facing keys to `RHand Facing`. Poses blend.
- Sprite-hand and bone-hand animation data are not compatible.

**Layer order per key.** Layer Editor (`L`): select parts on the dummy (`Ctrl` for several), choose Send to Front, Send to Back, Move to Top or Move to Bottom, then click the target part. A key lands on Motion > Layer. **Release Key** restores the Composer order.

---

## 3. Face

**Head types.** Morph-based (photo-fitted, muscles, automatic tweens) and sprite-based. A sprite feature is a list of elements; the editor sends a slider value, the program looks up the element mapped to that value and swaps it, with no tween. **Smooth Mode** (set per eye or mouth in Composer > Facial Animation Setup) replaces swapping with transform and deform of a few base shapes, so expressions blend.

**Face Key Editor** (`Ctrl+K`). Four tabs: **Morph, Template, Transform, Deform**, plus a Detail Settings panel. The manual documents no "Muscle" or "Expression" tabs.

- Morph: Clear Selection; head buttons (Head Orientation, Head Tilting); Solo Feature Selection on a face dummy; Default Key; Detail Settings. Select features, press inside the interactive area and drag outward; a key is set.
- Template: Expression Style list (use "Comic" for sprite faces), template thumbnails, Expression strength slider.
- Detail Settings: one slider per feature offset. Slider counts: Sprite mode Eye 18, Mouth 23; Smooth mode Eye 12, Mouth 11.
- Transform (sprite heads): move, scale, rotate a feature. Reset Sprite, Reset All, Default Pose. Keys go to `Face_Transform` and T tracks.
- Deform (sprite heads): drag lattice points per feature. Keys go to D tracks.
- Eyes: select Eyes and drag to aim both eyeballs; Eye Scale buttons resize them. Keys go to the Eye track.
- Default Key neutralises Head, Face and Eye at the current frame.

**Face Puppet** (`Ctrl+U`).

1. Pick a Face Animation Profile.
2. Pick a Full Face Control preset, or Clear Selection and choose features in Solo Feature Selection (this is the parts mask). Head rotate and tilt can be included.
3. Preview: Preview button then `Space`. The mouse area is the whole screen.
4. Record: Record button then `Space` (or `Ctrl+Enter`); `Space` stops.

Result: one clip on Facial Clip with Head, Face and Eye keys. "Blend data on next recording" layers a new pass onto the existing clip. Advance opens per-feature weights for custom profiles. While puppeting, `1, 2, 3...` switch profile. Blink: left-click, or drag up and down in the dummy pane for a slow blink.

**Lip-sync.**

1. Select the character, click **Create Script**: Voice Recorder, TTS, Wave File (WAV/MP3, 30 minutes maximum), or Cartoon Script.
2. A Voice Clip appears; viseme keys fill the Lips track automatically.
3. Fix by hand: open the Lips Editor (`J`), double-click a viseme icon to set or replace a key. Manual keys override the clip.

Viseme names seen in Reallusion docs: Ah, B_M_P, EE, Ih, Oh, W_OO; the full CTA list is not confirmed. Mouth-shape counts are not confirmed either: a user report says 16 choices in the editor but 9 mouth sprites in the PSD, and a forum summary says 15 mouth sprites (second-hand). An **Expressiveness** slider scales mouth opening when the mouth is in Smooth Mode. A clip-level smoothing or strength control is not confirmed for CTA.

**360 Head Creator** (Composer > Modify > 360 Head Creator).

- Modes: Quick (4 points; Quick Head Turn Setup with Maximum Angle 0-90 per direction, automatic masking and layering), Normal (9 points), Advanced (up to 25 points).
- Each angle point stores, per facial sprite: transform, deform lattice (16 points by default, also 3x3, 2x2, and a Perspective mode with 8 points), sprite choice, layer order. The face mask is global.
- The Weight button shows dotted lines: the thresholds where layer order or sprite switch flips. Drag them.
- In-between angles are generated linearly; add points if volume collapses.
- Template heads turn 45 degrees up and 30 down.

**Animating a head turn.** Head keys live on the Head track and are set in the Face Key Editor or recorded by Face Puppet. The feature page names a **Head Turn Gizmo** ("guide the head direction using mouse cursor"). A user report says the Morph tab has "Head Rotate" and "Head 3D Move" icons and that from 5.3 the head is moved with a separate gizmo. Gizmo layout and a "Face 3D angle pad": not confirmed. A plain G3 head is "rotatable with visual flaws".

---

## 4. Motion library and templates

**Content Manager > Animation**: Motion (2D and 3D), Perform (motion plus expression plus voice), Face, Action Menu, FFD Motion, Elastic Motion, puppet profiles. Double-click or drag onto the character; the clip lands at the current frame.

**Motion Pilot** (5.2; Animation menu, right-click, or toolbar). Sections:

- **Transform**: Move (X, Y, Z sensitivity), Rotate, Scale. **Face Cursor**: *Flip* (mirror when the cursor reverses) or *Turn (Override Rotation)*. "Set Forward Angle" tells it which way the art faces.
- **Wave**: Move, Rotate, Scale Amplitude with min/max ranges, Tween (Linear, Noise, Random Cyclic, Step), Loop Duration in frames. Presets named "bounce" or "squash" were not found in the manual.
- **Motion**: Blend Motion with a loaded motion file, played by mouse movement (Speed, Reverse Animation, Move in Place) or by click (Click to Play, Click to Loop).
- **Flock**: leader plus followers, delay None / Uniform / Random.
- **Puppet Settings**: Lazy Mouse, Cursor Start Position, Blend with current motion (multi-pass recording), Transform Key Optimization.

Press Preview or Record, then `Space`. Recording writes Transform keys, Flip keys and a Motion clip.

**Puppet Stage** (5.3): motion cards fired by hotkeys (Play on Trigger, Loop on Trigger, Unwind on Retrigger), usable together with Motion Pilot.

**3D motion import** (G3 Human only).

1. Drag a 3D motion onto the character; the Import 3D Motion panel opens with a linked 3D dummy.
2. Set Camera Projection to match the character's facing: front 0, front-side -45, side -90, back-side -135, back 180.
3. Optional: Lock to Hip, Root Motion, **Flip Body**, Enable Z Axis (strength default 300).
4. Apply to Timeline.

**Motion retargeting.** Clips carrying "motion bone" data show yellow. Right-click > Motion Retargeting: Align to Motion Bone Pose, Scale Motion Bone, per-part match sliders 0-100 for hands, feet, toes. Bone-length differences are rescaled automatically. Works for Human, Quadruped, Wings, Spine; not for free-bone characters.

**Spring** (5.0). In Composer, add bones, open the Spring Editor, select a start bone, **Assign to Group** (Include Child Bones). Each group has a preset or its own Bounciness, Speed, Gravity, clockwise and counter-clockwise limits (up to 180 each), Translate, Stretch, Squash. On stage the spring reacts to any motion. Key On / Key Off per group; right-click a spring key > Sample Spring Key bakes it to keys.

**FFD** (5.0). FFD Editor shows a lattice around the object. Pick a preset (109 in six categories) or drag points; each change at a new frame is an FFD key. Additive blending, mirror, flip, intensity, Average, Align to Root, Reset. FFD motion clips have FFD Clip Intensity; objects have their own FFD Intensity; the two multiply.

**Secondary motion** is spring bones plus FFD plus Motion Pilot waves.

---

## 5. Character structure the animation relies on

- **G3 rig**: bones over one image or separate parts. The image is triangulated and weighted by distance to bones.
- **Templates**: Human, Animals (quadruped), Spine, Wings; each shares one fixed bone structure, so motions are interchangeable within a template. Free Bone has any structure and no shared motions.
- **Bone names** confirmed from manual text: `Hip`, `LHand`, `RHand`, `LHand_Nub`, `RHand_Nub`, `LFoot`, `RFoot`, `LToe`, `RToe`, plus arm, forearm, shank, neck and head parts. Full list and hierarchy: not confirmed.
- **File structure**: PSD folders `RL_Bone_Human`, `RL_Talking_Head`, `RL_Image` (v2 names end in `V2`). Per-angle sub-folders exist only for head features.
- **Facing**: a G3 body has one fixed facing. Library variants: `_F` front (0), `_S` side (45), `_S2` side (90), plus back-side (-135) and back (180). There is no body angle switch for G3. Angle keys (`[` and `]`, 45-degree steps, ten angles) exist only for G2.
- **Ways to turn a G3 character**: object Flip key, Flip Hip, Flip Body on 3D import, the 360 head, or swapping the character.
- **Layer order**: initial order set in Composer's Layer Manager (`F6`); changed over time by Layer keys.
- **Render Style** (`R`) recolours vector characters. No timeline track for it is documented.

---

## 6. Scene level

**Camera.** Camera Editor lists Preview (not keyable), Switch, and custom cameras (`+`), each with a hotkey 1-9. A camera has Transform keys, Lens keys and Link / Unlink keys (follow an object). Cuts are switch keys on Project > Camera > Switcher, set with "Set Camera Switch Key". `O` toggles perspective and orthographic.

**Props.**

- Whole prop: Transform, Flip, Visible, Link, Opacity, FFD, Spring.
- Per sprite, in the Prop Key Editor (`K`): Transform, Deform (9-point box), Opacity. Tracks `*_T`, `*_S`, `*_D`, `*_O`.
- Sprite Editor for switches; Layer Editor for order keys.
- Elastic Motion templates (Entrance, Emphasis, Exit) arrive as green clips; double-click opens the Elastic Motion Editor.

**Paths.** Moving an object at two frames creates a green transform path (Curve or Linear). A Motion Path (5.2) is a separate drawn object: Create Path, click points, right-click to finish. Attach with right-click > Path > Pick Path, then key **Progression** 0-100 in Path Properties (200 runs it twice). Follow Path aligns an axis to the tangent; Offset keys add on top; Detach from Path writes a release key.

**Action Menu.** Right-click a character > Action Menu (`A`) lists commands stored in the character. The Action Menu Editor adds motion, face, perform or FFD files with `+`; `F2` renames. Choosing a command makes the character perform it (clip placement at the current frame is inference). The menu saves with the character and can be saved alone to the library.

---

## 7. Main shortcuts for animating

| Action | Key |
|---|---|
| Timeline | `F3` |
| Play or pause | `Space` |
| Previous, next frame | Left, Right arrow |
| Start, end frame | `Home`, `End` |
| Next, previous key or clip | `Tab`, `Shift+Tab` |
| Add key | `V` |
| Break clip | `Ctrl+B` |
| Copy, cut, paste, delete | `Ctrl+C`, `Ctrl+X`, `Ctrl+V`, `Delete` |
| Set start, end marker | `Ctrl+[`, `Ctrl+]` |
| Zoom timeline | `+`, `-`, `Alt`+wheel |
| Rescale selected keys | `Ctrl`+drag box |
| 2D Motion Key Editor / Face Key Editor | `K` / `Ctrl+K` |
| Face Puppet | `Ctrl+U` |
| Sprite Editor / Layer Editor / Lips Editor | `S` / `L` / `J` |
| Action Menu / Render Style | `A` / `R` |
| In key editor: the five IK options | `1`-`5` |
| In key editor: lock end effector | `Ctrl`+click bone |
| In key editor: move one bone only | `E`+drag |
| Face Puppet record | `Ctrl+Enter` |
| Replace clip from library | `Alt`+drag template |
| Camera zoom, pan, roll | `Z`, `X`, `C` |

---

## Sources

Manual base: `https://manual.reallusion.com/Cartoon-Animator/Content/Resources/`

- 5.0/01_Welcome/Welcome.htm
- ENU/09_Timeline/Introducing_the_Timeline.htm
- ENU/09_Timeline/Animation_Timeline_Editing.htm
- ENU/09_Timeline/Animation_Tracks_for_Character_Head.htm
- ENU/09_Timeline/Motion_Tracks_for_G3_Characters.htm
- ENU/09_Timeline/Motion_Tracks_for_Props.htm
- ENU/09_Timeline/Motion_Layer_Tracks.htm
- ENU/09_Timeline/Clip_and_Key_Priority.htm
- ENU/09_Timeline/Clip_and_Key_Priority_Motion.htm
- ENU/09_Timeline/Transition_Methods_in_Tracks.htm
- ENU/09_Timeline/Time_Warp_for_Motion_Clips.htm
- ENU/09_Timeline/Speed_Loop_and_Blending.htm
- ENU/09_Timeline/Blending_Motion_Clips.htm
- ENU/09_Timeline/Breaking_Clips.htm
- ENU/09_Timeline/Align_Actor_Motion.htm
- ENU/09_Timeline/Removing_Motions_of_Body_Parts.htm
- ENU/09_Timeline/Replacing_Motion_Clips.htm
- ENU/09_Timeline/Collecting_Expression_or_Motion_Clips.htm
- ENU/09_Timeline/Multiple_Selection_Methods.htm
- ENU/09_Timeline/Show_Hide_Specific_Tracks.htm
- 4.2/09_Timeline/Sampling_and_Flattening.htm
- 4.2/09_Timeline/Clip_Sampling_Options.htm
- 4.4/09_Timeline/Setting-Project-Start-End-Frame-Markers.htm
- 4.0/09_Timeline/Motion_Retargeting.htm and its five sub-pages
- ENU/08_Animation/Body_Puppeteering/Introducing_the_Body_Key_Editor.htm
- 4.0/08_Animation/Motion_Key_Editor/Using_Constraints.htm
- 4.0/08_Animation/Motion_Key_Editor/Concepts_of_End_Effector.htm
- 4.0/08_Animation/Motion_Key_Editor/End_Effector_Rotation.htm
- 4.0/08_Animation/Motion_Key_Editor/Keeping_End_Effector_Angle.htm
- 4.0/08_Animation/Motion_Key_Editor/Stretching_Bone.htm
- 4.0/08_Animation/Motion_Key_Editor/Keeping_Bend_Direction.htm
- 4.0/08_Animation/Motion_Key_Editor/Setting_Lock_Keys.htm
- 4.0/08_Animation/Motion_Key_Editor/Striking_Character_Poses_with_Locks.htm
- 4.4/08_Animation/Motion_Key_Editor/Flipping-Hip.htm
- ENU/08_Animation/Motion_Key_Editor/Resetting_Methods.htm
- 4.2/08_Animation/Body_Puppeteering/Using_Hand_Pose_Editor_to_Switch_Bone_Hand_Gestures.htm
- 4.2/08_Animation/Body_Puppeteering/Using_2D_Motion_Key_Editor_to_Edit_Bone_Hand_Gestures.htm
- 4.2/03_Actor/Character_Types/Bone_Hand_for_G3_Character.htm
- ENU/08_Animation/Setting_Layer_Keys_for_Characters.htm
- ENU/08_Animation/Releasing_Layer_Keys.htm
- 5.1/08-Animation/Sprite-Switch-Animations.htm
- ENU/08_Animation/Releasing_Sprite_Switches.htm
- ENU/08_Animation/Making_a_Turn_by_Flipping.htm
- ENU/08_Animation/Facial_Puppeteering/Introducing_the_Key_Editor.htm
- ENU/08_Animation/Facial_Puppeteering/Setting_the_Head_Keys.htm
- ENU/08_Animation/Facial_Puppeteering/Setting_the_Facial_Keys.htm
- ENU/08_Animation/Facial_Puppeteering/The_Face_Keys_and_Sprite_Based_Head.htm
- ENU/08_Animation/Facial_Puppeteering/Setting_the_Eye_Keys.htm
- ENU/08_Animation/Facial_Puppeteering/Introducing_the_Facial_Puppeteering_Panel.htm
- ENU/08_Animation/Facial_Puppeteering/Multi_Layer_Recording.htm
- ENU/08_Animation/Facial_Puppeteering/Facial_Clips_and_Keys.htm
- ENU/08_Animation/Adding_Voice_to_a_Character.htm
- ENU/08_Animation/Add_Voice/Importing_Wav_files.htm
- 4.0/03_Actor/Head_Types/The_Concepts_of_360_Head.htm
- 4.0/03_Actor/Head_Types/4_Angle_Points_Settings_for_360_Head.htm
- 4.0/03_Actor/Head_Types/9_Angle_Points_Settings_for_360_Head.htm
- 4.0/03_Actor/Head_Types/25_Angle_Points_Settings_for_360_Head.htm
- 4.0/03_Actor/Head_Types/Deform_Settings_for_Angle_Points.htm
- 4.0/03_Actor/Head_Types/Layer_Order_for_Angle_Points.htm
- 4.0/03_Actor/Head_Types/Sprite_Switch_for_Angle_Points.htm
- 4.0/03_Actor/Head_Types/Customizing_360_Head_Expressions_with_Smooth_Mode.htm
- ENU/03_Actor/Character_Types/Character_Types.htm
- 4.0/03_Actor/Character_Types/G3_360_Character.htm
- 5.1/07-PSD-Out/PSD-Structure-Character.htm
- 5.1/07-PSD-Out/PSD-2.0-Structure-Character.htm
- ENU/07_PSD_Out/Grouping_Rules.htm
- 4.4/08_Animation/Using-3D-Motions/Importing-3D-Motions.htm
- 4.4/08_Animation/Using-3D-Motions/Introduction-of-Import-3D-Motion-Panel.htm
- 4.4/08_Animation/Using-3D-Motions/Camera-Projection-in-3D-View.htm
- 5.2/08-Animation/Object-Puppeteering/UI-Intro-for-Object-Puppet_Panel.htm
- 5.2/08-Animation/Object-Puppeteering/Flipping-Object-During-Puppeteering.htm
- 5.2/08-Animation/Object-Puppeteering/Turning-Object-During-Puppeteering.htm
- 5.2/08-Animation/Object-Puppeteering/Control-Setting-Tips.htm
- 5.2/08-Animation/Object-Puppeteering/Producing-Animation-with-Template-Only.htm
- 5.2/08-Animation/Object-Puppeteering/Puppeteering-Multiple-Objects.htm
- 5.3/08-Animation/Puppet-Stage-Animation/UI-Intro-for-Puppet-Stage.htm
- 5.3/08-Animation/Puppet-Stage-Animation/Common-Motion-Settings-for-Motion-Cards.htm
- 5.0/08-Spring/Quick-Guide-for-Spring-Effect.htm
- 5.0/08-Spring/Properties-for-Manual-Spring-Effects.htm
- 5.0/08-Spring/Setting-Spring-Keys.htm
- 5.0/08-Spring/Converting-Spring-Effects-to-Key-Frame-Animations.htm
- 5.0/08-FFD/Quick-Guide-for-FFD-Effect.htm
- 5.0/08-FFD/UI-Intro-for-FFD-Editor.htm
- 5.0/08-FFD/Applying-FFD-Motions.htm
- 5.1/08-FFD/Setting-FFD-Strength-on-Objects.htm
- 5.3/08-Animation/Camera-Animation/UI-Intro-for-Camera-Editor.htm
- 5.3/08-Animation/Camera-Animation/Creating-Camera-Switch-Effect.htm
- 5.3/08-Animation/Camera-Animation/Creating-Follow-Camera.htm
- ENU/08_Animation/Prop_Animation/Using_Prop_Key_Editor.htm
- ENU/08_Animation/Prop_Animation/Applying_Elastic_Motions_to_Props.htm
- 5.2/08-Animation/Path-Animation/Quick-Guide-Path-Animation.htm
- 5.2/08-Animation/Path-Animation/Differeneces-between-Paths.htm
- 5.2/08-Animation/Path-Animation/Setting-Position-Keys-on-Path.htm
- ENU/08_Animation/Action_Menu/Defining_Custom_Action_Menu.htm
- ENU/07_Accessory/Animating_Accessories_with_Character_Action_Menu.htm
- ENU/08_Animation/Transforming_in_the_Working_Area.htm
- ENU/08_Animation/Using_the_Opacity_for_Fade_In_and_Fade_Out.htm
- 5.0/10-Preference/Motion-Section.htm
- 5.2/01-User-Interface-Introduction/Main-Menu.htm
- 5.2/01-User-Interface-Introduction/Functional-Tool-Bar.htm
- 5.0/12-Keyboard-Shortcuts/Global_Shortcuts.htm
- 5.0/12-Keyboard-Shortcuts/Timeline_Shortcuts.htm
- 5.0/12-Keyboard-Shortcuts/Shortcuts_in_Editors.htm

CA4 manual, base `https://manual.reallusion.com/Cartoon_Animator_4/ENU/Pipeline/Content/Resources/`

- ENU/08_Animation/Motion_Key_Editor/Introduction_of_Motion_Key_Editor.htm
- ENU/08_Animation/Body_Puppeteering/Introducing_the_Body_Key_Editor.htm
- ENU/08_Animation/Body_Puppeteering/Using_Pose_Mode_FK_and_IK.htm
- ENU/08_Animation/Body_Puppeteering/Default_Pose_and_Absolute_Key.htm
- ENU/08_Animation/Turning_the_Character_with_Angle_Keys.htm
- ENU/09_Timeline/Motion_Tracks_for_G1_G2_Characters.htm
- ENU/08_Animation/Facial_Puppeteering/Recording_Blinking.htm
- ENU/04_Talking_Image/G2_Plus_Facial_System/G2_Plus_Facial_System.htm

Other pages read

- https://www.reallusion.com/cartoon-animator/inverse-kinematic.html
- https://www.reallusion.com/cartoon-animator/puppet-animation.html
- https://www.reallusion.com/cartoon-animator/360-head-creator.html
- https://www.reallusion.com/cartoon-animator/talking-head.html
- https://www.reallusion.com/cartoon-animator/spring-animation.html
- https://www.reallusion.com/cartoon-animator/2D-character-animation.html
- https://manual.reallusion.com/motion-live-2d/cta/facial-mocap/recording-audio-and-lipsync-animation.htm
- https://www.reallusion.com/crazytalk/help/CrazyTalk7/UserManual/09_Timeline/Animation_Tracks_for_Character_Head.htm
- https://www.reallusion.com/FeedBackTracker/Issue/Visemes-are-incorrect (user report)
- https://www.reallusion.com/FeedBackTracker/Issue/Head-3D-Move-and-Head-Rotate-function-do-not-work-in-Face-Key-Editor-Morph-since-CTA-5-3-release (user report)
- https://www.reallusion.com/FeedBackTracker/Issue/Rotation (Reallusion support reply)

Seen only as a search-result summary, page itself blocked: forum.reallusion.com "How many sprites for each character" (15 mouth, 6 eye, 30 hand sprites).
