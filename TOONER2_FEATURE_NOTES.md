# Tooner 2 - reference notes for the next feature round (owner's Cartoon Animator references)

STATUS: PLAN WRITTEN -> `TOONER2_FEATURE_PLAN.md` (2026-12-05), waiting for the owner's approval. Do NOT start building until the
owner says so. New references still go into this file.

How references arrive: screen recordings (mp4) are read as frames with ffmpeg (fps 1/2 or 1/3, tiled 2x2) - this works well.
YouTube links do NOT work from the cloud container (YouTube answers "Sign in to confirm you're not a bot"); reallusion.com pages can be
read with curl (allowed hosts on the Default environment: youtube, i.ytimg, www.reallusion.com, manual.reallusion.com).
Small screenshots (e.g. 315 px wide) only show headings - ask for full size or a scrolling screen recording.

## References received so far

### 1. FFD Enlivening Moves (page www.reallusion.com/ContentStore/CTA/Pack/FFD-Enlivening-Moves/)
- 140+ FFD (free-form deformation) motion clips for ANY object: a picture, a prop, a character; text / logos (motion graphics).
- Human-like moves: in-and-out, acting, emotions. FFD presets + your own keys on the timeline = squash & stretch, anticipation,
  exaggeration (12 principles). The same motion with a different FFD = a different feel.
- How-to topics on the page: customise FFD clips and apply them to motions; add SPRING dynamics on an FFD.

### 2. Free-Bone Tools (video "CTA - Free-Bone Tools", owner's mp4, 1:43)
- Bone Editor panel: Edit Bone (toggle); Bone Tools = Add Bone, Add Pin, Align, Connect, Duplicate, Mirror, Break, Insert, Reduce,
  Remove, Clear All; Preview (test pose inside the editor); Mesh Subdivision = Show Wireframe, Affect All Layers, Area (Mask),
  Density low-high, Expand low-high, Alignment low-high. Top bar: Freeze Pose, Preview, Show Bone, bone colour / size / opacity.
