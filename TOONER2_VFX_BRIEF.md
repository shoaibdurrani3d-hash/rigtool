# Tooner 2 VFX brief (2026-12-25)

Written after re-checking the owner's 20 reference files and looking up how the leading 2D tools make these effects.
Status: a plan to agree on. It replaces the "F1 particles only" scope for the VFX mode.

---

## 1. The main finding

The leading tools do not make these effects from one particle system or one shader. They combine **three things**:

1. **Drawn effect frames** (flipbooks / sprite sheets): a short hand-drawn animation, 6 to 16 frames, played once or looped.
2. **Shaders on shapes**: noise that scrolls, eats edges away and is cut into hard colour bands.
3. **Particles** that carry 1 and 2 around, with triggers (on birth, on hit, on death) and trails.

What I built so far has 2 and 3 but not 1. That is the main reason the results look weak next to the references:
**more than half of the reference files are hand-drawn frames**, and no noise shader produces a hand-drawn curl.

### What the leading tools do

| Tool | How it makes cartoon effects |
|---|---|
| Toon Boom Harmony | A Sprite Emitter takes a *drawing layer or an animated sequence* as the particle. Ships templates such as Toon Fire, Trail, Twinkle. Modules: gravity, velocity, size, rotation, kill, regions; one particle system can spawn another. |
| Cartoon Animator | Effects are packs of ready-made *animated effect props* (drawn sequences), not a live particle system. |
| Unity (VFX Graph + Shader Graph) | Flipbook player for sprite sheets; shaders built from noise, step, UV scroll, gradient map, dissolve, distortion; sub-emitters on birth / collision / death; trails and ribbons. Most paid anime slash and hit packs are *flipbooks of drawn frames*. |
| After Effects | Stacked circles and shape layers, bent with Turbulent Displace and Roughen Edges, with animated scale and opacity. |
| Real-time VFX practice | The same few shader tricks everywhere: panning textures, distortion maps, alpha erosion with a correct threshold, polar coordinates for rings, vertex offset. |

