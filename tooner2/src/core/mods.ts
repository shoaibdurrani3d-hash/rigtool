// Modifiers (A3): a scene-wide stack, like Blender's modifiers / force fields. Each modifier moves the objects in its affect list as a pure
// function of time (scrubbing, playback and export always agree): Wiggle (noise), Wave (an oscillator on one property), Orbit, Path follow,
// Stagger (time offset per object for their keyframes), Flicker, Blink and Wind (the plants in its list bend in its own wind; tall things
// sway slower and through a smaller angle than grass). Settings are keyable (anim tracks under "mod:<id>", props "p.<setting>").
import type { Id, Scene, Wind } from "./types";
import { noise1, seedOf } from "./motion";
import { geomToPaths } from "./paths";
import { affApply, affInv, worldAff } from "./geom";
import { mclipsOf, takeOffset } from "./motionClips";

export type ModType = "wiggle" | "wave" | "orbit" | "path" | "stagger" | "flicker" | "blink" | "wind" | "freeze" | "shatter" | PhysType | DeformType | StyleType | MapModType;
// lighting maps (round 9e): turn on an object's normal map / light (rim + highlight) map, with a painter for each (ui/MapPainter.tsx)
export type MapModType = "normalmap" | "lightmap";
export const MAPMODS: ModType[] = ["normalmap", "lightmap"];
export const DESTROY: ModType[] = ["shatter"];
// warp (owner round 6): the Illustrator warps as one deformer with a style (keyable bend + horizontal / vertical distortion)
export const WARP_STYLES: [string, string][] = [["arc", "Arc"], ["arcLower", "Arc Lower"], ["arcUpper", "Arc Upper"], ["arch", "Arch"], ["bulge", "Bulge"], ["shellLower", "Shell Lower"], ["shellUpper", "Shell Upper"], ["flag", "Flag"], ["wave", "Wave"], ["fish", "Fish"], ["rise", "Rise"], ["fisheye", "Fisheye"], ["inflate", "Inflate"], ["squeeze", "Squeeze"], ["twist", "Twist"]];
// time & style (A6): drawn by the renderer (an empty list = the whole scene for posterize / pixelate / colour split)
export type StyleType = "posterize" | "echo" | "pixelate" | "chroma";
export const STYLE: ModType[] = ["posterize", "echo", "pixelate", "chroma"];
// deformers + stroke modifiers (A5): they reshape the outlines (src/core/deform.ts); repeater makes copies when drawing
export type DeformType = "bend" | "twist" | "squash" | "lattice" | "liquify" | "mirror" | "trim" | "taper" | "boil" | "repeater" | "simplify" | "warp" | "jiggle" | "ffd" | "bones";
export const DEFORM: ModType[] = ["bend", "twist", "squash", "lattice", "liquify", "mirror", "trim", "taper", "boil", "simplify", "warp", "jiggle", "ffd", "bones"];
export const STROKE: ModType[] = ["trim", "taper", "boil", "repeater", "simplify"];
// physics (A4): force fields + collision, simulated frame by frame (src/core/physics.ts) for the objects in their lists
export type PhysType = "gravity" | "air" | "drag" | "spring" | "buoyancy" | "attract" | "vortex" | "collide";
export const PHYS: ModType[] = ["gravity", "air", "drag", "spring", "buoyancy", "attract", "vortex", "collide"];
export interface Modifier { id: string; type: ModType; name: string; on: boolean; targets: Id[]; p: Record<string, number | string | boolean> }
export interface ModParam { k: string; label: string; min?: number; max?: number; step?: number; options?: [string, string][]; bool?: boolean; node?: boolean; center?: boolean }      // center = the x of a point (its y is the next setting): "⇐ sel" sets both from the selection
export const MOD_TYPES: { type: ModType; label: string; icon: string; note: string; params: ModParam[]; defaults: Modifier["p"] }[] = [
  { type: "normalmap", label: "Normal map", icon: "🌗", note: "Lights read the object's form: the side facing a light gets it, the far side shadow. Auto from the art, plus what you paint (🖌 Draw map)", defaults: { depth: 1, sharp: 0.5, painted: true, paint: 1 },
    params: [{ k: "depth", label: "Form depth", min: 0, max: 2, step: 0.01 }, { k: "sharp", label: "Soft ↔ Sharp", min: 0, max: 1, step: 0.01 }, { k: "painted", label: "Read the art's painted light / dark", bool: true }, { k: "paint", label: "Painted layer strength", min: 0, max: 1, step: 0.01 }] },
  { type: "lightmap", label: "Light map (rim / highlight)", icon: "✦", note: "Where lights paint a rim / highlight in their colour (only on the side facing them). Auto rim strip, plus what you paint (🖌 Draw map)", defaults: { rim: 1, rimW: 0.02, inner: 0.6, paint: 1 },
    params: [{ k: "rim", label: "Rim strength", min: 0, max: 2, step: 0.01 }, { k: "rimW", label: "Auto rim width", min: 0, max: 0.08, step: 0.001 }, { k: "inner", label: "Highlight strength", min: 0, max: 1.5, step: 0.01 }, { k: "paint", label: "Painted layer strength", min: 0, max: 1, step: 0.01 }] },
  { type: "wiggle", label: "Wiggle (noise)", icon: "〰", note: "Organic random micro-motion: idle life, hand-held shake, floating", defaults: { pos: 12, rot: 3, scale: 0, freq: 0.6, octaves: 2, seed: 1 },
    params: [{ k: "pos", label: "Position", min: 0, max: 300 }, { k: "rot", label: "Rotation°", min: 0, max: 90 }, { k: "scale", label: "Scale %", min: 0, max: 50 }, { k: "freq", label: "Speed (Hz)", min: 0.02, max: 8, step: 0.01 }, { k: "octaves", label: "Detail", min: 1, max: 4, step: 1 }, { k: "seed", label: "Seed", min: 0, max: 999, step: 1 }] },
  { type: "wave", label: "Wave (oscillator)", icon: "∿", note: "A steady rhythm on one property: breathing, hovering, pulsing, swinging", defaults: { prop: "y", shape: "sine", amp: 20, freq: 0.5, phase: 0, spread: 0.15 },
    params: [{ k: "prop", label: "Property", options: [["y", "Up / down"], ["x", "Left / right"], ["rot", "Rotation"], ["scale", "Scale"], ["opacity", "Opacity"]] }, { k: "shape", label: "Wave", options: [["sine", "Sine"], ["triangle", "Triangle"], ["square", "Square"], ["saw", "Saw"]] }, { k: "amp", label: "Amount", min: 0, max: 300 }, { k: "freq", label: "Speed (Hz)", min: 0.02, max: 8, step: 0.01 }, { k: "phase", label: "Phase", min: 0, max: 1, step: 0.01 }, { k: "spread", label: "Offset per object", min: 0, max: 1, step: 0.01 }] },
  { type: "orbit", label: "Orbit", icon: "◎", note: "Circles around where it is: planets, flies, magic sparks", defaults: { rx: 80, ry: 40, speed: 0.25, dir: 1, spread: 0.2, turn: false },
    params: [{ k: "rx", label: "Radius X", min: 0, max: 1000 }, { k: "ry", label: "Radius Y", min: 0, max: 1000 }, { k: "speed", label: "Turns / s", min: 0, max: 4, step: 0.01 }, { k: "dir", label: "Direction", options: [["1", "Clockwise"], ["-1", "Counter-clockwise"]] }, { k: "spread", label: "Offset per object", min: 0, max: 1, step: 0.01 }, { k: "turn", label: "Turn with it", bool: true }] },
  { type: "path", label: "Path follow", icon: "⤳", note: "Moves along a drawn path (pick any shape / pen path): cars, birds, boats", defaults: { path: "", progress: 0, speed: 0.1, auto: true, orient: true, spread: 0.1, ox: 0, oy: 0, oz: 0, orot: 0, osw: 100, osh: 100 },
    params: [{ k: "path", label: "Path", node: true }, { k: "auto", label: "Loop by itself", bool: true }, { k: "speed", label: "Loops / s", min: -2, max: 2, step: 0.01 }, { k: "progress", label: "Progress %", min: 0, max: 100, step: 0.1 }, { k: "orient", label: "Turn along the path", bool: true }, { k: "spread", label: "Gap per object", min: 0, max: 1, step: 0.01 },
      { k: "ox", label: "Offset X", min: -2000, max: 2000, step: 1 }, { k: "oy", label: "Offset Y", min: -2000, max: 2000, step: 1 }, { k: "oz", label: "Offset Z (near +)", min: -200, max: 200, step: 1 }, { k: "orot", label: "Offset rotate°", min: -360, max: 360, step: 1 }, { k: "osw", label: "Offset W %", min: 1, max: 1000, step: 1 }, { k: "osh", label: "Offset H %", min: 1, max: 1000, step: 1 }] },
  { type: "stagger", label: "Stagger (time offset)", icon: "⋯", note: "The same keyframes, each object a little later: crowds, waves of birds, cascading text", defaults: { step: 4, random: 0 },
    params: [{ k: "step", label: "Frames per object", min: -60, max: 60, step: 1 }, { k: "random", label: "Random frames", min: 0, max: 60, step: 1 }] },
  { type: "flicker", label: "Flicker", icon: "🔥", note: "Nervous brightness: candles, torches, broken neon", defaults: { amount: 0.5, speed: 6 },
    params: [{ k: "amount", label: "Amount", min: 0, max: 1, step: 0.01 }, { k: "speed", label: "Speed", min: 0.1, max: 30, step: 0.1 }] },
  { type: "blink", label: "Blink", icon: "◐", note: "On / off: signs, beacons, eyes", defaults: { rate: 0.5, duty: 0.85, spread: 0.3 },
    params: [{ k: "rate", label: "Blinks / s", min: 0.02, max: 10, step: 0.01 }, { k: "duty", label: "Time visible", min: 0.05, max: 0.98, step: 0.01 }, { k: "spread", label: "Offset per object", min: 0, max: 1, step: 0.01 }] },
  { type: "wind", label: "Wind", icon: "🌬", note: "Its own wind for the objects in its list: plants sway by their build (tall trees slowly through a small angle, grass flutters fast); any other object bends from its base", defaults: { strength: 0.6, dir: 1, gust: 600, gustSpeed: 140, turb: 0.4, heightResp: 0.6, objBend: 1, objStiff: 0.5 },
    params: [{ k: "strength", label: "Strength", min: 0, max: 2, step: 0.01 }, { k: "dir", label: "Direction", options: [["1", "→ right"], ["-1", "← left"]] }, { k: "gust", label: "Gust size", min: 50, max: 3000 }, { k: "gustSpeed", label: "Gust speed", min: 0, max: 800 }, { k: "turb", label: "Turbulence", min: 0, max: 1, step: 0.01 }, { k: "heightResp", label: "Height response", min: 0, max: 1, step: 0.01 }, { k: "objBend", label: "Bend (non-plants)", min: 0, max: 3, step: 0.01 }, { k: "objStiff", label: "Stiffness (non-plants)", min: 0, max: 1, step: 0.01 }] },
  { type: "freeze", label: "Time freeze", icon: "⏸", note: "Stops its objects at a frame (keys, modifiers and physics), for a while or for good, optionally slowing down into the freeze", defaults: { at: 24, length: 24, ramp: 0, resume: "continue" },
    params: [{ k: "at", label: "Freeze at frame", min: 0, max: 10000, step: 1 }, { k: "length", label: "Hold frames (0 = forever)", min: 0, max: 10000, step: 1 }, { k: "ramp", label: "Slow-down frames", min: 0, max: 240, step: 1 }, { k: "resume", label: "After the hold", options: [["continue", "Continue from the frozen pose"], ["jump", "Jump to the current time"]] }] },
  // ---- physics (A4) ----
  { type: "gravity", label: "Gravity", icon: "⬇", note: "Physics: a constant pull (falls, drops, rain of leaves). Add Collision & bounce to land on a floor", defaults: { strength: 1, angle: 90 },
    params: [{ k: "strength", label: "Strength (1 = earth)", min: 0, max: 5, step: 0.01 }, { k: "angle", label: "Direction°", min: 0, max: 360, step: 1 }, { k: "from", label: "Starts at frame (0 = at once)", min: 0, max: 100000, step: 1 }, { k: "carry", label: "Speed kept when it lets go", min: 0, max: 3, step: 0.05 }] },
  { type: "air", label: "Air flow (force wind)", icon: "💨", note: "Physics: wind that pushes and blows objects away - light (small) ones move more", defaults: { speed: 300, angle: 0, gust: 0.5, gustFreq: 0.5, turb: 0.3, push: 1.5 },
    params: [{ k: "speed", label: "Wind speed", min: 0, max: 2000 }, { k: "angle", label: "Direction°", min: 0, max: 360, step: 1 }, { k: "gust", label: "Gusts", min: 0, max: 1, step: 0.01 }, { k: "gustFreq", label: "Gust frequency", min: 0.05, max: 4, step: 0.01 }, { k: "turb", label: "Turbulence", min: 0, max: 1, step: 0.01 }, { k: "push", label: "Push", min: 0, max: 10, step: 0.05 }] },
  { type: "drag", label: "Drag / air resistance", icon: "🪶", note: "Physics: slows moving and spinning objects down (feathers, leaves, settling)", defaults: { linear: 1.2, angular: 2 },
    params: [{ k: "linear", label: "Linear damping", min: 0, max: 10, step: 0.05 }, { k: "angular", label: "Angular damping", min: 0, max: 10, step: 0.05 }] },
  { type: "spring", label: "Spring / jiggle", icon: "〽", note: "Physics: follows its keyframes on a spring - overshoots, wobbles and settles (follow-through, tails, bellies, hair)", defaults: { stiffness: 120, damping: 6, mass: 1, rot: 0.5 },
    params: [{ k: "stiffness", label: "Stiffness", min: 1, max: 1000 }, { k: "damping", label: "Damping", min: 0, max: 60, step: 0.1 }, { k: "mass", label: "Mass", min: 0.1, max: 10, step: 0.05 }, { k: "rot", label: "Lean into motion", min: 0, max: 2, step: 0.05 }] },
  { type: "buoyancy", label: "Buoyancy / fluid", icon: "🛟", note: "Physics: floats (or sinks) below a water line, with waves and water resistance", defaults: { surface: 700, density: 1.5, resist: 3, wave: 12, waveSpeed: 0.6 },
    params: [{ k: "surface", label: "Water line Y", min: -2000, max: 5000 }, { k: "density", label: "Lift (1 = floats level)", min: 0, max: 5, step: 0.01 }, { k: "resist", label: "Water resistance", min: 0, max: 20, step: 0.1 }, { k: "wave", label: "Wave height", min: 0, max: 100 }, { k: "waveSpeed", label: "Wave speed", min: 0, max: 4, step: 0.01 }] },
  { type: "attract", label: "Attractor / repulsor", icon: "🧲", note: "Physics: pulls objects to a point or pushes them away (magnets, black holes, explosions)", defaults: { cx: 960, cy: 540, strength: 800, radius: 600, mode: "attract" },
    params: [{ k: "cx", label: "Centre X", min: -5000, max: 7000, center: true }, { k: "cy", label: "Centre Y", min: -5000, max: 7000 }, { k: "strength", label: "Strength", min: 0, max: 10000 }, { k: "radius", label: "Falloff radius", min: 10, max: 5000 }, { k: "mode", label: "Mode", options: [["attract", "Attract"], ["repel", "Repel"]] }] },
  { type: "vortex", label: "Vortex / swirl", icon: "🌀", note: "Physics: spins objects around a point while pulling them in or out (tornadoes, drains, magic)", defaults: { cx: 960, cy: 540, spin: 900, pull: 200, radius: 700 },
    params: [{ k: "cx", label: "Centre X", min: -5000, max: 7000, center: true }, { k: "cy", label: "Centre Y", min: -5000, max: 7000 }, { k: "spin", label: "Spin", min: -5000, max: 5000 }, { k: "pull", label: "Inward pull", min: -3000, max: 3000 }, { k: "radius", label: "Radius", min: 10, max: 5000 }] },
  { type: "collide", label: "Collision & bounce", icon: "⚽", note: "Physics: a floor (and walls) to land on, objects bumping into each other", defaults: { floor: 1000, angle: 0, px: 960, walls: true, bodies: true, bounce: 0.5, friction: 0.4, exact: true },
    params: [{ k: "floor", label: "Floor Y", min: -2000, max: 6000 }, { k: "angle", label: "Floor angle°", min: -80, max: 80, step: 0.5 }, { k: "px", label: "Floor pivot X", min: -5000, max: 7000 }, { k: "exact", label: "Exact shapes (land flat, tip over)", bool: true }, { k: "walls", label: "Frame edges are walls", bool: true }, { k: "bodies", label: "Objects bump each other", bool: true }, { k: "bounce", label: "Bounciness", min: 0, max: 1.2, step: 0.01 }, { k: "friction", label: "Friction", min: 0, max: 1, step: 0.01 }] },
  // ---- deformers (A5) ----
  { type: "bend", label: "Bend", icon: "⌒", note: "Deform: curves the whole object from its base (or centre) - leaning trees, waving flags, rubber limbs", defaults: { angle: 30, axis: "v", from: "bottom", swing: 0, speed: 0.5 },
    params: [{ k: "angle", label: "Bend°", min: -180, max: 180, step: 1 }, { k: "axis", label: "Along", options: [["v", "Height"], ["h", "Width"]] }, { k: "from", label: "Fixed at", options: [["bottom", "Base"], ["center", "Middle"], ["top", "Top"]] }, { k: "swing", label: "Swing°", min: 0, max: 90, step: 1 }, { k: "speed", label: "Swing speed", min: 0, max: 4, step: 0.01 }] },
  { type: "twist", label: "Twist / swirl", icon: "🌀", note: "Deform: turns the middle more than the edges - spirals, whirlpools, magic", defaults: { angle: 90, radius: 1, spin: 0 },
    params: [{ k: "angle", label: "Twist°", min: -720, max: 720, step: 1 }, { k: "radius", label: "Reach", min: 0.1, max: 2, step: 0.01 }, { k: "spin", label: "Spin / s", min: -360, max: 360, step: 1 }] },
  { type: "squash", label: "Squash & stretch", icon: "⬭", note: "Deform: stretches along its motion and squashes when it stops / lands, keeping its volume (needs keyframes, motion record or physics)", defaults: { amount: 0.6, sens: 1, max: 0.6 },
    params: [{ k: "amount", label: "Intensity", min: 0, max: 2, step: 0.01 }, { k: "sens", label: "Speed sensitivity", min: 0.1, max: 5, step: 0.05 }, { k: "max", label: "Max stretch", min: 0.05, max: 2, step: 0.01 }] },
  { type: "lattice", label: "Lattice / cage warp", icon: "▦", note: "Deform: a grid around the object - drag its points on the canvas (Edit cage) to bend the artwork smoothly", defaults: { nx: 3, ny: 3, pts: "", amount: 1 },
    params: [{ k: "nx", label: "Columns", min: 2, max: 5, step: 1 }, { k: "ny", label: "Rows", min: 2, max: 5, step: 1 }, { k: "amount", label: "Amount", min: 0, max: 2, step: 0.01 }] },
  { type: "ffd", label: "FFD layer", icon: "▦", note: "V6 FFD: a lattice round the object / character; the art sticks to its points. Move points at a frame = a key there; library clips are keys too. Layers on one object add up; Intensity 0 = off. Edit it with ▦ FFD", defaults: { nx: 5, ny: 5, mode: "smooth", keys: "", intensity: 1 },
    params: [{ k: "intensity", label: "Strength", min: 0, max: 2, step: 0.01 }] },
  { type: "bones", label: "Free bones", icon: "🦴", note: "V6b Free bones: bones + pins drawn on any object (Animate mode > Bones); the art bends with them. Spring groups make bones lag and bounce. Edit with Animate > Bones / Spring", defaults: { bones: "", pins: "", soft: 0.5, spr: "", dv: 2, density: 8 },
    params: [{ k: "soft", label: "Smooth bending", min: 0, max: 1, step: 0.01 }] },
  { type: "liquify", label: "Liquify (animated)", icon: "💧", note: "Deform: a soft push / pinch / bloat / twirl at one spot that can pulse - cheeks, bellies, water drops", defaults: { mode: "bloat", u: 0.5, v: 0.5, radius: 0.4, amount: 0.5, pulse: 0, speed: 1 },
    params: [{ k: "mode", label: "Mode", options: [["bloat", "Bloat"], ["pinch", "Pinch"], ["twirl", "Twirl"], ["push", "Push up"]] }, { k: "u", label: "Spot X (0-1)", min: 0, max: 1, step: 0.01 }, { k: "v", label: "Spot Y (0-1)", min: 0, max: 1, step: 0.01 }, { k: "radius", label: "Size", min: 0.05, max: 1.5, step: 0.01 }, { k: "amount", label: "Strength", min: -2, max: 2, step: 0.01 }, { k: "pulse", label: "Pulse", min: 0, max: 1, step: 0.01 }, { k: "speed", label: "Pulse speed", min: 0, max: 6, step: 0.01 }] },
  { type: "mirror", label: "Mirror / kaleidoscope", icon: "⧓", note: "Deform: reflects the artwork across an axis, or repeats it in N slices around its centre", defaults: { mode: "x", segments: 6, offset: 0, spin: 0 },
    params: [{ k: "mode", label: "Mode", options: [["x", "Mirror left-right"], ["y", "Mirror up-down"], ["k", "Kaleidoscope"]] }, { k: "segments", label: "Slices", min: 2, max: 24, step: 1 }, { k: "offset", label: "Offset", min: -500, max: 500 }, { k: "spin", label: "Spin / s", min: -360, max: 360, step: 1 }] },
  { type: "warp", label: "Warp", icon: "⌇", note: "Deform: the Illustrator warps (Arc, Arch, Bulge, Shell, Flag, Wave, Fish, Rise, Fisheye, Inflate, Squeeze, Twist) - bend and distortion are keyable", defaults: { style: "arc", orient: "h", bend: 50, dh: 0, dv: 0 },
    params: [{ k: "style", label: "Style", options: WARP_STYLES }, { k: "orient", label: "Orientation", options: [["h", "Horizontal"], ["v", "Vertical"]] }, { k: "bend", label: "Bend %", min: -100, max: 100, step: 1 }, { k: "dh", label: "Horizontal distortion %", min: -100, max: 100, step: 1 }, { k: "dv", label: "Vertical distortion %", min: -100, max: 100, step: 1 }] },
  { type: "jiggle", label: "Point jiggle (soft body)", icon: "🍮", note: "Deform: the outline's points lag behind and wobble when the object moves, more the farther they are from the pinned side (bellies, jelly, hair, flags). Needs motion: keyframes or physics", defaults: { amount: 1, stiffness: 90, damping: 5, pin: "bottom", lag: 3 },
    params: [{ k: "amount", label: "Amount", min: 0, max: 4, step: 0.01 }, { k: "stiffness", label: "Stiffness", min: 5, max: 600 }, { k: "damping", label: "Damping", min: 0, max: 40, step: 0.1 }, { k: "pin", label: "Pinned side", options: [["bottom", "Bottom"], ["top", "Top"], ["left", "Left"], ["right", "Right"], ["center", "Centre"]] }, { k: "lag", label: "Wave lag (frames)", min: 0, max: 12, step: 0.1 }] },
  { type: "shatter", label: "Shatter", icon: "💥", note: "Breaks the object into pieces at a frame: they fly away from the impact point, spin, fall, bounce on a floor and fade", defaults: { at: 24, style: "shards", pieces: 18, mix: 0, mixStyle: "dust", sizeVar: 0.6, power: 600, gravity: 1, spin: 180, life: 48, fade: 24, u: 0.5, v: 0.5, floor: 0, bounce: 0.35, seed: 7 },
    params: [{ k: "at", label: "Break at frame", min: 0, max: 10000, step: 1 }, { k: "style", label: "Pieces", options: [["shards", "Glass shards"], ["voronoi", "Voronoi pieces"], ["chunks", "Big chunks"], ["bricks", "Bricks"], ["splinters", "Splinters"], ["dust", "Dust"]] }, { k: "pieces", label: "Count", min: 2, max: 80, step: 1 },
      { k: "mix", label: "Mix (split some again)", min: 0, max: 1, step: 0.01 }, { k: "mixStyle", label: "Mix style", options: [["dust", "Dust"], ["shards", "Shards"], ["voronoi", "Voronoi"], ["chunks", "Chunks"]] }, { k: "sizeVar", label: "Size variation", min: 0, max: 1, step: 0.01 },
      { k: "power", label: "Power", min: 0, max: 4000 }, { k: "gravity", label: "Gravity", min: -1, max: 4, step: 0.01 }, { k: "spin", label: "Spin°/s", min: 0, max: 1440 }, { k: "life", label: "Life (frames)", min: 1, max: 1000, step: 1 }, { k: "fade", label: "Fade (frames)", min: 1, max: 500, step: 1 },
      { k: "u", label: "Impact X (0-1)", min: 0, max: 1, step: 0.01 }, { k: "v", label: "Impact Y (0-1)", min: 0, max: 1, step: 0.01 }, { k: "floor", label: "Floor Y (0 = none)", min: 0, max: 6000 }, { k: "bounce", label: "Bounce", min: 0, max: 1, step: 0.01 }, { k: "seed", label: "Seed", min: 0, max: 999, step: 1 }] },
  // ---- stroke modifiers (A5) ----
  { type: "trim", label: "Trim paths (draw on)", icon: "✂", note: "Stroke: shows only part of the outline - key Start / End to draw lines on or erase them", defaults: { start: 0, end: 100, offset: 0 },
    params: [{ k: "start", label: "Start %", min: 0, max: 100, step: 0.1 }, { k: "end", label: "End %", min: 0, max: 100, step: 0.1 }, { k: "offset", label: "Offset %", min: -100, max: 100, step: 0.1 }] },
  { type: "taper", label: "Taper / pressure", icon: "◢", note: "Stroke: the line gets thicker / thinner along its length, like a brush (outlined shapes become filled ribbons)", defaults: { w0: 0.2, w1: 1, mid: 1.2, round: true },
    params: [{ k: "w0", label: "Start width", min: 0, max: 3, step: 0.01 }, { k: "mid", label: "Middle width", min: 0, max: 3, step: 0.01 }, { k: "w1", label: "End width", min: 0, max: 3, step: 0.01 }, { k: "round", label: "Round tips", bool: true }] },
  { type: "boil", label: "Line boil (roughen)", icon: "≋", note: "Stroke: jitters the outline a few times a second, like hand-drawn cel animation", defaults: { amount: 3, detail: 0.5, fps: 8 },
    params: [{ k: "amount", label: "Wobble", min: 0, max: 30, step: 0.1 }, { k: "detail", label: "Detail", min: 0, max: 1, step: 0.01 }, { k: "fps", label: "Boils / s", min: 1, max: 24, step: 1 }] },
  { type: "repeater", label: "Repeater / array", icon: "⁂", note: "Copies the object in a row or around a circle, each one moved / turned / smaller / fainter", defaults: { count: 5, dx: 120, dy: 0, rot: 0, scale: 0.9, fade: 0.15 },
    params: [{ k: "count", label: "Copies", min: 1, max: 60, step: 1 }, { k: "dx", label: "Move X", min: -1000, max: 1000 }, { k: "dy", label: "Move Y", min: -1000, max: 1000 }, { k: "rot", label: "Turn°", min: -180, max: 180, step: 0.5 }, { k: "scale", label: "Scale each", min: 0.2, max: 1.5, step: 0.01 }, { k: "fade", label: "Fade each", min: 0, max: 1, step: 0.01 }] },
  { type: "simplify", label: "Smooth / simplify", icon: "∽", note: "Stroke: fewer points and smoother curves for messy (drawn / traced / AI) paths", defaults: { tolerance: 4, smooth: 0.5 },
    params: [{ k: "tolerance", label: "Simplify", min: 0, max: 40, step: 0.1 }, { k: "smooth", label: "Smooth", min: 0, max: 1, step: 0.01 }] },
  // ---- time & style (A6) ----
  { type: "posterize", label: "Posterize time (stepped)", icon: "🎞", note: "Time & style: the animation snaps to a lower frame rate - anime on 2s / 3s, stop-motion. Empty list = the whole scene", defaults: { fps: 12 },
    params: [{ k: "fps", label: "Target fps", min: 1, max: 30, step: 1 }] },
  { type: "echo", label: "Echo / motion trail", icon: "👻", note: "Time & style: fainter copies of where it was a few frames ago - speed lines, magic, ghosts", defaults: { count: 4, delay: 2, decay: 0.55 },
    params: [{ k: "count", label: "Echoes", min: 1, max: 20, step: 1 }, { k: "delay", label: "Frames apart", min: 0.25, max: 12, step: 0.25 }, { k: "decay", label: "Opacity each", min: 0.05, max: 0.95, step: 0.01 }] },
  { type: "pixelate", label: "Pixelate / mosaic", icon: "▩", note: "Time & style: big square pixels - retro looks, transitions, censoring. Empty list = the whole scene", defaults: { size: 12 },
    params: [{ k: "size", label: "Pixel size", min: 0, max: 200, step: 0.5 }] },
  { type: "chroma", label: "Colour split / glitch", icon: "🌈", note: "Time & style: red / blue edges and sliding glitch bands - impacts, screens, sci-fi. Empty list = the whole scene", defaults: { shift: 4, glitch: 0.3, pulse: false, rate: 1 },
    params: [{ k: "shift", label: "Colour split", min: 0, max: 60, step: 0.1 }, { k: "glitch", label: "Glitch", min: 0, max: 1, step: 0.01 }, { k: "pulse", label: "Pulse the glitch", bool: true }, { k: "rate", label: "Pulse speed", min: 0.1, max: 6, step: 0.05 }] },
];
export const modMeta = (t: ModType) => MOD_TYPES.find((m) => m.type === t)!;
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);