- Pins = red dots that define the FIXED area (pigeon's feet stay planted while the body bends).
- Works on ONE flat picture (pigeon, a photo, an old painting): the picture becomes a triangle mesh, bones bend / stretch / squash it.
  Captions: Single Bone Control, Define Fixed Area, Subdivide Surface for Smooth Animation, Easily Stretch / Squash / Bend,
  Multiple Bone Structure (scarecrow, 16 bones), Detailed Performance for Custom Shapes, Segmented Body Parts,
  Mask Separate Bone Layers, Absolute Animation Freedom, Use Similar Steps on Talking Characters.
- Mask Editor: paint a mask to split one picture into bone layers (the mummy's arm passes in front of its body): brush / eraser,
  Size, Hardness, Strength, Feather, Clear, Mask colour, Remove Background, Mask opacity, Auto Apply Mask, Apply, Switch View.
- Layer Manager: layers with their bones nested (Bone_1..n), visibility / lock per row.
- Talking painting: bones on a portrait, then ready-made face / perform animations from the Content Manager.

### 3. Spring Bones (page reallusion.com/cartoon-animator/spring-animation.html, owner's screen recording)
- Spring physics for any object; reacts automatically to primary animation: keys, motion data, facial puppet, live mocap.
- Characters (horse tail + mane, seal body), props & accessories (bow ribbons, skirt with bones round the hem, swinging bag,
  balloon, flowers, beer foam).
- Chain-react groups: separate items linked into one structure with branches (plane formation, burger layers); how tightly or
  loosely they are attached.
- 10 presets from stiff to rubbery, hefty to wispy; dedicated spring GROUPS (several settings on one object via bone chains);
  fine-tuning: bounciness, speed, gravity, rotation angle limits, squash and stretch.
- Spring bone structures: 20 typical settings; 28 samples + templates (14 each): Arrow, Arrow_Dummy, T Type, T Type_Dummy, X Type,
  X Type_Dummy, Trident, U Type, Z Type, Round, Multiple Pieces, Multiple Pieces_Soft, Overlapping, Hanging; samples: octopus, plant,
  beard, butterfly, wings, bow, jelly, cone hat, bubble, plates, burger, cap, feather. "Bone structure vs spring behaviour".

### 4. 2D Character Creation (page reallusion.com/cartoon-animator/2D-character-creation.html, read as text)
- 3 steps: import & rig characters from images / photos -> Sprite Editor manages several sprites per part -> animate with the motion library.
- Rig from images: the 2D Bone Editor (see item 2): align bones along the image shape, pins constrain areas to bones, subdivision
  topology for smoother bending. Spring bone creation (item 3).
- Mask Editor: cut one image into separate sprite layers (colour threshold, lasso, brush; opacity, feathered edges) -> animate the
  body parts separately, set their layer order.
- Sprite Editor: several sprites per body part (hand gestures, mouth shapes); import new / replace sprites.
- Layer Order Manager: change a sprite's draw order (one hand in front / behind the body); select several parts and drag them together.
- Sprite Sequences: smooth transitions for gestures, eye moves, lip sync; import SVG / PSD / bitmap sequences; loop, play once, or split
  into single sprites. "Sprite & Smooth hybrid" (v5.33): sequences work with Smooth Mode (vector shapes transform / deform between them).
- Character templates: fully face + body rigged templates sharing bone structures with the motion library.
- Motion library: Human (loops as Start 1S / Loop 2L / End 3E; F = front motion, S = side motion), Quadruped (dogs, cats, horses),
  Spine and Wings (bend, jump, roll, crawl like a snake; motion pairs for flapping wings, walking legs, floating arms).
- Custom templates for free-bone characters: new bone structures for new species that SHARE the same motions (green T-Rex -> red dragon,
  same performance).
- Animated accessory system: apply an item to a body part (hat -> head, watch -> arm); build an accessory from several props;
  right-click menu triggers its animations; animations with the same name are grouped and play together; each sub-prop separately too.
- Quick Perform List: right-click Action Menu with frequent "perform" motions (voice, facial expression, body movement), user-editable.
- G2 characters: up to 10 angles, flat 2D and 3D-dimensional motions.

### 6. 360 Head (page reallusion.com/cartoon-animator/360-head-creator.html as text + 2 owner mp4s:
###    "360 Head Creation: 360 Animation Controls and Timeline Editing" 1:12, "2D Art 3D Power - 360 Head Creation & Performance" 4:12)
- Head creation: 2D art turned into a 3D-style head with up to 360 deg of turn; Photoshop round trip (and vector pipeline).
- Quick Setup, four angles: "Quick Head Turn Setup" dialog = a cross (up / down / left / right points), Maximum Angle (e.g. 90 / 34),
  Auto settings: Masking, Layering; Preview / Apply. Automatic perspective LAYER arrangement (ears / hair go behind or in front per angle).
- 360 Head Creator panel: "Angle Layout" grid of points (3x3 = nine angles; up to 5x5 = 25 points; Free Angle = add points anywhere,
  horizontal + vertical turn). Per angle point, for each sprite: Transform (move / scale / rotate; Shift = move the selected element,
  "Move Element"), Deform (FFD cage: Default, 3x3, 2x2 = perspective correction ... 5x5 = precise shape; Control Point / Perspective),
  Sprite (Add / Remove / Flip / Delete: change the drawing at that angle, e.g. a new ear sprite seen from the side). Mask-out features
  outside the face (masked view) to create the 3D illusion. Tools: Copy / Paste angle definition, Mirror (one side to the other),
  Onion skin (neighbouring angle as reference), Average (two selected points), Preview On, Reset, Clear.
  Layer Manager: the head's sprites (eyes, brows, nose parts, mouth, ears L/R, front / back hair, face, colour) with visibility / lock.
- Decorative elements: any extra sprite (bird's beak, feather patterns, highlight / shadow layers) turns with the head base.
- Depth: several image layers for one feature (the hog muzzle: Nose_1..4) turn at different rates = depth. Hierarchy by NAMING
  (parent>child, e.g. "Nose>Nose_1"); PSD template with angle layers (Center, CenterLeft, Left, CenterRight, Right) for sprite swaps;
  the creator can send the angle setup back to Photoshop as new layers.
- Facial Animation Setup: Guide face + Face Part picker + Expression list; per expression: Deform (FFD, mirror, control area,
  increase / decrease strength) or Transform; Smooth Mode = very smooth blendshape-like facial animation (v5.33: with sprite sequences).
- Face Key Editor: tabs Morph (click a region on a 3D guide head, drag to set the expression), Template (expression list), Transform,
  Deform (FFD on face parts, Default / 3x3 / 2x2); "Head Rotation Gizmo" checkbox; Default Key, Detail Settings = morph sliders by
  Brow / Eye / Nose / Mouth (eye squint, enlarge, angry, cheek raise, smile close, blink - left / right each; nose flank raise; lips
  smile / drop / tuck, mouth open) + Weight (brow, eyes, nose, mouth) + Expression strength, Reset; Transform list = the face's sprite
  tree (Left Brow, Right Brow, Left Eye, Right Eye, Nose > Nose_Left > beard_Left ...); Reset Sprite / Reset All / Default Pose.
- Head Turn Gizmo: a round target on the canvas - drag it to point the head (left / right / up / down), drag its rotation handle for
  nodding / tilt; keys go on the timeline (Facial Clip rows: Head, Face, Eye, Face Motion).
- Face Puppet: Face Animation Profile (human / cat / dog / horse...), Full Face Control presets, Solo Feature Selection (click regions on
  the 3D guide head), Head Movement toggles; Preview / Record with the mouse (Space stops), "Blend data on next recording".
  Also live face mocap (webcam) in the later part of the video.
- Assets: 360 facial features and hair assets (Content Manager: Head / Face / Brow / Eye / Morph Eye / Nose / Mouth / Morph Mouth / Ear /
  Hair / Smooth Accessory) - mix and match a new look; "360 Face Tool, 360 Hair Tool, 27 sample characters".

### 5. Earlier links (titles only - YouTube blocked)
- i2h3wJMCGkk "CTA - Free-Bone Tools" (= item 2, received as mp4).
- YsCC8f-w-O0 "CTA - 360 Head Creation: Jump Start from Four-Angle Quick Setup" (= item 6, received as other videos + page).
- 66BaGsnZQMQ "Convert 3D motion to 2D character animation" - 3D pose widget with bones + motion library. NEEDS the video / page.

### 7. Character animation editing (page 2D-character-animation.html + owner's screenshot + mp4 "CrazyTalk Animator 3 Tutorial -
###    Basic Motion Clip Editing", 14:20, read as frames every 15 s)
- Page: drag 2D and 3D motions from the library; Key Editing with Body Motion (sample motion clips into editable keys, target body
  parts like head / legs, optimise keys); Motion Curve Editor (pose keys + curve motion); Spring animation; Exaggerated animation
  (squash & stretch, anticipation, follow-through); IK / FK control (fluid body motion or precise interaction with props).
- Video (the timeline as CLIPS): drag a motion from the Content Manager (Animation > Motion > G3 Human > Elastic Folks Front / Side >
  Emotion, Idle & Talk, Move, Perform; G3 Animals, Spine, Wings, Free Bone...) onto the character -> a CLIP block on the "Motion"
  track. Motions come in 3 parts: (1S) Start, (2L) Loop, (3E) End (Laughing 1S/2L/3E, Thinking, Dance...) - chain them; the loop part
  can be stretched / repeated. Track bar buttons: Collect Clip, Transform, Flip, Visible, Link, Opacity, Motion, Face; rows Motion,
  Transform, Sprite, Layer. Clips: move, trim, blend / overlap between clips, "Speed & Looping" (drag a clip's end to loop / change
  speed). Each clip shows "Transition Curve: Linear, Time Warp: Linear". "Time Warp vs Transition Curve": TIME WARP = easing INSIDE a
  clip (its own timing); TRANSITION CURVE = how it blends INTO the next clip. Both use the same 18-curve picker: Accelerate,
  Decelerate, Smooth, Pause and Move, Gain momentum before move, Damping, Gain momentum and damp, Stutter start, End in a bounce,
  Stuttering start and end, Elastic start and sudden end, Sudden start with elastic end, Elastic start and end, Step, Linear (+
  Strength slider).

### 8. Exaggeration / FFD (page exaggeration-animation.html + owner's screen recording) - completes item 1
- FFD = a lattice box around the object (shown 4x4 / 5x5 grids, may be bent / perspective); move lattice points (several at once,
  intensity); an FFD key is added on the timeline automatically when you move points; transition curves between FFD keys.
- 109 FFD presets in 6 categories: Basic (centre-out, round expansion, single-sided scaling, perspective, centre rotation, rippling),
  Squash and Stretch (every direction, with "stay stationary" and "volume preservation" options; 36 of them for existing motions),
  Sheer (velocity: speeding off, sudden brake), Convex & Concave (distort shapes) ...; one click applies.
- Save custom FFD animations as FFD CLIPS for any character / prop; FFD intensity slider (0 = off without deleting; v5.1 overall
  intensity so characters sharing one FFD clip get different elasticity); ADDITIVE = stack several FFD effects; G3 human motions with
  adjustable FFD built in. FFD animation library: drag onto photos / vector art - objects breathe, doze off, jump, emote
  ("Enlivening Moves 140+" pack, "Exaggerated Motions" G3 + FFD pack).

### 9. Other Cartoon Animator pages (read as text, 2026-12-05)
- 3D motion -> 2D (3d-motion-to-2d-animation): import 3D motions (bvh / fbx) and PROJECT them on 2D characters; "Projection Angle"
  switches the character angle (one 3D motion -> many 2D angles); hands / fingers / toes transfer; Foot Contact (feet firmly on the
  ground or on the toes), Ground Offset slider; Align Motion (blend several motions, keep moving forward = side-scroller); Flip Body
  (simulate a 3D body turn); Z-axis movement (forward / back, with camera perspective); Lock to Hip (camera follows the character's
  angle); Foot Rotation (on for side view, off for front view); mirror motion; several characters at once.
- Motion Link (motion-link/): live link from iClone (3D) - 3D dummy characters drive 2D characters in real time, projection angle,
  flip body, Z-axis, record; motion puppet sliders, hand gestures, Human-IK (tip-toe, reach target, solid floor contact); one coloured
  dummy per character. [Tooner equivalent idea: the 3D pose widget = an in-app 3D dummy.]
- Motion Pilot (puppet-animation): live MOUSE puppeting + record (no timeline): Transform (move along axes, rotate, size, auto flip /
  turn), Wave (frequency, amplitude, noise, sync to cursor speed), Motion (frame sequences driven by cursor speed / direction, flick =
  flip / reverse; Click to Play, Click to Loop), Flock (leader + followers, sequences, uniform / random delays), Move / Tempo / Trigger /
  Path; lazy mouse; 240+ assets, 50+ samples / templates.
- Puppet Stage (trigger-animation): hotkey-triggered motions / expressions / VFX / props / backgrounds, opacity fades, mouse-led
  movement, live lip-sync + face tracking, head-driven body movement, steer walks / runs with the mouse, flocks; Camera Switcher
  (stored shots on hotkeys, target tracking); VTuber / live streaming.
- Camerawork: Camera Control Panel - saved shots, live preview, camera switch keys (own track), target tracking / roaming toggle,
  truck, lens zoom, dolly zoom, chase cam with damper (inertia).
- Talking head: animate photos / drawings / vectors: align control points to facial features (morph) or swap sprites with FFD
  transitions; audio lip sync (WAV or built-in recorder), text-to-speech, webcam / iPhone face tracking.
- Motion path: draw Bezier paths or turn mouse / puppet movement into a path; linear / smooth; objects follow with speed keys,
  orientation and offset; several objects on one path; 16 path templates with keys.
- Mocap (motion-capture-animation): face (webcam / iPhone), hands (Leap Motion, gloves), body (Perception Neuron, Rokoko, Xsens);
  multi-pass recording (layer face onto body etc.), mask body parts when blending motions; head-driven body movement.
- PSD pipeline: PSD templates (G3 character, folders per body part with bone labels) -> auto-rigged characters; check bone
  structure; round trip to Photoshop (edit, colour, filters; animation kept); 360 head angle layers; parent>child layer naming;
  scenes from PSD layers with Z-depth parallax; bone hand templates (move dots to finger joints); export poses as layered PSD.
- Vector pipeline (vector-animation-maker): SVG import (Illustrator, Affinity, CorelDRAW, stock SVG), infinite resolution; Colour
  Groups (group colours / opacity, change a whole character's palette), show / hide segments for outfit variants (long / short
  sleeves); SVG G3 character template; round trip with Illustrator / Affinity.
- 2D assets: 1,700+ embedded assets, AI smart search; G3 vector actors with colour groups; standard skeletons (human, animal, spine,
  wing); FFD adjustable for 2D motions; elastic motions + prop motions for static objects.

### 10. 3D motion -> 2D (owner's page recording + 3 mp4s: "Apply 3D Motions for Multi-angle 2D Performance" 1:23, "Create Perfect
###     Side-scroller Animation" 0:58, "Transfer Hand, Body and Toe Animation" 1:32) - completes the item 9 page notes
- Characters: "Dummy for 3D Motion" actors in 5 angles (Front, Front Side = 3/4, Side, Back Side, Back) or any G3 character / robot.
- Import 3D Motion panel (one per selected character, "Link Activated" = live preview on the 2D character while you change settings):
  Name; a small 3D VIEWPORT with the 3D skeleton (blue / orange / green limbs) on a grid floor + camera buttons (home, ground, zoom,
  orbit); transport (speed 0.5x / 1x / 2x, play / pause = Space, loop, frame); tabs:
  * Projection: Camera Projection slider -180..180 (ticks -180 -135 -90 -45 0 45 90 135 180) = from which side the 3D motion is seen
    (one motion -> any angle: front dance, -90 side walk, -45 three-quarter...); Lock to Hip (the projection camera follows the hip
    turn, avoids broken projections in spins); Motion: Ground Offset slider (lower / higher root = different walking styles: crouched,
    bouncy), Hand Contact, Foot Contact (feet stay on the floor / tiptoe), Root Motion, Flip Body (smooth rotation: the 2D body swaps to
    its other side drawing as the 3D body turns).
  * Body: Motion Offset sliders Neck, Torso, Hip (amplify / reduce the performance, e.g. a deeper bow); Enable Z Axis + amount (move
    toward / away from the camera = scale); Foot Rotation (on for side view, off for front view); Back Character (the back angle for
    backward walking).
  * Hand: Left Hand / Right Hand sprite choice (open hand, side hand...); Auto Hand Flip.
  * Camera Tracking; Reset; Apply to Timeline (writes keys / a motion clip); Create Character (for dev).
- Then: 2D Motion Key Editor to fix single bones ("reposition bone to key frame motion"; Image View / Hierarchy View of the body with
  joint dots; Constraints: End Effector Rotation, Keep End Effector Angle, Stretch Bone, Keep Bend Direction; Reverse Joint Angle;
  Flip Hip; Set Key Options: Full Body / Selected Part; Set Key; Reset; Ctrl + click locks an end effector, E = move a bone alone).
- Timeline right-click on clips: Cut / Copy / Paste / Delete / Break, Select All Clips, ALIGN (to a chosen bone: Hip, LFoot, RHand...)
  and Align Whole Clips (the next clip starts where the last left the character = no sliding back), Reset Pivot, Reset Speed, Remove
  Motion, Sample Motion Clip (clip -> editable keys), Flatten Motion Clip, Rename / Import / Export, Transition Curve, Time Warp,
  Motion Retargeting.
- Side-scroller recipe: apply a 3D motion (library of .rlmotion files, e.g. sneak walk start / loop / end, rope walk, archery, sword),
  projection -90, Camera Tracking on, Motion Offset, disable Z, speed up, Align the clips, Flip Body for turning, depth by changing
  characters' Z (scene parallax).
- Sprite Editor per body part (Body / Face tabs): angle sprites (Foot_0, Foot_45, Foot_90, Foot_45_R...) chosen automatically by
  the projected angle.

### 11. Motion Pilot (puppet tool) (owner's screenshot + page recording; mp4s "Motion Pilot - FLOCK fish" 0:52, "Motion Pilot - Autumn"
###     0:25, "How to Blend Animated Effects & Trigger a Motion with Mouse Operation" 7:17) - completes the item 9 page notes
- Idea: select one or more objects (props, images, SVG, free-bone actors, G3 characters), move the MOUSE, everything is computed live;
  Preview (Space stops) or Record (writes keys / clips while you perform). No timeline needed.
- Motion Pilot panel, collapsible sections:
  * Transform: Move (X / Y / Z factors -> how far the object follows the cursor per axis, Z = depth), Space (Local / World),
    Rotate (R amount), Scale (W / H, Uniform Scale), Face Cursor (Flip = mirror to face the way it moves, or Turn = override rotation,
    + Smoothness 0..100, "Set Forward Angle" = which way the art points), Reset All.
  * Wave (autonomous motion while puppeting): Move Amplitude X / Y / Z (offset + amplitude each, lock buttons), Space, Tween (Linear,
    ...), Loop Duration (frames); Rotate Amplitude (angle, tween, loop); Scale Amplitude (W / H, lock ratio, tween, loop); Use Mouse
    Movement (wave speed follows the cursor speed: faster mouse = faster wave).
  * Motion (frame sequences / animation clips): Blend Motion (pick a clip: a walk / run loop, a sprite sequence, an elastic motion,
    an FFD motion) + Move in Place; Use Mouse Movement (clip plays at cursor speed, Speed slider, Reverse Animation = flicking back
    plays it backwards / flips); Use Mouse Click (Click to Play once, or Click to Loop on / off).
  * Flock Settings: Leader Object (pick), Follow Delay Type None / Uniform / Random, Delay Time (frames; Random = min..max),
    "Apply to Selected Objects" (followers copy the leader's movement with the delay = school of fish, falling leaves stream, fireflies).
  * Puppet Settings (popup): Lazy Mouse (0..n: the object trails the cursor smoothly), Cursor Start Position (Object Pivot / Viewport
    Center), Blend with current motion, Transform Key Optimization (fewer keys when recording).
- Examples in the videos: a school of fish led by one fish (uniform / random delays), autumn leaves with a pivot moved for different
  spins + a leaf-turn sequence blended in, a walking G3 character steered by the mouse (walk loop at cursor speed, flips to face the
  way it goes), a dog run cycle, fireflies fading in on click (elastic "Fade In"), a skier waving with Wave (move amplitude, loop 12
  frames), image sequences (a 4 / 8 / 12 sprite number, a flame from 4 PNGs) driven by the mouse; 240+ puppet assets, Puppet & Path
  feature reference, "Puppet Gems" pack. Free-bone puppet samples: blue fish, bird, phoenix, pumpkin bat, snail, scarecrow, spider.
- Tooner 2 today: Motion record (A2, Shift+R) = drag ONE object, the playhead runs, the path becomes keys (smart / smoothing / auto
  orient). Missing vs Motion Pilot: axis factors / rotate / scale by cursor, face-cursor flip, wave layered on top, clips driven by
  cursor speed or clicks, flocks with delays, lazy mouse, puppeting several objects / characters at once.

- OWNER (2026-12-05): Motion Pilot is broader than the videos show - opacity, position, rotation, character POSE, animations, PATH
  animation and FFD can ALL be driven by mouse movement, and clicks can fire different actions.
- Proposed design (answer to the owner, not built): a general "mouse driver" = per object a list of MAPPINGS
  input (cursor x / y, offset from the object, speed, direction, distance, click / hold / release / double-click, wheel) ->
  shaping (range, curve, smoothing / lazy mouse, dead zone, invert) -> ANY keyable property (Tooner's getProp / setProp already
  reaches t.*, opacity, rig.* bones / view / root, face.*, modifier params, path progress, later FFD + clip time). Presets bundle
  mappings (Follow cursor, Face cursor, Wave, Walk at cursor speed, Look at cursor, Reach for cursor (IK), Click to play, Scrub along
  path, Squash on speed (FFD), Fade on click, Flock). Live Preview, Record = keys at real time with key reduction (Motion record code).

### 12. Motion Pilot on SCENERY (owner 2026-12-05) + "Cartoon Animator has a 3D world"
- Owner wants mouse-driven scenery: waves / ripples / rain, fire / particles, trees + grass in a mouse wind, click = shake, camera
  wiggle noise, moving clouds, lights shimmer / flicker / intensify, fake physics (gravity, fracture, throw).
- Tooner 2 already has (to be driven by the mouse driver): Wind modifier + plant sway, Wiggle, Wave, Orbit, Path follow, Flicker,
  Blink, Freeze, Shatter (shards / voronoi / chunks / bricks / splinters / dust, impact point), physics modifiers (Gravity, Air flow,
  Drag, Spring, Buoyancy, Attractor / repulsor, Vortex, Collision & bounce), fire + water generators, lights, 3D camera, camera keys.
  NOT built: particles (rain, snow, sparks, smoke, embers) = VFX mode is still a placeholder ("Stage 7"); water ripples from a point.
- Two kinds of mouse control: (1) drive a SETTING (cursor speed -> wind strength, x -> direction, hover distance -> light intensity,
  click -> shake burst); (2) the mouse as a FORCE / EMITTER in the scene (a swipe = a gust that travels along the cursor path through
  the grass; ripple rings where the cursor touches water; rain / sparks emitted from the cursor; cursor = magnet / blower; click =
  shatter at that point; drag-and-release = throw with the mouse's velocity).
- Design rule: record the PERFORMANCE (cursor path + clicks, sampled per frame) as a track in the scene and compute every effect from
  it, so scrubbing, playback and export stay identical (physics needs deterministic impulse events, not live-only state).
- 3D world: Tooner 2 already has one (C2b + world/: 3D street / lakeside / campsite templates, buildings, tents, benches, fences,
  roads, 3D lake with reflection, keyable 3D camera, characters standing in it). Cartoon Animator's 3D world: NOT yet seen - ask the
  owner for its page / video to compare.

### 13. Cartoon Animator's 3D view (owner's screen recording of the 3d-motion-to-2d page, 0:25)
- "2D Motion with Z-axis": Import 3D Motion > Body > Enable Z Axis + amount (300, 600): the 2D character walks toward / away from the
  camera and gets bigger / smaller as it comes closer (true depth, not a scale key).
- "Check the result in 3D view": a toolbar button turns the stage into a 3D VIEW of the same scene: every 2D layer is a flat CARD
  standing in 3D space (the character card, the white backdrop / wall cards), a grid floor, free orbit of the view camera; the selected
  card shows a 3D move gizmo (X red, Y green, Z blue arrows + plane squares) to place it in depth. Toggle back = the normal 2D camera
  view. Used to check that the character really moved in depth and where it stands relative to the background layers.
- Tooner 2 today: Depth view (ui/DepthView.tsx, optional strip under the canvas: top-level layers as cards seen from the SIDE, drag a
  card = change its parallax depth / stacking) + the real 3D world for world objects and characters on the 3D stage (C2b) + a 3D gizmo
  for shape layers (14F in Tooner Studio, not Tooner 2). Missing: an orbitable 3D inspection view of ALL 2D layers as cards with a 3D
  gizmo, and "Z-axis" depth movement for library / 3D motions.

### 14. Face setup: Sprite Sequences + Smooth Mode (owner's mp4 "Cartoon Animator 5.33 - Sprite Sequences & Smooth Mode", 1:14, + the
###     character-creation screenshot again) and the OWNER'S FACE REQUEST
- Face parts are layers (Right Eye, Upper lid, Downer lid, brows, mouth, nose, face...); optional face BONES (Bone Editor: Add Bone,
  Add Pin, Connect, Mirror, Duplicate, Delete, Reset, Subdivision / wireframe) - e.g. eyelid bones connected to the eye.
- Facial Animation Setup panel: Guide (a reference face showing the target expression), Face Part map (click eye / brow / mouth on a
  schematic face), EXPRESSION SLOTS per part (eye: normal, wide / round, sad, angry, close-curve, squint... each slot = one base
  expression), mode Sprite Mode / Smooth Mode. Pick a slot -> edit the part live: Deform (FFD lattice, Control Area, lattice
  resolution + / -, Mirror) or Transform (move / scale / rotate); Mirror Options (copy transform / deform to the other side);
  Preview, Reset, Clear. Smooth Mode = the expressions morph smoothly (blendshape-like); Sprite Mode = each slot swaps the drawing.
- Sprite Editor per part: drawings per slot (eye: Normal, SmileClose, EyeClose, ScareClose, EyeSquint, IrisChange, Empty; upper / lower
  lid...); v5.33: sprite sequences combined with Smooth Mode.
- Then animating: Face Key Editor (Morph: drag regions on a 3D guide head; Template expression list; Transform; Deform) + Detail
  Settings sliders (Eye Squint / Enlarge / Angry / Cheek Raise / Smile Close / Blink, left + right; brow, nose, mouth groups; Weight per
  region; Expression strength) blend the defined slots and key them; Face Puppet records them live with the mouse.
- OWNER'S REQUEST (2026-12-05): the face rig must work like this: a sprite sheet (slot list) per part; select the eyes layer -> its slots
  with different emotions -> click one -> it shows that base expression -> live edit it with paths (pen), deformers (cage) and position
  -> the editor RECORDS the live editing and makes it an animated motion, with settings like how many keyframes and what animation
  style.
- OWNER'S 3D REQUEST (2026-12-05): the WHOLE pose and animation library must move to the 3D pose widget system - every pose and every
  animation is created from (and stored as) the 3D rig, then projected to the 2D characters.

### Owner's own asks in the same round (2026-12-05)
- Import a character SVG; click a part or drag-drop it on a bone and it attaches, glitch-free, working perfectly with the bones.
- Rubber-hose or simple-shape limbs, with cloth or effects.
- Deformer for poses / animation (FFD), free bone / puppet tool for objects and animals, head turn widget, 3D pose widget + library.
- AI views: Google Flow copy-paste route (no API): copy snapshot + prompt, paste results back, trace / use as background.

## Speed / stack (owner question 2026-12-05)
- Cartoon Animator = native C++ desktop app (Reallusion, same family as iClone), GPU drawn. Its speed comes from drawing each picture
  ONCE as a texture on a triangle mesh; bones / FFD / springs only move mesh corners on the GPU (the Free-Bone video shows the mesh).
- Tooner 2 reshapes the vector outline and re-rasterises it whenever bones / sliders change = the slow part.
- Decision so far: see the answer in the session; proposal = keep the stack, build a GPU mesh-warp renderer first and prove it with a
  speed test scene on the owner's PC before the features.
- Mesh method in Tooner 2 (owner asked "can't we do it the Cartoon Animator way?" - yes): the renderer already caches every shape as a
  bitmap in a GPU atlas and draws it as a moved quad. New: a bending part is drawn as a TRIANGLE MESH over its cached bitmap; bones /
  free bones / springs / FFD only move the mesh corners each frame (per-corner bone weights, cage, spring offsets) - no re-drawing.
  Re-rasterise only when the drawing itself changes (edit points, set switch, view morph) or the zoom needs more sharpness (when idle).
  Per-part mesh settings like CTA (density, expand, alignment, wireframe). Lines stretch with the mesh (as in CTA); the exact vector
  outline (core/skin.ts) stays for SVG / Blender export and an optional "exact lines" final render.
- Solo (owner question): the timeline's ◐ Solo already exists (`viewAt` in core/anim.ts) - non-soloed layers are not DRAWN, but every
  layer is still COMPUTED each frame (keys, modifiers, physics, rigs, faces, wind). Plan item: "focus" solo that also skips computing
  hidden layers, except what the soloed ones depend on (parents, physics colliders, path-follow targets, modifier sources).

## Draft plan (superseded by TOONER2_FEATURE_PLAN.md)
1 Import SVG + Attach + bend with joints (GPU mesh) - 2 Free bones (their tool set, pins, mesh settings, mask editor, layer list) -
3 Spring bones - 4 Limb style (hose / simple + cloth, hems on springs) - 5 FFD + presets (+ spring on FFD) - 6 Head turn widget -
7 3D pose widget + library - 8 AI views (Flow copy-paste).
Already in the code (commit 2efced8, inactive): `core/skin.ts` smooth binding by reshaping outlines - to be replaced or kept only for
export if the GPU mesh route is chosen.