Sources: [Harmony Sprite Emitter](https://docs.toonboom.com/help/harmony-22/premium/reference/node/particle-effects/sprite-emitter.html) ·
[Harmony particle templates](https://docs.toonboom.com/help/harmony-20/premium/effects/access-default-particle-template.html) ·
[Reallusion Animated Effects pack](https://www.reallusion.com/ContentStore/CTA/Pack/Animated_Effects_3) ·
[Unity: 2D effects with VFX Graph and Shader Graph](https://unity.com/how-to/2d-special-effects-vfx-graph-shader-graph) ·
[Unity Sub Emitters](https://docs.unity3d.com/2022.2/Documentation/Manual/PartSysSubEmitModule.html) ·
[Unity Trails](https://docs.unity3d.com/Manual/PartSysTrailsModule.html) ·
[Dissolve shader: noise, step, alpha](https://mirzabeig.substack.com/p/unity-tutorial-dissolve-shader-part-1) ·
[Alpha erosion](https://vfxdoc.readthedocs.io/en/latest/shaders/alpha-erosion/) ·
[Godot VFX gradient shader](https://godotshaders.com/shader/2d-sprite-based-vfx-gradient-shader) ·
[Common VFX shader techniques](https://realtimevfx.com/t/most-common-bread-butter-shaders-and-materials-techniques/19127) ·
[AE cartoon smoke](https://pixflow.net/blog/how-to-create-a-stunning-cartoon-smoke-effect-in-after-effects/)

---

## 2. The references, one by one

"Drawn" = hand-drawn frames. "Shader" = a shape with a moving pattern. "Particles" = many small pieces.

| Reference | What it really is | The details that make it look good |
|---|---|---|
| Smoke sheet (grey background) | Drawn | Outline is joined circles, not a soft blob. Two tones with thin inner crescent lines. A tapered tail. Small loose circles trail behind. It dies by breaking into small circles. |
| White smoke set (12 puffs) | Drawn | Same, plus flame-like pointed tips on top and spikes on the explosion ones. |
| Shadow soldier, shadow monster | Drawn shapes | Thick body. Curls with hooked tips. Teardrop holes inside. Nothing fuzzy: every edge is a clean curve. |
| Black figures with coloured outline | Drawn shapes | Flat black, a 2-pixel colour line all round, loose drops and squares flying off, glowing eyes. |
| Coloured smoke wisps (Pride, Greed...) | Drawn ribbons | A ribbon that snakes, splits and rejoins, with long oval holes. Soft gradient along it. |
| Fire tornado, ice tornado | Shader | Stacked bands that scroll round a cone, sharp flying shards, bright ground ring, glow. |
| Burning log with purple smoke | Shader + particles | Small flame licks with loose bits. Big dark smoke lobes with a pink lit band underneath. Glow on the ground. |
| Torch / lightning / flag sheet | Drawn | Flame is one snaking shape with detached pieces at the tip. Ring puff opens into a doughnut. |
| Lightning strike sequence (blue) | Drawn + particles | 9 frames: bolt grows down (3), full bolt with ground flare and sparks (2), thins and breaks (4). White core, blue glow, purple flare, orange sparks. |
| Wind and lightning sheet | Drawn | Three tones plus a glow outline. Speed streaks behind. 8 to 12 frames each. |
| Blue flame spirits | Shader on a shape | Body shape with a flame crown, a darker inside, loose drops above. |
| Purple slash and dragon | Shader on arcs | Crescent with a bright leading edge and dark trailing body, sharp triangular shards, star texture inside. |
| Red slash and ground spikes | Shader on arcs | Bright edge line, dark body, a thin light outline on the ground mark. |
| Fire and purple projectiles | Shader on a trail | Hot head (white, yellow, orange), dark flowing tail, dark strands cutting through. |
| Dash effects (ice, fire, rock, wind) | All three | A shaped burst, a trail behind the character, loose shards, an after-image of the character. |
| Glowing red puffs (animated) | Shader | Bright and dark circles moving through each other and merged, with a glow. This one the current build already matches in method. |
| Low-poly fire | Shapes | Flat triangles that change, with a glow. |
| Game sprite sheets (two) | Drawn | Small frame-by-frame effects: dust, hits, splashes, magic. |

**Count:** about 10 are drawn frames, 7 are shaders on shapes, and nearly all use particles only for the small loose pieces.

---

## 3. What is built now, judged honestly

| Part | State | Level against the references |
|---|---|---|
| Particle engine (seeded, same frame = same picture, forces, landing, 21 effects) | Built, tested | Good for rain, snow, sparks, embers, debris, confetti, ripples. |
| Layered effects, follow a character, follow a path | Built, tested | Works. A posed character's bent limbs are only approximated. |
| Merged puffs (smoke, dust) | Built | Below the references: shapes are right in method but plainer, no inner lines, no tapered tail. |
| Shader on shapes and silhouettes (fire, smoke plume, auras) | Built | Fire and flames: acceptable. Auras on characters: **not acceptable**, noisy and uneven where the references are clean curls. |
| Drawn effect frames | **Missing** | This is the biggest gap. |
| Trails, arcs, slashes, real lightning line | **Missing** | Needed for about a third of the references. |
| Triggers (sparks when a bolt lands, shards when a dash ends) | **Missing** | |
| Curves and multi-stop gradients for size / colour / fade | **Missing** | Today each has only three points. |
| VFX panel in the app | **Missing** | Nothing can be used from the app yet. |

---

## 4. The system to build

### A. Three art sources for any particle or effect
1. **Drawn effect clips.** A clip = frames + a frame rate + play once or loop. Three ways to get one:
   - a built-in library drawn as vectors for Tooner (puffs, flame cycles, bolts, hit stars, slashes, rings);
   - **import** a sprite sheet, GIF or PNG sequence the owner has the right to use (rows, columns, frame rate);
   - **draw it in Tooner** frame by frame with the existing brush and pen, on a small canvas.
2. **Shader shapes** (section C).
3. **Single drawings**: the 21 particle drawings that exist, or any object in the scene.

### B. Carriers (what an effect sits on)
| Carrier | Used for |
|---|---|
| Point, line, area | Weather, bursts, dust |
| Any drawn shape | Flames, wisps, magic shapes |
| Silhouette of an object or character | Auras, burning, freezing, shadow smoke |
| Trail behind a moving object | Dashes, projectiles, sword trails (computed from keyframes, so scrubbing matches) |
| Arc and ring | Slashes, shockwaves, tornado bands, ripples |
| Jagged line | Lightning, cracks, electricity |

### C. The shader stack (one shader, these blocks)
1. **Pattern**: tongues, sharp tips, wisps, round puffs, cells, streaks; size, stretch, flow speed and direction.
2. **Bend**: the pattern pushes the shape about; curl; sway.
3. **Erosion**: the edge is eaten away; an "Amount" value makes it appear and dissolve.
4. **Holes**: clean round or teardrop cut-outs.
5. **Cartoon cut**: hard edge, or soft for fog.
6. **Colour ramp**: any number of stops, with positions; cooler toward the tips.
7. **Edge line and inner lines**: a colour outline, and the thin crescent lines the smoke references have.
8. **Glow and light**: adds light to the picture; can drive a scene light (lightning flash, fire flicker).
9. **Polar mode**: the same pattern wrapped round a centre, for rings, tornado bands and slashes.

### D. Particles
- Everything built today.
- **Triggers**: on birth, on landing, on death, each can start another effect.
- **Trails and ribbons** on particles.
- **Curves** for size, speed, spin and opacity over life; **gradients** for colour over life; "random between two".

### E. Timing (what makes it read as hand-drawn)
- Play **on twos or threes** (each picture held 2 or 3 frames), per effect.
- Effects have **phases**: build-up, hit, hold, dissolve, each with its own length.
- Start frame, end frame, loop, and random start so copies do not move together.

### F. In the app
- **Library** by kind: Weather, Smoke and dust, Fire, Hits, Lightning, Water, Magic and auras, Trails and slashes, My effects.
- **Add** by click, drag onto the canvas, or "put on the selected object / character".
- **Layer stack** per effect (for example Fire = flames, smoke, embers, light), each layer with on/off and its own settings.
- **Simple view**: size, colours, amount, speed, timing. **Advanced view**: everything in sections B to E.
- Every number can be keyed. Save any effect as your own.

---

## 5. Five worked examples

**1. Lightning strike** (the blue reference)
- Layer 1, jagged line from sky to ground: grows down over 3 frames, holds 2, breaks into pieces over 4. White core, blue edge, glow.
- Layer 2, ground flare: a drawn burst clip, 5 frames, purple-white, starts when the bolt lands.
- Layer 3, sparks: 20 particles on landing, orange, fall with gravity, fade in half a second.
- Layer 4, light: a scene light flashes for 3 frames.
- Timing: on ones (it is fast).

**2. Cartoon smoke puff** (the grey smoke sheet)
- Layer 1, drawn puff clip: 10 frames, grows, then breaks into small circles. Two tones with inner crescent lines.
- Layer 2, loose circles: 8 small particles drifting up behind, shrinking.
- For a trail of smoke: emit the clip along a path, each copy a little smaller.
- Timing: on twos.

**3. Shadow aura on a character** (the black figures)
- Layer 1, behind the character: silhouette carrier, black, long curled tongues streaming up and out, teardrop holes, clean edge.
- Layer 2, edge line: a 2-pixel magenta line round the whole shape.
- Layer 3, loose bits: black drops and squares thrown off the outline, shrinking.
- Appears over 12 frames with the Amount value. Timing: on threes.

**4. Sword slash** (the purple and red references)
- Layer 1, arc carrier: dark body, pattern scrolling along the arc, eaten away from the tail.
- Layer 2, same arc, thinner: bright leading edge that adds light.
- Layer 3, shards: 12 sharp triangle particles flying off along the arc.
- Whole effect lasts 8 to 10 frames.

**5. Campfire** (the burning log)
- Layer 1, smoke: big merged lobes, dark purple, with a pink lit band on the underside.
- Layer 2, flames: shader on a flame shape, small licks and loose bits, three colour bands.
- Layer 3, embers: particles rising and blinking.
- Layer 4, light: a warm scene light that flickers with the flames.

---

## 6. Order of work, and how "done" is judged

Each step ends with a **side-by-side picture: the reference next to Tooner's result**. A step is not called done on tests alone.

1. **Drawn effect clips**: import of sprite sheets / GIF / PNG sequences, clips as particles and as single effects, on-twos timing. Small step, biggest gain.
2. **Built-in drawn library**, first set: smoke puffs, dust, hit stars, flame cycle, bolt, ring. Drawn as vectors for Tooner.
3. **Shader stack upgrade**: clean curls and holes for auras, colour ramps with any number of stops, edge and inner lines, polar mode.
4. **Trail, arc and jagged-line carriers**; triggers; curves and gradients.
5. **The VFX panel**, with a mockup first, then the guide, the Demo, the notes and the installer.

## 7. Limits to know

- Other people's effect art (including the reference files) cannot be shipped inside Tooner. The owner can import files they have the right to use.
- A rule cannot draw like a person. Built-in clips will be clean and in Tooner's style, not copies of the references.
- Not tested so far: frame rate with a heavy scene, video export, the Windows app.