// the effect of the stack on one object at time t (seconds): a transform offset and an opacity factor
export interface Eff { dx: number; dy: number; drot: number; ds: number; op: number; df: number; wind?: WindMod; sx?: number; sy?: number }      // sx / sy = size factors (MP-2 path offset: width / height apart)
export interface WindMod { w: Wind; turb: number; heightResp: number; objBend: number; objStiff: number }
const waveOf = (shape: string, u: number) => { const f = ((u % 1) + 1) % 1; return shape === "triangle" ? 1 - 4 * Math.abs(f - 0.5) : shape === "square" ? (f < 0.5 ? 1 : -1) : shape === "saw" ? 2 * f - 1 : Math.sin(f * Math.PI * 2); };
const fbm = (x: number, oct: number, seed: number) => { let s = 0, a = 1, n = 0; for (let o = 0; o < Math.max(1, Math.round(oct)); o++) { s += (noise1(x * (1 << o) + seed * 31.7 + o * 13) * 2 - 1) * a; n += a; a *= 0.5; } return s / n; };
// the path of a Path follow modifier: sampled once per scene (world points + cumulative length)
const pathCache = new WeakMap<Scene, Map<string, { pts: [number, number][]; cum: number[]; closed: boolean }>>();
function pathOf(s: Scene, id: string) {
  let m = pathCache.get(s); if (!m) pathCache.set(s, (m = new Map()));
  if (m.has(id)) return m.get(id)!;
  const n = s.nodes[id]; let r: { pts: [number, number][]; cum: number[]; closed: boolean } | null = null;
  if (n && n.kind === "shape") {
    const sp = geomToPaths(n.geom).sort((a, b) => b.nodes.length - a.nodes.length)[0], W = worldAff(s, n, false);
    if (sp && sp.nodes.length > 1) {
      const N = sp.nodes, pts: [number, number][] = [], seg = sp.closed ? N.length : N.length - 1;
      for (let i = 0; i < seg; i++) { const a = N[i], b = N[(i + 1) % N.length]; for (let k = 0; k < 16; k++) { const t = k / 16, u = 1 - t; const x = u * u * u * a.x + 3 * u * u * t * (a.x + a.ox) + 3 * u * t * t * (b.x + b.ix) + t * t * t * b.x, y = u * u * u * a.y + 3 * u * u * t * (a.y + a.oy) + 3 * u * t * t * (b.y + b.iy) + t * t * t * b.y; pts.push(affApply(W, x, y)); } }
      const L = N[sp.closed ? 0 : N.length - 1]; pts.push(affApply(W, L.x, L.y));
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      r = { pts, cum, closed: sp.closed };
    }
  }
  m.set(id, r!); return r;
}
/** a follower on its path (pose): an open path starts again after each 100 % */
const round = (P: { closed: boolean }, u: number) => (P.closed || (u >= 0 && u <= 1) ? u : ((u % 1) + 1) % 1 < 1e-9 ? 1 : ((u % 1) + 1) % 1);
function pathAt(P: { pts: [number, number][]; cum: number[]; closed: boolean }, u: number) {
  const L = P.cum[P.cum.length - 1] || 1, f = P.closed ? (((u % 1) + 1) % 1) * L : Math.max(0, Math.min(1, u)) * L;
  let i = 1; while (i < P.pts.length - 1 && P.cum[i] < f) i++;
  const a = P.pts[i - 1], b = P.pts[i], seg = P.cum[i] - P.cum[i - 1] || 1, t = (f - P.cum[i - 1]) / seg;
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
}
// MP-2 (Path Properties): a point on a Path follow path at progress 0..1, and the progress nearest to a world point
export function pathPoint(s: Scene, pathId: string, u: number): { x: number; y: number; ang: number } | null { const P = pathOf(s, pathId); return P ? pathAt(P, u) : null; }
export function pathProgress(s: Scene, pathId: string, x: number, y: number): number | null {
  const P = pathOf(s, pathId); if (!P) return null; let best = Infinity, at = 0; const L = P.cum[P.cum.length - 1] || 1;
  for (let i = 1; i < P.pts.length; i++) { const a = P.pts[i - 1], b = P.pts[i], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l2)), d = Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t); if (d < best) { best = d; at = P.cum[i - 1] + (P.cum[i] - P.cum[i - 1]) * t; } }
  return at / L;
}
// MP-2 Convert to Path: a Path follow modifier marked "pose" puts its object ON the path in the scene itself wherever the scene is posed
// (frame f; part = only inside its own frames f0..f1, the object's other keys rule outside)
export function posePaths(s: Scene, f: number): Scene {
  const list = (s.mods ?? []).filter((m) => m.on && m.type === "path" && m.p.pose && m.p.path); if (!list.length) return s; let out = s;
  for (const m of list) {
    if (m.p.part && (f < num(m.p.f0) || f > num(m.p.f1))) continue; const P = pathOf(out, String(m.p.path)); if (!P) continue;
    m.targets.forEach((id, i) => { const n = out.nodes[id]; if (!n) return; const q = pathAt(P, round(P, num(m.p.progress) / 100 - i * num(m.p.spread))); let qx = q.x, qy = q.y;
      const par = n.parent ? out.nodes[n.parent] : null; if (par) [qx, qy] = affApply(affInv(worldAff(out, par, false)), qx, qy);
      const cl = mclipsOf(out, id), x = qx + num(m.p.ox) + takeOffset(cl, f, "x"), y = qy + num(m.p.oy) + takeOffset(cl, f, "y");      // a walk's own steps ride on the path too
      if (Math.abs(x - n.t.x) > 1e-9 || Math.abs(y - n.t.y) > 1e-9) out = { ...out, nodes: { ...out.nodes, [id]: { ...n, t: { ...n.t, x, y } } } }; });
  }
  return out;
}
// which modifiers act on which objects (a group in the list moves everything in it)
export function modIndex(s: Scene): Map<Id, { m: Modifier; i: number }[]> {
  const out = new Map<Id, { m: Modifier; i: number }[]>();
  for (const m of s.mods ?? []) { if (!m.on) continue; m.targets.forEach((id, i) => { if (!s.nodes[id]) return; const a = out.get(id) ?? []; a.push({ m, i }); out.set(id, a); }); }
  return out;
}
export function effectOf(s: Scene, id: Id, list: { m: Modifier; i: number }[], t: number): Eff {
  const e: Eff = { dx: 0, dy: 0, drot: 0, ds: 0, op: 1, df: 0 }, sd = seedOf(id), n = s.nodes[id];
  for (const { m, i } of list) {
    const p = m.p;
    switch (m.type) {
      case "wiggle": { const f = num(p.freq, 0.6), o = num(p.octaves, 2), k = num(p.seed, 1) + sd * 100; e.dx += fbm(t * f, o, k) * num(p.pos); e.dy += fbm(t * f, o, k + 7.3) * num(p.pos); e.drot += fbm(t * f, o, k + 3.1) * num(p.rot); e.ds += fbm(t * f, o, k + 5.7) * num(p.scale) / 100; break; }
      case "wave": { const v = waveOf(String(p.shape ?? "sine"), t * num(p.freq, 0.5) + num(p.phase) + i * num(p.spread)) * num(p.amp), pr = String(p.prop ?? "y");
        if (pr === "x") e.dx += v; else if (pr === "y") e.dy += v; else if (pr === "rot") e.drot += v; else if (pr === "scale") e.ds += v / 100; else { const w = v / Math.max(1e-6, num(p.amp)); e.op *= Math.max(0, Math.min(1, 1 - (num(p.amp) / 100) * (0.5 - 0.5 * w))); } break; }      // opacity: Amount % = how far it fades
      case "orbit": { const a = (t * num(p.speed, 0.25) * num(p.dir, 1) + i * num(p.spread)) * Math.PI * 2; e.dx += Math.cos(a) * num(p.rx) - num(p.rx); e.dy += Math.sin(a) * num(p.ry); if (p.turn) e.drot += (a * 180) / Math.PI; break; }
      case "path": { const P = p.path ? pathOf(s, String(p.path)) : null; if (!P || !n) break; const u = (p.auto !== false ? t * num(p.speed, 0.1) : 0) + num(p.progress) / 100 - i * num(p.spread); const q = pathAt(P, p.pose ? round(P, u) : u);
        let qx = q.x, qy = q.y; const par = n.parent ? s.nodes[n.parent] : null; if (par) [qx, qy] = affApply(affInv(worldAff(s, par, false)), qx, qy);      // the path is in the world; the object moves in its parent
        if (!p.pose) { e.dx += qx - n.t.x + num(p.ox); e.dy += qy - n.t.y + num(p.oy); }      // pose = its place is written into the scene itself (posePaths: the selection box, handles and hit test follow it)
        if (p.orient !== false && p.orient !== 0) e.drot += q.ang + (p.oax === "-x" ? 180 : p.oax === "y" ? 90 : p.oax === "-y" ? -90 : 0);
        e.drot += num(p.orot); { const z = Math.pow(2, num(p.oz) / 50), w = (num(p.osw, 100) / 100) * z, h = (num(p.osh, 100) / 100) * z; if (w !== 1 || h !== 1) { e.sx = (e.sx ?? 1) * w; e.sy = (e.sy ?? 1) * h; } } break; }
      case "stagger": e.df -= i * num(p.step, 4) + Math.floor(seedOf(id + m.id) * num(p.random)); break;
      case "flicker": e.op *= 1 - num(p.amount, 0.5) * noise1(t * num(p.speed, 6) + sd * 50); break;
      case "blink": { const f = ((t * num(p.rate, 0.5) + i * num(p.spread)) % 1 + 1) % 1; if (f > num(p.duty, 0.85)) e.op = 0; break; }
      case "wind": e.wind = { w: { strength: num(p.strength, 0.6), direction: num(p.dir, 1) < 0 ? -1 : 1, gustSize: num(p.gust, 600), gustSpeed: num(p.gustSpeed, 140) }, turb: num(p.turb, 0.4), heightResp: num(p.heightResp, 0.6), objBend: num(p.objBend, 1), objStiff: num(p.objStiff, 0.5) }; break;
    }
  }
  return e;
}
let modSeq = 0;      // two modifiers made in the same moment must never share an id (one of them would be lost)
export const newMod = (type: ModType, targets: Id[] = []): Modifier => ({ id: "m" + Date.now().toString(36) + (modSeq++).toString(36) + Math.floor(Math.random() * 1296).toString(36), type, name: modMeta(type).label, on: true, targets, p: { ...modMeta(type).defaults } });
// Time freeze: the time an object lives at (seconds). Before "at - ramp" it is the real time; during the ramp the clock slows to a stop;
// then it holds for "length" frames (0 = forever); afterwards it continues from the frozen pose (or jumps back to the real time)
export function freezeTime(t: number, p: Modifier["p"], fps: number): number {
  const f = t * fps, at = num(p.at, 24), len = num(p.length, 24), R = Math.max(0, num(p.ramp));
  const r0 = at - R, held = R ? r0 + R / 2 : at;      // the frame shown while frozen
  if (f <= r0) return t;
  if (R && f < at) { const u = (f - r0) / R; return (r0 + R * (u - (u * u) / 2)) / fps; }
  if (len <= 0 || f < at + len) return held / fps;
  return (p.resume === "jump" ? f : held + (f - at - len)) / fps;
}
