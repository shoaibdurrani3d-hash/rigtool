# Tooner 2 - reference notes for the next feature round (owner's Cartoon Animator references)

STATUS: COLLECTING. The owner is sharing every feature (videos, page links, screenshots). Take notes here; write the plan at the end;
do NOT start building until the owner says so (owner 2026-12-05: "I will give you all the features... then we will start").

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

### Other Cartoon Animator feature pages (readable as text with curl; not read yet - owner may send them)
- reallusion.com/cartoon-animator/: 2D-character-animation, PSD-character-animation, 3d-motion-to-2d-animation, puppet-animation,
  talking-head, motion-path-animation, motion-capture-animation/, motion-link/, spring-animation (item 3).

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

## Draft plan (to be finished when all references are in)
1 Import SVG + Attach + bend with joints (GPU mesh) - 2 Free bones (their tool set, pins, mesh settings, mask editor, layer list) -
3 Spring bones - 4 Limb style (hose / simple + cloth, hems on springs) - 5 FFD + presets (+ spring on FFD) - 6 Head turn widget -
7 3D pose widget + library - 8 AI views (Flow copy-paste).
Already in the code (commit 2efced8, inactive): `core/skin.ts` smooth binding by reshaping outlines - to be replaced or kept only for
export if the GPU mesh route is chosen.
