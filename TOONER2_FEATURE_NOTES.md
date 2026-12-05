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

### 4. 2D Character Creation page (owner's screenshot - TOO SMALL, headings only; full size requested)
- Headings: 2D character creation (1 import / compose, 2 sprite-based, 3 animate with the motion library); Rig 2D characters from
  images; Spring bone creation; Mask Editor for advanced character creation; Custom sprite editing; Layer order manager; Sprite
  sequences; G3 character templates (human, quadruped, spine, wing...); Motion libraries for human / quadruped / spine & wing;
  Custom templates for free-bone character creation (dragon); Animated accessory systems; Quick perform list.

### 5. Earlier links (titles only - YouTube blocked)
- i2h3wJMCGkk "CTA - Free-Bone Tools" (= item 2, received as mp4).
- YsCC8f-w-O0 "CTA - 360 Head Creation: Jump Start from Four-Angle Quick Setup" - head turn: per-angle face part positions, head turn
  widget. NEEDS the video / page from the owner.
- 66BaGsnZQMQ "Convert 3D motion to 2D character animation" - 3D pose widget with bones + motion library. NEEDS the video / page.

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
