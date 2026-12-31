// VFX particles (F1): an emitter is a scene object (a shape node with extra.emit) - its outline is where particles are born, its depth, place
// and layer order are the object's own. Forces are the physics modifiers (core/mods.ts) that have the emitter in their list.
// Same frame = same picture: every particle's random numbers come from the seed + its number, and a particle only depends on its own
// history. So frame F can be simulated from "F minus the longest life" and gives exactly what playing from the start gives (scrub, export).
// Built to be extended (F2 ripples, F3 fire, F4 impacts): new art = particleArt.ts, new looks = particlePresets.ts, new forces = applyForces.
import { boltSegs } from "./bolts";
import { plantSegs } from "./plants";
import type { Geom, Id, Scene, SceneNode, ShapeNode, Wind } from "./types";
import { PHYS, effectOf, modIndex, type Modifier } from "./mods";
import { burnAmt, burnBirth, burnLevel, burnMap, burnOf } from "./fxBurn";
import { GROUND_DEF, areaNodes, areaOf, guideOf, guides, spanAt } from "./fxArea";
import { bornIn, fitTo, fitWhole, shares, type Piece } from "./fxFill";
import { type Key, MODK, applyPose, poseNode, valueAt } from "./anim";
import { affApply, affMul, affOf, camAff, cubicAt, geomBox, worldAff, type Aff } from "./geom";
import { geomToPaths } from "./paths";
import { noise1, windAt } from "./motion";
import { ART } from "./particleArt";

export type EmitVal = number | string | boolean;
export interface Emitter { v: 1; preset?: string; art: string; pics?: Id[]; src?: Id; to?: Id; p: Record<string, EmitVal>; cur?: number[] }      // pics = own pictures (nodes used as particles); src = the shape it emits along; to = the object lightning strikes; cur = a recorded cursor path [frame, x, y, on]...
export const emitOf = (n: SceneNode | undefined): Emitter | undefined => (n?.kind === "shape" ? (n.extra as { emit?: Emitter } | undefined)?.emit : undefined);
export const EMK = "em.";      // track props of an emitter's settings: "em.rate", "em.c0"...

// ---- settings ----
export interface EmParam { k: string; label: string; g: "emit" | "look" | "blob" | "shader" | "ribbon" | "real" | "motion" | "ground" | "depth"; def: EmitVal; min?: number; max?: number; step?: number; unit?: string; color?: boolean; bool?: boolean; options?: [string, string][]; nokey?: boolean; tip?: string }
export const EM_PARAMS: EmParam[] = [
  { k: "zone", label: "Comes from", g: "emit", def: "area", nokey: true, options: [["point", "Point"], ["line", "Line"], ["area", "Area"], ["shape", "Shape"], ["cursor", "Cursor"]] },
  { k: "edge", label: "On the shape", g: "emit", def: "edge", nokey: true, options: [["edge", "Along its edge"], ["fill", "Inside it"], ["mid", "Its middle"], ["burn", "Its burning edge"]] },
  { k: "mode", label: "Timing", g: "emit", def: "flow", nokey: true, options: [["flow", "Continuous"], ["burst", "Burst"], ["hold", "Always there"]] },
  { k: "rate", label: "Amount / s", g: "emit", def: 60, min: 0, max: 3000, step: 1 },
  { k: "count", label: "Burst amount", g: "emit", def: 80, min: 1, max: 3000, step: 1 },
  { k: "over", label: "Burst goes on for (s)", g: "emit", def: 0, min: 0, max: 10, step: 0.05, nokey: true, tip: "0 = all at the same moment, more = they come one after the other in this time" },
  { k: "every", label: "Repeat every", g: "emit", def: 0, min: 0, max: 480, step: 1, nokey: true, tip: "Frames between bursts; 0 = one burst only" },
  { k: "start", label: "Start frame", g: "emit", def: 0, min: 0, max: 5000, step: 1, nokey: true },
  { k: "stop", label: "Stop frame", g: "emit", def: 0, min: 0, max: 5000, step: 1, nokey: true, tip: "0 = never" },
  { k: "pre", label: "Pre-run (s)", g: "emit", def: 0, min: 0, max: 20, step: 0.5, nokey: true, tip: "Started this long before frame 0. An effect with a later start frame begins from nothing there" },
  { k: "life", label: "Life (s)", g: "emit", def: 2, min: 0.05, max: 20, step: 0.05 },
  { k: "lifeVar", label: "Life variation", g: "emit", def: 0.3, min: 0, max: 1, step: 0.01 },
  { k: "seed", label: "Seed", g: "emit", def: 1, min: 0, max: 999, step: 1, tip: "Another mix of the same effect. With keys: from each key on the new particles come out in another mix" },
  { k: "reach", label: "Keys reach", g: "emit", def: "new", nokey: true, options: [["new", "New particles"], ["all", "All at once"]], tip: "New particles = like in nature: what already flies stays as it was born. All at once = every particle changes on the key" },

  { k: "size", label: "Size", g: "look", def: 30, min: 1, max: 600, step: 1 },
  { k: "sizeVar", label: "Size variation", g: "look", def: 0.4, min: 0, max: 1, step: 0.01 },
  { k: "s0", label: "Size at birth", g: "look", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "s1", label: "Size in middle", g: "look", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "s2", label: "Size at end", g: "look", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "mid", label: "Middle is at", g: "look", def: 0.5, min: 0.05, max: 0.95, step: 0.01 },
  { k: "cmode", label: "Colour", g: "look", def: "life", nokey: true, options: [["life", "Over its life"], ["random", "Random from a list"], ["own", "The object's own"]] },
  { k: "c0", label: "Colour at birth", g: "look", def: "#ffffff", color: true },
  { k: "c1", label: "Colour in middle", g: "look", def: "#ffffff", color: true },
  { k: "c2", label: "Colour at end", g: "look", def: "#ffffff", color: true },
  { k: "cols", label: "Colours", g: "look", def: "#ff5d5d,#ffc83d,#4cc38a,#4da3ff,#b07cff", nokey: true },
  { k: "cVar", label: "Colour variation", g: "look", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "shade", label: "Cartoon shading", g: "look", def: 0.6, min: 0, max: 1, step: 0.01 },
  { k: "op", label: "Opacity", g: "look", def: 1, min: 0, max: 1, step: 0.01 },
  { k: "fin", label: "Fade in", g: "look", def: 0.05, min: 0, max: 1, step: 0.01 },
  { k: "fout", label: "Fade out", g: "look", def: 0.2, min: 0, max: 1, step: 0.01 },
  { k: "dk", label: "Dark ones", g: "look", def: 0, min: 0, max: 0.8, step: 0.01, tip: "This share of the particles takes the dark colour: smoke puffs rolling through fire" },
  { k: "dkc", label: "Dark colour", g: "look", def: "#2a1820", color: true },
  { k: "glow", label: "Glow", g: "look", def: 0, min: 0, max: 2, step: 0.01 },
  { k: "glowSize", label: "Glow size", g: "look", def: 3, min: 1, max: 12, step: 0.1 },
  { k: "tw", label: "Twinkle", g: "look", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "twf", label: "Twinkle speed", g: "look", def: 1, min: 0.05, max: 10, step: 0.05 },
  { k: "add", label: "Adds light", g: "look", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "lit", label: "Lit by the scene's lights", g: "look", def: true, bool: true, nokey: true },

  { k: "flat", label: "Lies flat", g: "look", def: 0, min: 0, max: 0.95, step: 0.01, tip: "Squashed like a ring on the ground" },
  { k: "merge", label: "Merge into one cartoon shape", g: "blob", def: false, bool: true, nokey: true },
  { k: "melt", label: "Melt together (smooth)", g: "blob", def: false, bool: true, nokey: true, tip: "Off = round puffs that keep their bumps; on = one flowing shape (fire, trails, liquid)" },
  { k: "fuse", label: "How much they melt", g: "blob", def: 1, min: 0, max: 1, step: 0.01, tip: "Low = round lobes that just touch, high = one smooth flowing shape" },
  { k: "core", label: "Hot to cool colours", g: "blob", def: 0, min: 0, max: 1, step: 0.01, tip: "Colour runs from the birth colour (young, hot) to the oldest colour" },
  { k: "c3", label: "Oldest colour", g: "blob", def: "#4a1840", color: true },
  { k: "hot", label: "Hotter inside", g: "blob", def: 0.4, min: 0, max: 1.5, step: 0.01, tip: "The middle of the shape is hotter than its edge" },
  { k: "lick", label: "Flowing tongues", g: "blob", def: 0, min: 0, max: 2, step: 0.01, tip: "Thin hot streaks that run back through the cooler colours, like drawn flames" },
  { k: "blend", label: "Soft colour steps", g: "blob", def: 0, min: 0, max: 1, step: 0.01, tip: "0 = hard cartoon bands, 1 = a smooth gradient" },
  { k: "ageFade", label: "Old parts fade", g: "blob", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "halo", label: "Glow round it", g: "blob", def: 0, min: 0, max: 2, step: 0.01 },
  { k: "clip", label: "Flat base (cut at the emitter)", g: "blob", def: false, bool: true, nokey: true },
  { k: "cut", label: "Holes (dark puffs)", g: "blob", def: 0, min: 0, max: 0.6, step: 0.01, tip: "Some puffs cut holes instead: curling fire and smoke" },
  { k: "dark", label: "Dark puffs are painted", g: "blob", def: 0, min: 0, max: 1, step: 0.01, tip: "0 = they cut holes, 1 = they are painted in the line colour" },
  { k: "strand", label: "Dark puffs as thin strands", g: "blob", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "soft", label: "Soft edge", g: "blob", def: 0, min: 0, max: 1, step: 0.01, tip: "0 = hard cartoon edge, 1 = fog" },
  { k: "wob", label: "Edge wobble", g: "blob", def: 6, min: 0, max: 60, step: 0.5 },
  { k: "line", label: "Outline", g: "blob", def: 0, min: 0, max: 12, step: 0.1 },
  { k: "seam", label: "Lines between puffs", g: "blob", def: 0, min: 0, max: 8, step: 0.1, tip: "The drawn inner lines of a cartoon cloud" },
  { k: "lc", label: "Line colour", g: "blob", def: "#3a3a44", color: true },
  { k: "sh", label: "Shader drawing", g: "shader", def: "", nokey: true, tip: "Drawn live by a shader instead of a picture" },
  ...[1, 2, 3, 4, 5, 6].map((i): EmParam => ({ k: "k" + i, label: "Shape " + i, g: "shader", def: 0.5, min: 0, max: 1, step: 0.01 })),
  { k: "shv", label: "Drawing speed", g: "shader", def: 1, min: 0, max: 4, step: 0.05, tip: "How fast the drawing itself moves: licking, boiling, flowing, flickering" },
  { k: "join", label: "Shade as one mass", g: "shader", def: false, bool: true, nokey: true, tip: "All the puffs together get one shadow side, one light side and one outline: a real drawn cloud" },
  { k: "rot0", label: "Turned°", g: "shader", def: 0, min: -180, max: 180, step: 1 },
  { k: "rotVar", label: "Turned at random", g: "shader", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "ox", label: "Shift right", g: "shader", def: 0, min: -1000, max: 1000, step: 1 },
  { k: "oy", label: "Shift down", g: "shader", def: 0, min: -1000, max: 1000, step: 1 },
  { k: "asp", label: "Wide / tall", g: "shader", def: 1, min: 0.1, max: 6, step: 0.01, tip: "1 = square, 2 = twice as wide" },
  { k: "ribbon", label: "Flame ribbon (drawn by a shader)", g: "ribbon", def: false, bool: true, nokey: true, tip: "One flowing drawn shape instead of particles: trails, flames, slashes, wind. Uses Life, Speed, Direction, Size, Snaking and the colours" },
  { k: "rc4", label: "Coldest colour", g: "ribbon", def: "#2a1836", color: true },
  { k: "rcool", label: "Cools along its length", g: "ribbon", def: 1, min: 0.2, max: 3, step: 0.01 },
  { k: "rflow", label: "Flow speed", g: "ribbon", def: 1, min: 0, max: 4, step: 0.01 },
  { k: "rwarp", label: "Curl", g: "ribbon", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "redge", label: "Ragged edge", g: "ribbon", def: 0.5, min: 0, max: 2, step: 0.01 },
  { k: "rhead", label: "Head length", g: "ribbon", def: 0.2, min: 0.01, max: 0.9, step: 0.01, tip: "How far back the point of the head reaches" },
  { k: "rtail", label: "Tail swells into smoke", g: "ribbon", def: 0, min: 0, max: 1.5, step: 0.01, tip: "0 = the tail thins into wisps, more = it billows wide like smoke" },
  { k: "rslow", label: "Slows down", g: "ribbon", def: 1, min: 0, max: 6, step: 0.01 },
  { k: "rlift", label: "Rises", g: "ribbon", def: 0, min: -2000, max: 2000, step: 1 },
  { k: "twos", label: "On twos (hand-drawn timing)", g: "ribbon", def: false, bool: true, nokey: true },
  { k: "real", label: "Real map", g: "real", def: "", nokey: true, options: [["flame", "Flame"], ["boom", "Fire ball"], ["smoke", "Smoke"], ["wisp", "Thin smoke"], ["dot", "Light point"], ["crown", "Water crown"], ["column", "Water column"], ["splat", "Water burst"], ["gush", "Rolling water"], ["ring", "Rings on water"], ["drop", "Drop"], ["bolt", "Lightning"], ["crack", "Ground crack"], ["split", "The earth opens"], ["glass", "Broken glass"], ["dry", "Broken plates"], ["rock", "Stones"], ["brick", "Bricks"], ["wood", "Wood splinters"], ["shard", "Glass pieces"], ["metal", "Metal pieces"], ["wave", "Shockwave"], ["slash", "Blade cut"], ["leaf", "Leaf"], ["maple", "Maple leaf"], ["petal", "Petal"], ["feather", "Feather"], ["seed", "Dandelion seed"], ["bfly", "Butterfly"], ["plant", "Growing plant"], ["ice", "Ice pieces"], ["spike", "Ice crystal"], ["iceb", "Ice block"], ["frost", "Frost"], ["flake", "Snowflake"]], tip: "Every particle plays a real 3D simulation: fire and smoke lit from all sides, or water that bends what is behind it" },
  { k: "chip", label: "Broken shape", g: "real", def: 0.5, min: 0, max: 1, step: 0.01, tip: "0 = almost whole, 1 = badly broken: every piece breaks in its own way" },
  { k: "long", label: "Long or round", g: "real", def: 1, min: 0.3, max: 2.5, step: 0.01, tip: "Stretches the pieces: splinters, planks, slabs" },
  { k: "blur", label: "Motion blur", g: "real", def: 0.5, min: 0, max: 2, step: 0.01, tip: "Fast pieces smear along their way" },
  { k: "shad", label: "Shadow on the ground", g: "real", def: 0.5, min: 0, max: 1, step: 0.01, tip: "Needs a Ground below" },
  { k: "wwid", label: "Width of the wave", g: "real", def: 0.25, min: 0.03, max: 1, step: 0.01 },
  { k: "wair", label: "White air", g: "real", def: 0.3, min: 0, max: 1.5, step: 0.01, tip: "The air behind the front turns to mist for a moment" },
  { k: "sarc", label: "How far round°", g: "real", def: 170, min: -360, max: 360, step: 1, tip: "0 = a straight cut, 180 = half a circle, 360 = all the way round. Below 0 it runs the other way" },
  { k: "sstr", label: "Streaks", g: "real", def: 0.6, min: 0, max: 1, step: 0.01, tip: "Fine lines along the cut, like a fast brush" },
  { k: "curlz", label: "Curled", g: "real", def: 0.4, min: 0, max: 1.5, step: 0.01, tip: "0 = flat like paper" },
  { k: "flap", label: "Wing beats per second", g: "real", def: 5, min: 0, max: 20, step: 0.1 },
  { k: "leafs", label: "Leaves", g: "real", def: 0.6, min: 0, max: 1, step: 0.01 },
  { k: "leafsz", label: "Leaf and flower size", g: "real", def: 60, min: 4, max: 300, step: 1 },
  { k: "flwr", label: "Flowers", g: "real", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "thorn", label: "Thorns", g: "real", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "upw", label: "Grows upward", g: "real", def: 0.3, min: 0, max: 1, step: 0.01 },
  { k: "swayp", label: "Sways in the wind", g: "real", def: 0.12, min: 0, max: 1, step: 0.01 },
  { k: "blen", label: "Length", g: "real", def: 600, min: 1, max: 4000, step: 1, tip: "How far the bolt reaches, when it does not strike an object" },
  { k: "bjag", label: "Jagged", g: "real", def: 0.6, min: 0, max: 1.5, step: 0.01 },
  { k: "bfork", label: "Branches", g: "real", def: 0.6, min: 0, max: 2, step: 0.01 },
  { k: "bbow", label: "Bends", g: "real", def: 0, min: -1, max: 1, step: 0.01, tip: "Goes round in a curve. Below 0: some to one side, some to the other" },
  { k: "bhz", label: "New shapes per second", g: "real", def: 0, min: 0, max: 30, step: 0.5, tip: "0 = the bolt keeps its shape, 12 = it jumps about like an electric arc" },
  { k: "cgrow", label: "Runs out in (part of life)", g: "real", def: 0.15, min: 0, max: 1, step: 0.01, tip: "0 = there at once" },
  { k: "bflick", label: "Flickers", g: "real", def: 0.6, min: 0, max: 1, step: 0.01, tip: "Strikes again two or three times and dies out in between, like real lightning" },
  { k: "cwide", label: "How far it opens", g: "real", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "cdeep", label: "Deep", g: "real", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "cplate", label: "Loose plates", g: "real", def: 0.6, min: 0, max: 2, step: 0.01, tip: "The pieces between the cracks tilt and catch the light" },
  { k: "clear", label: "Clear like water", g: "real", def: 0.8, min: 0, max: 1, step: 0.01, tip: "1 = clear water, 0.5 = slime, 0 = paint, milk or mud: nothing shows through" },
  { k: "foamy", label: "Foam", g: "real", def: 0.6, min: 0, max: 2, step: 0.01, tip: "White water where it breaks up" },
  { k: "bend", label: "Bends the background", g: "real", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "shine", label: "Shine", g: "real", def: 1, min: 0, max: 3, step: 0.01, tip: "Bright reflections of the light and the sky" },
  { k: "heat", label: "Heat", g: "real", def: 0, min: 0, max: 4, step: 0.01, tip: "How hot it starts: 0 = cold smoke, 1 = fire, more = white hot" },
  { k: "heatVar", label: "Heat variation", g: "real", def: 0.35, min: 0, max: 1, step: 0.01 },
  { k: "cool", label: "Cools down", g: "real", def: 0, min: 0, max: 8, step: 0.05 },
  { k: "fc0", label: "Hottest fire", g: "real", def: "#fff0c0", color: true },
  { k: "fc1", label: "Fire", g: "real", def: "#ff8a20", color: true },
  { k: "fc2", label: "Coolest fire", g: "real", def: "#d8230c", color: true },
  { k: "sunl", label: "Light on it", g: "real", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "ldir", label: "Light comes from°", g: "real", def: -125, min: -180, max: 180, step: 1, tip: "-90 = from above, 180 = from the left, 0 = from the right" },
  { k: "amb", label: "Light from the sky", g: "real", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "firel", label: "Fire lights the smoke", g: "real", def: 1, min: 0, max: 3, step: 0.01 },
  { k: "ero", label: "Eaten away at the end", g: "real", def: 0.35, min: 0, max: 1, step: 0.01, tip: "Thin parts go first, then holes open, instead of only fading" },
  { k: "addEnd", label: "Fire turns into smoke", g: "real", def: 1, min: 0, max: 1, step: 0.01, tip: "Adds light while it is hot, then covers like normal smoke" },
  { k: "pace", label: "Boiling speed", g: "real", def: 1, min: 0, max: 4, step: 0.01 },
  { k: "older", label: "Starts older (random)", g: "real", def: 0, min: 0, max: 1, step: 0.01, tip: "Each one starts at another moment of its map" },
  { k: "rsoft", label: "Out of focus", g: "real", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "feet", label: "Soft foot", g: "real", def: 0, min: 0, max: 1, step: 0.01, tip: "Flames without a flat bottom, for flying fire" },
  { k: "anc", label: "Stands on its spot", g: "real", def: false, bool: true, nokey: true, tip: "The bottom of the flame stays where it was born" },
  { k: "toon", label: "Cartoon look", g: "real", def: 0, min: 0, max: 1, step: 0.01, tip: "0 = real, 1 = clear steps of light and colour with a crisp edge, to match flat drawings" },
  { k: "speed", label: "Speed", g: "motion", def: 100, min: -3000, max: 3000, step: 1 },
  { k: "speedVar", label: "Speed variation", g: "motion", def: 0.3, min: 0, max: 1, step: 0.01 },
  { k: "dir", label: "Direction°", g: "motion", def: 90, min: -180, max: 180, step: 1, tip: "0 = right, 90 = down, -90 = up" },
  { k: "out", label: "Straight out of the edge", g: "motion", def: false, bool: true, nokey: true, tip: "Shape emitters: fly away from the outline" },
  { k: "spread", label: "Spread°", g: "motion", def: 20, min: 0, max: 360, step: 1 },
  { k: "grav", label: "Falls (pull down)", g: "motion", def: 0, min: -2000, max: 3000, step: 10, tip: "Its own gravity: more = falls faster, below 0 = rises" },
  { k: "damp", label: "Slows down", g: "motion", def: 0, min: 0, max: 12, step: 0.05, tip: "Air resistance: flies out fast, then hangs" },
  { k: "gnd", label: "Ground below", g: "motion", def: -1, min: -1, max: 1500, step: 1, tip: "Its own ground this far under the effect (-1 = none); what happens there is set under Forces" },
  { k: "wave", label: "Snaking", g: "motion", def: 0, min: 0, max: 600, step: 1, tip: "The whole stream swings from side to side as one (trails, hoses, ribbons)" },
  { k: "wavef", label: "Snaking speed", g: "motion", def: 1.5, min: 0.1, max: 8, step: 0.05 },
  { k: "wind", label: "Scene wind", g: "motion", def: 0.5, min: 0, max: 4, step: 0.01, tip: "How much the scene's wind carries it" },
  { k: "wan", label: "Wander", g: "motion", def: 0, min: 0, max: 400, step: 1, tip: "Each one drifts its own way" },
  { k: "wanf", label: "Wander speed", g: "motion", def: 0.5, min: 0.05, max: 4, step: 0.01 },
  { k: "turb", label: "Rolling air", g: "motion", def: 0, min: 0, max: 1500, step: 1, tip: "Swirling air that carries them round each other" },
  { k: "turbs", label: "Swirl size", g: "motion", def: 260, min: 30, max: 1500, step: 1 },
  { k: "turbf", label: "Swirl speed", g: "motion", def: 0.6, min: 0, max: 4, step: 0.01 },
  { k: "orb", label: "Goes round°/s", g: "motion", def: 0, min: -1080, max: 1080, step: 1, tip: "Circles round the middle of the effect, in front of it and behind it: a whirl of leaves, a snow storm round somebody" },
  { k: "spin", label: "Spin°/s", g: "motion", def: 0, min: -1080, max: 1080, step: 1 },
  { k: "spinVar", label: "Spin variation", g: "motion", def: 1, min: 0, max: 1, step: 0.01 },
  { k: "tum", label: "Tumble (flips/s)", g: "motion", def: 0, min: 0, max: 8, step: 0.05, tip: "Turns over like paper" },
  { k: "align", label: "Point where it flies", g: "motion", def: false, bool: true, nokey: true },
  { k: "str", label: "Speed stretch", g: "motion", def: 0, min: 0, max: 4, step: 0.01 },
  { k: "carry", label: "Emitter's speed", g: "motion", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "auto", label: "Flies back when it moves", g: "motion", def: false, bool: true, nokey: true, tip: "Trails: standing still they stream in their direction; on something that moves they stay behind it" },
  { k: "follow", label: "Sticks to emitter", g: "motion", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "deep", label: "Depth spread", g: "motion", def: 0, min: 0, max: 1, step: 0.01, tip: "Some far (small, slow), some near" },

  { k: "dz", label: "Flies through depth", g: "depth", def: false, bool: true, nokey: true, tip: "Each particle starts far away (small) and comes near (big) during its life, or the other way round" },
  { k: "ds", label: "Size at the start", g: "depth", def: 0.1, min: 0.01, max: 6, step: 0.01, tip: "0.1 = far away, 1 = where the effect stands, 3 = close to the camera" },
  { k: "de", label: "Size at the end", g: "depth", def: 1, min: 0.01, max: 6, step: 0.01 },
  { k: "dtx", label: "Arrives sideways", g: "depth", def: 0, min: -3000, max: 3000, step: 1, tip: "How far beside its start it arrives" },
  { k: "dty", label: "Arrives down / up", g: "depth", def: 300, min: -3000, max: 3000, step: 1 },
  { k: "land", label: "When it lands", g: "ground", def: "bounce", nokey: true, options: [["bounce", "Bounce"], ["splash", "Splash"], ["stay", "Stay"], ["gone", "Vanish"]] },
  { k: "strip", label: "Ground depth", g: "ground", def: 0, min: 0, max: 800, step: 1, tip: "Land spread over a strip of ground this tall" },
  { k: "spl", label: "Splash size", g: "ground", def: 40, min: 4, max: 300, step: 1 },
];
export const EM_BY = new Map(EM_PARAMS.map((q) => [q.k, q]));
const DEF: Record<string, EmitVal> = Object.fromEntries(EM_PARAMS.map((q) => [q.k, q.def]));
export const emVal = (e: Emitter, k: string): EmitVal => e.p[k] ?? DEF[k];
export const emProp = (n: SceneNode, p: string): number | string | undefined => { const e = emitOf(n), q = EM_BY.get(p.slice(EMK.length)); if (!e || !q || q.nokey) return undefined; const v = emVal(e, q.k); return typeof v === "boolean" ? undefined : v; };
export function setEmit(n: SceneNode, patch: Partial<Emitter>, p?: Record<string, EmitVal>): SceneNode {
  const e = emitOf(n); if (!e) return n;
  return { ...n, extra: { ...(n.extra ?? {}), emit: { ...e, ...patch, p: { ...e.p, ...(p ?? {}) } } } } as SceneNode;
}
export const setEmProp = (n: SceneNode, p: string, v: number | string): SceneNode => (emProp(n, p) === undefined || emProp(n, p) === v ? n : setEmit(n, {}, { [p.slice(EMK.length)]: v }));

// ---- numbers ----
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
// a random number 0..1 for particle i, channel c (no state: any particle can be made at any time)
export function rnd(seed: number, i: number, c: number): number {
  let h = Math.imul(seed + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35) ^ Math.imul(c + 7, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296;
}
export const MAX_ALIVE = 20000;      // per emitter: the amount is lowered to stay under it
const SPLASH_S = 0.34, SUB = 2;
// rolling air: a smooth field without sources or drains (nothing piles up in it): the speed at x, y, time t, about -1 .. 1
const TB = [[1.00, 0.31, 0.0, 1.0, 1.0], [-0.47, 0.93, 2.1, -0.8, 1.0], [0.62, -1.12, 4.0, 1.3, 0.8], [1.83, 0.74, 1.3, -1.7, 0.45], [-1.21, 1.77, 5.2, 1.9, 0.45], [2.9, -2.1, 0.7, 2.6, 0.22]];
export function rollAt(x: number, y: number, t: number, out: [number, number]): [number, number] { let u = 0, v = 0; for (const [a, b, p, w, k] of TB) { const c = Math.cos(a * x + b * y + p + w * t) * k; u += b * c; v -= a * c; } out[0] = u * 0.5; out[1] = v * 0.5; return out; }
const RO: [number, number] = [0, 0];

// ---- where particles are born: points on / in an outline (local space) ----
export interface Zone { edge: Float32Array; cum: Float32Array; box: { x0: number; y0: number; x1: number; y1: number }; loops: number[][]; ring: boolean }      // edge = x0 y0 x1 y1 per segment
const ZONES = new WeakMap<Geom, Zone>();
export function zoneOf(g: Geom): Zone {
  let z = ZONES.get(g); if (z) return z;
  const seg: number[] = [], loops: number[][] = [];
  for (const sp of geomToPaths(g)) {
    const N = sp.nodes, loop: number[] = []; if (!N.length) continue;
    for (let i = 0; i < (sp.closed ? N.length : N.length - 1); i++) {
      const a = N[i], b = N[(i + 1) % N.length], flat = !a.ox && !a.oy && !b.ix && !b.iy, K = flat ? 1 : 12; let x = a.x, y = a.y; loop.push(x, y);
      for (let k = 1; k <= K; k++) { const [qx, qy] = flat ? [b.x, b.y] : cubicAt([a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y], k / K); seg.push(x, y, qx, qy); if (k < K) loop.push(qx, qy); x = qx; y = qy; }
    }
    if (loop.length >= 6) loops.push(loop);
  }
  const n = seg.length / 4, cum = new Float32Array(n + 1); for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + Math.hypot(seg[i * 4 + 2] - seg[i * 4], seg[i * 4 + 3] - seg[i * 4 + 1]);
  z = { edge: new Float32Array(seg), cum, box: geomBox(g), loops, ring: loops.length > 0 }; ZONES.set(g, z); return z;
}
// only the outer line stays: a piece of outline with drawing on both sides (an eye, a fold, a seam) is taken out. A face with 200 small shapes
// would else pull nearly all the particles to the head.
function silhouette(seg: number[], loops: number[][], e: number): void {
  const bx = loops.map((L) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < L.length; i += 2) { a = Math.min(a, L[i]); c = Math.max(c, L[i]); b = Math.min(b, L[i + 1]); d = Math.max(d, L[i + 1]); } return [a, b, c, d]; });
  const inside = (x: number, y: number) => loops.some((L, i) => x > bx[i][0] && x < bx[i][2] && y > bx[i][1] && y < bx[i][3] && inLoops([L], x, y)), out: number[] = [];
  for (let i = 0; i < seg.length; i += 4) { const dx = seg[i + 2] - seg[i], dy = seg[i + 3] - seg[i + 1], l = Math.hypot(dx, dy); if (l < 1e-6) continue; const x = (seg[i] + seg[i + 2]) / 2, y = (seg[i + 1] + seg[i + 3]) / 2, nx = (-dy / l) * e, ny = (dx / l) * e; if (!inside(x + nx, y + ny) || !inside(x - nx, y - ny)) out.push(seg[i], seg[i + 1], seg[i + 2], seg[i + 3]); }
  if (out.length) { seg.length = 0; for (const v of out) seg.push(v); }
}
// a whole object or character: the outer line of all its shapes together, in its own space
const NZ = new WeakMap<object, Zone>();
export function zoneNode(s: Scene, n: SceneNode): Zone {
  if (n.kind === "shape") return zoneOf(n.geom); let z = NZ.get(n); if (z) return z;
  const seg: number[] = [], loops: number[][] = [], B = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const eat = (q: SceneNode, m: Aff) => { if (!q.visible) return; if (q.kind === "group") { q.children.forEach((c) => s.nodes[c] && eat(s.nodes[c], affMul(m, affOf(s.nodes[c].t)))); return; } if (emitOf(q) || !q.fill) return; const zz = zoneOf(q.geom), E = zz.edge;
    for (let i = 0; i < E.length; i += 2) { const x = m[0] * E[i] + m[2] * E[i + 1] + m[4], y = m[1] * E[i] + m[3] * E[i + 1] + m[5]; seg.push(x, y); B.x0 = Math.min(B.x0, x); B.x1 = Math.max(B.x1, x); B.y0 = Math.min(B.y0, y); B.y1 = Math.max(B.y1, y); }
    for (const L of zz.loops) { const o: number[] = []; for (let i = 0; i < L.length; i += 2) o.push(m[0] * L[i] + m[2] * L[i + 1] + m[4], m[1] * L[i] + m[3] * L[i + 1] + m[5]); loops.push(o); } };
  eat(n, [1, 0, 0, 1, 0, 0]); silhouette(seg, loops, Math.max(0.5, Math.hypot(B.x1 - B.x0, B.y1 - B.y0) * 0.004));
  const k = seg.length / 4, cum = new Float32Array(k + 1); for (let i = 0; i < k; i++) cum[i + 1] = cum[i] + Math.hypot(seg[i * 4 + 2] - seg[i * 4], seg[i * 4 + 3] - seg[i * 4 + 1]);
  z = { edge: new Float32Array(seg), cum, box: k ? B : { x0: -10, y0: -10, x1: 10, y1: 10 }, loops, ring: true }; NZ.set(n, z); return z;
}
export const inLoops = (L: number[][], x: number, y: number) => { let c = false; for (const p of L) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
// a birth point (x, y) + the outline's direction outwards there (nx, ny; 0, 0 = none)
function birthPoint(z: Zone, zone: string, edge: string, seed: number, i: number): [number, number, number, number] {
  const B = z.box; if (zone === "shape" && edge === "mid") return [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, 0, 0];
  if (zone === "point" || zone === "cursor") { const a = rnd(seed, i, 1) * 6.283185, r = Math.sqrt(rnd(seed, i, 2)); return [(B.x0 + B.x1) / 2 + (Math.cos(a) * r * (B.x1 - B.x0)) / 2, (B.y0 + B.y1) / 2 + (Math.sin(a) * r * (B.y1 - B.y0)) / 2, 0, 0]; }
  if ((zone === "line" || (zone === "shape" && edge === "edge")) && z.cum.length > 1) {
    const L = z.cum[z.cum.length - 1] * rnd(seed, i, 1); let lo = 0, hi = z.cum.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (z.cum[m] <= L) lo = m; else hi = m - 1; }
    const o = lo * 4, E = z.edge, d = z.cum[lo + 1] - z.cum[lo] || 1, u = (L - z.cum[lo]) / d; let nx = (E[o + 3] - E[o + 1]) / d, ny = -(E[o + 2] - E[o]) / d; const x = E[o] + (E[o + 2] - E[o]) * u, y = E[o + 1] + (E[o + 3] - E[o + 1]) * u;
    if (zone === "line") return [x, y, 0, 0];
    if (nx * (x - (B.x0 + B.x1) / 2) + ny * (y - (B.y0 + B.y1) / 2) < 0) { nx = -nx; ny = -ny; }
    return [x, y, nx, ny];
  }
  for (let k = 0; k < 24; k++) { const x = B.x0 + (B.x1 - B.x0) * rnd(seed, i, 1 + k * 2), y = B.y0 + (B.y1 - B.y0) * rnd(seed, i, 2 + k * 2); if (!z.loops.length || (z.ring && z.loops.length > 4 ? z.loops.some((q) => inLoops([q], x, y)) : inLoops(z.loops, x, y))) return [x, y, 0, 0]; }
  return [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, 0, 0];
}

// ---- the simulation of one emitter ----
export const F_N = 30;      // numbers per particle
export const PF = { birth: 0, life: 1, x: 2, y: 3, px: 4, py: 5, vx: 6, vy: 7, a: 8, pa: 9, va: 10, size: 11, i: 12, land: 13, ex: 14, ey: 15, pex: 16, pey: 17, g: 18, d: 19, sc: 20, ox: 21, oy: 22, bx: 23, by: 24, sd: 25, gi: 26, gd: 27, gy: 28, rgb: 29 } as const;      // land = the frame it touched the ground (-1 = in the air); ex / ey = the speed it is seen moving at (with wind); g = its own ground offset; d = its depth share; sc = how big the emitter was when it was born; ox oy = where the emitter stood then, bx by = its own birth place; sd = the seed it was born with; gi gd gy = the drawn ground it falls to (-1 = none), how far to its front (0 back .. 1 front), its height there; rgb = the colour of the object it came off (-1 = none)
export interface Snap { n: number; s: Float32Array; f: number }      // everything alive between frame f - 1 and f, with where it was at both
interface Sim { key: string; f0: number; cum: number[]; at: number; n: number; s: Float32Array; win: number; snaps: Map<number, Snap>; mats: Map<number, Aff>; posed: Map<number, Scene>; other?: Map<Id, Sim>; gnds?: { f: number; G: DrawnGround[] }; fill?: { g: number; F: Fill } }
interface DrawnGround { loops: number[][]; aim: number; far: number; bnc: number; slide: number; share: number }
const SIMS = new Map<Id, Sim>();
export const resetParticles = () => SIMS.clear();
const ids = new WeakMap<object, number>(); let idSeq = 1; const oid = (o: object | undefined) => { if (!o) return 0; let v = ids.get(o); if (!v) ids.set(o, (v = idSeq++)); return v; };

const modsFor = (s: Scene, id: Id) => (s.mods ?? []).filter((m) => m.on && m.targets.includes(id));
const chain = (s: Scene, n: SceneNode): SceneNode[] => { const out: SceneNode[] = [n]; let p = n.parent ? s.nodes[n.parent] : undefined; while (p && out.length < 99) { out.push(p); p = p.parent ? s.nodes[p.parent] : undefined; } return out; };
const LOOK = new Set(EM_PARAMS.filter((q) => (q.g === "look" || q.g === "blob" || q.g === "shader" || q.g === "ribbon" || q.g === "real" || q.g === "depth" || q.k === "reach") && !["size", "sizeVar"].includes(q.k)).map((q) => q.k));      // read when drawing: changing them keeps the simulation
const burnKey = (n: SceneNode) => { const b = burnOf(n); if (!b) return 0; const { amt: a, ...p } = b.p; return [b.box, p]; };
function simKey(s: Scene, n: ShapeNode, e: Emitter): string {
  const T = s.anim?.tracks ?? {}, tr = T[n.id] ?? {}, bare = (id: Id, t: SceneNode["t"]) => { const k = T[id] ?? {}; return Object.entries(t).filter(([a]) => !k["t." + a]); };
  const src = e.src ? s.nodes[e.src] : undefined, holders = [n as SceneNode, ...(src ? [src] : [])].flatMap((q) => chain(s, q));
  const ax = areaOf(n), marks = [...(ax?.born ? areaNodes(s, ax) : []), ...(ax?.noGround || !grounded(s, n, e) ? [] : guides(s, "ground"))];
  return JSON.stringify([ax ? [ax.born, ax.far, ax.noGround, ax.way, ax.size, ax.dens, ax.born ? bodySize(s, n) : 0, ax.born && n.parent ? n.t.y : 0] : 0, marks.map((q) => [q.id, oid(q.geom), q.stroke?.width ?? 0, guideOf(q), chain(s, q).map((w) => [bare(w.id, w.t), Object.entries(T[w.id] ?? {}).filter(([k]) => k.startsWith("t."))])]), e.src, e.cur ? oid(e.cur) : 0, Object.entries(e.p).filter(([k]) => !LOOK.has(k) && !tr[EMK + k]), Object.entries(tr).filter(([k]) => k.startsWith(EMK) && !LOOK.has(k.slice(3))), s.anim?.fps ?? 24, s.frame.w, s.frame.h, T["wind:"] ?? s.wind,
    holders.map((q) => [q.id, bare(q.id, q.t), Object.entries(T[q.id] ?? {}).filter(([k]) => k.startsWith("t.")), (q.extra as { rig?: unknown } | undefined)?.rig ? [oid(T[q.id]), oid(s.anim?.mclips)] : 0]), src && emVal(e, "edge") === "burn" ? [burnKey(src), Object.entries(T[src.id] ?? {}).filter(([k]) => k === "bn.amt")] : 0, oid(src?.kind === "shape" ? src.geom : src && emVal(e, "edge") === "burn" ? src.children : src ?? n.geom),
    (s.mods ?? []).filter((m) => m.on && holders.some((q) => m.targets.includes(q.id))).map((m) => { const k = T[MODK + m.id] ?? {}; return [m.id, m.type, Object.entries(m.p).filter(([a]) => !k["p." + a]), k, m.targets.indexOf(n.id)]; })]);
}
// where the emitter (or the shape it follows) stands at frame f: its keys, its parents' keys, its motion modifiers, a rigged parent's pose
function matAt(s: Scene, sim: Sim, n: SceneNode, f: number): Aff {
  const hit = sim.mats.get(f); if (hit) return hit;
  const F = Math.max(0, f), C = chain(s, n), fps = s.anim?.fps ?? 24; let S = s;
  if (C.some((q) => (q.extra as { rig?: unknown } | undefined)?.rig)) { let q = sim.posed.get(F); if (!q) { if (sim.posed.size > 64) sim.posed.clear(); sim.posed.set(F, (q = applyPose(s, F, new Set([C[C.length - 1].id])))); } S = q; }
  const MI = s.mods?.length ? modIndex(s) : null; let m: Aff = [1, 0, 0, 1, 0, 0];
  for (const q0 of C) {
    const q = S === s ? poseNode(s, q0, F) : S.nodes[q0.id] ?? q0, ml = MI?.get(q.id)?.filter((x) => !PHYS.includes(x.m.type) && x.m.type !== "wind"), e = ml?.length ? effectOf(s, q.id, ml, f / fps) : null;
    m = affMul(affOf(e ? { ...q.t, x: q.t.x + e.dx, y: q.t.y + e.dy, rot: q.t.rot + e.drot, sx: q.t.sx * (1 + e.ds), sy: q.t.sy * (1 + e.ds) } : q.t), m);
  }
  if (sim.mats.size > 4000) sim.mats.clear(); sim.mats.set(f, m); return m;
}
// the recorded cursor at frame f (null = not pressed)
export function cursorAt(cur: number[] | undefined, f: number): [number, number] | null {
  if (!cur?.length) return null; let i = 0; while (i + 4 < cur.length && cur[i + 4] <= f) i += 4;
  if (cur[i] > f || !cur[i + 3]) return null; if (i + 4 >= cur.length) return cur[i] >= f ? [cur[i + 1], cur[i + 2]] : null;
  const u = (f - cur[i]) / Math.max(1e-6, cur[i + 4] - cur[i]); return [cur[i + 1] + (cur[i + 5] - cur[i + 1]) * u, cur[i + 2] + (cur[i + 6] - cur[i + 2]) * u];
}
// a setting at a frame (its keys, else its value)
function reader(s: Scene, id: Id, e: Emitter) { const tr = s.anim?.tracks[id]; return (k: string, f: number): number => { const ks = tr?.[EMK + k]; if (k === "seed" && ks?.length) { let v = ks[0]; for (const q of ks) if (q.f <= f) v = q; return Math.round(num(v.v, 1)); }      // (a seed jumps from key to key: there is nothing between two mixes)
  return ks?.length ? num(valueAt(ks, Math.max(0, f)), num(DEF[k])) : num(emVal(e, k)); }; }
const maxOf = (s: Scene, id: Id, e: Emitter, k: string) => { const ks = s.anim?.tracks[id]?.[EMK + k]; return ks?.length ? Math.max(...ks.map((q) => num(q.v))) : num(emVal(e, k)); };
const at = (s: Scene, m: Modifier, f: number): Modifier["p"] => { const tr = s.anim?.tracks[MODK + m.id]; if (!tr) return m.p; const p = { ...m.p }; for (const k in tr) { const v = valueAt(tr[k], Math.max(0, f)); if (v !== undefined) p[k.slice(2)] = v; } return p; };

// drawn ground (fxArea.ts): used by everything that already falls onto a ground
const grounded = (s: Scene, n: ShapeNode, e: Emitter) => num(emVal(e, "gnd")) >= 0 || !!s.anim?.tracks[n.id]?.[EMK + "gnd"] || (s.mods ?? []).some((m) => m.on && m.type === "collide" && m.targets.includes(n.id));
function areaMat(s: Scene, sim: Sim, q: ShapeNode, f: number): Aff { const M = (sim.other ??= new Map()); let z = M.get(q.id); if (!z) M.set(q.id, (z = { mats: new Map(), posed: new Map() } as unknown as Sim)); return matAt(s, z, q, f); }
const aimX = (g: DrawnGround, r: number): number | null => { let a = Infinity, b = -Infinity; for (const p of g.loops) for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return b > a ? a + (b - a) * (0.04 + 0.92 * r) : null; };
const areaBox = (Z: Piece[]): [number, number] => { let a = Infinity, b = -Infinity; for (const q of Z) for (const [x, y] of [[q.z.box.x0, q.z.box.y0], [q.z.box.x1, q.z.box.y0], [q.z.box.x0, q.z.box.y1], [q.z.box.x1, q.z.box.y1]]) { const v = q.b[1] * x + q.b[3] * y + q.b[5]; a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; };
// one big thing (a crack, a cut, a bolt, a wave) stays one thing in an area too
const ALONE = new Set(["crack", "split", "glass", "dry", "frost", "slash", "wave", "bolt", "crown", "column", "splat", "beam", "rune"]), VOLUME = new Set(["flame", "boom", "smoke", "wisp", "gush"]);
const WHOLE = new Set(["crown", "column", "splat"]);      // whole splashes: several next to each other on a long drawing
const alone = (e: Emitter) => ALONE.has(String(emVal(e, "real"))) || ALONE.has(String(emVal(e, "sh"))) || !!emVal(e, "ribbon");
/** the size of the flames or puffs of the whole effect (0 = only sparks, drops, leaves): all its layers grow and shrink together */
function bodySize(s: Scene, n: ShapeNode): number { const G = n.parent ? s.nodes[n.parent] : undefined; let m = 0, hot = 0; for (const id of G?.kind === "group" ? G.children : [n.id]) { const e = emitOf(s.nodes[id]); if (!e || alone(e)) continue; const z = num(emVal(e, "size")); if (z >= 36 || VOLUME.has(String(emVal(e, "real")))) m = Math.max(m, z); if (["flame", "boom"].includes(String(emVal(e, "real")))) hot = Math.max(hot, z); } return hot || m; }      // (a fire is as big as its flames, not as its smoke)
interface Fill { P: Piece[]; W: number[]; edge: boolean; k: number; n: number; up: number }
// the drawn places an effect is born in between the frames f and g: the pieces, how big it is there (k), how many times as many (n) and how far above its birth place this layer starts (smoke over flames)
function fillAt(s: Scene, sim: Sim, n: ShapeNode, e: Emitter, f: number, g: number): Fill | null {
  const a = areaOf(n); if (!a?.born) return null; const N = areaNodes(s, a); if (!N.length) return null; if (sim.fill?.g === g) return sim.fill.F;
  const P = N.map((q): Piece => ({ z: zoneOf(q.geom), a: areaMat(s, sim, q, f), b: areaMat(s, sim, q, g), w: q.stroke?.width ?? 0, open: !!q.stroke })), edge = a.born === "edge", W = shares(P, edge), m = matAt(s, sim, n, g), sc = Math.max(0.001, Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])));
  const B = zoneOf(n.geom).box, kind = String(emVal(e, "real")), hold = emVal(e, "mode") === "hold", burst = emVal(e, "mode") === "burst", alive = hold || burst ? num(emVal(e, "count")) : num(emVal(e, "rate")) * num(emVal(e, "life")), dot = kind === "dot" || (!kind && !emVal(e, "sh") && !emVal(e, "merge")), one = alone(e), big = kind === "dot" && num(emVal(e, "size")) >= 20;      // (big = a glow round something: a few are enough)
  const q = one ? WHOLE.has(kind) ? fitWhole(P, edge, num(emVal(e, "size")) * sc) : { k: 1, n: 1 } : fitTo(P, edge, bodySize(s, n) * sc, emVal(e, "zone") === "point" ? [0, 0] : [(B.x1 - B.x0) * sc, (B.y1 - B.y0) * sc], alive, big ? alive * 3 : hold ? 160 : dot ? 1400 : burst ? 90 : 190, kind === "smoke" || kind === "wisp" || !!emVal(e, "merge")), up = n.parent && s.nodes[n.parent]?.kind === "group" && !one ? Math.min(0, n.t.y) * (sc / Math.max(0.001, Math.abs(n.t.sy) || 1)) : 0;
  const F: Fill = { P, W, edge, k: q.k * (a.size ?? 1), n: q.n * (a.dens ?? 1) * (hold && !one ? 1.4 : 1), up }; sim.fill = { g, F }; return F;
}
function drawnGrounds(s: Scene, sim: Sim, n: ShapeNode, e: Emitter, g: number): DrawnGround[] {
  if (sim.gnds?.f === g) return sim.gnds.G; const L = areaOf(n)?.noGround || !grounded(s, n, e) ? [] : guides(s, "ground").filter((q) => q.visible);
  const G = L.map((q) => { const m = areaMat(s, sim, q, g), u = { ...GROUND_DEF, ...guideOf(q)! }; let loops = zoneOf(q.geom).loops.map((p) => { const o: number[] = []; for (let i = 0; i < p.length; i += 2) o.push(m[0] * p[i] + m[2] * p[i + 1] + m[4], m[1] * p[i] + m[3] * p[i + 1] + m[5]); return o; });
    if (q.stroke) { const h = (q.stroke.width / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); loops = loops.map((p) => { const a: number[] = [], b: number[] = []; for (let i = 0; i < p.length; i += 2) { a.push(p[i], p[i + 1] - h); b.unshift(p[i], p[i + 1] + h); } return [...a, ...b]; }); }      // a brushed ground: the strip under the stroke
    return { loops, aim: u.aim, far: u.far, bnc: u.bounce, slide: u.slide, share: Math.max(0.001, u.share) }; });
  sim.gnds = { f: g, G }; return G;
}
// the ground a piece meets at x: its own one, at its own depth; past the edge of it (or below it) the next one down
function landOn(G: DrawnGround[], gi: number, d: number, x: number, y: number, r: number): { g: DrawnGround; y: number; nx: number; ny: number } | null {
  let best: DrawnGround | null = null, by = 1e9; const lim = y + r + 14, at = (g: DrawnGround, q: number) => { const v = spanAt(g.loops, q); return v ? v[0] + (v[1] - v[0]) * d : null; };
  const own = G[gi], oy = own ? at(own, x) : null; if (own && oy !== null && oy >= lim - 28) { best = own; by = oy; } else for (const g of G) { if (g === own) continue; const v = at(g, x); if (v !== null && v >= lim - 28 && v < by) { best = g; by = v; } }
  if (!best) return null; const a = at(best, x - 6) ?? by, b = at(best, x + 6) ?? by, dx = 12, dy = b - a, l = Math.hypot(dx, dy); return { g: best, y: by, nx: dy / l, ny: -dx / l };
}
function simStart(s: Scene, n: ShapeNode, e: Emitter, key: string): Sim {
  const fps = s.anim?.fps ?? 24, start = num(emVal(e, "start")), pre = emVal(e, "mode") === "burst" || emVal(e, "zone") === "cursor" || start > 0 ? 0 : Math.round(num(emVal(e, "pre")) * fps);
  const win = Math.ceil(maxOf(s, n.id, e, "life") * (1 + num(emVal(e, "lifeVar"))) * fps + SPLASH_S * fps) + 2;
  return { key, f0: start - pre - 1, cum: [0], at: -Infinity, n: 0, s: new Float32Array(F_N * 256), win, snaps: new Map(), mats: new Map(), posed: new Map() };
}
// one frame: f -> f + 1 (the dead leave, new ones are born, forces, wind, the ground)
function step(s: Scene, sim: Sim, n: ShapeNode, e: Emitter, f: number) {
  const fps = s.anim?.fps ?? 24, R = reader(s, n.id, e), g = f + 1, seed = R("seed", g), zone = String(emVal(e, "zone")), land = String(emVal(e, "land")), burst = emVal(e, "mode") === "burst";
  // 1) the dead leave (their order stays: the drawing order never jumps)
  let S = sim.s, w = 0; const ends = land === "splash" || land === "gone";
  for (let i = 0; i < sim.n; i++) { const o = i * F_N, end = S[o + PF.land] >= 0 && ends ? S[o + PF.land] + (land === "splash" ? SPLASH_S * fps : 0) : S[o] + S[o + 1]; if (end <= f) continue; if (w !== i) S.copyWithin(w * F_N, o, o + F_N); w++; }
  sim.n = w; const old = w;
  // 2) births between f and f + 1
  const k = g - sim.f0, c0 = Math.floor(sim.cum[k - 1] ?? 0), c1 = Math.floor(sim.cum[k] ?? 0), srcN = zone === "shape" && e.src ? s.nodes[e.src] : undefined, holder = srcN ?? n;
  if (c1 > c0) {
    const Z = srcN ? zoneNode(s, srcN) : zoneOf(n.geom), edge = String(emVal(e, "edge")), ca = zone === "cursor" ? cursorAt(e.cur, f) ?? cursorAt(e.cur, g) : null, cb = zone === "cursor" ? cursorAt(e.cur, g) ?? ca : null;
    const lo = zone === "cursor" && n.parent ? [n.t.x, n.t.y] : [0, 0];      // a layer keeps its place in the whole effect
    const AR = areaOf(n), FL = fillAt(s, sim, n, e, f, g);      // born in the drawn places
    const DG = drawnGrounds(s, sim, n, e, g), BB = srcN && edge === "burn" ? burnOf(srcN) : undefined, BM = BB ? burnMap(s, srcN!) : null, bt = BB ? s.anim?.tracks[srcN!.id] : undefined, ba0 = BB ? burnAmt(BB, bt, f) : 0, ba1 = BB ? burnAmt(BB, bt, g) : 0;
    const A = ca ? ([1, 0, 0, 1, ca[0] + lo[0], ca[1] + lo[1]] as Aff) : matAt(s, sim, holder, f), B = cb ? ([1, 0, 0, 1, cb[0] + lo[0], cb[1] + lo[1]] as Aff) : matAt(s, sim, holder, g);
    const need = (w + c1 - c0) * F_N; if (S.length < need) { const q = new Float32Array(Math.max(need, S.length * 2)); q.set(S); sim.s = S = q; }
    const V = (q: string) => R(q, g), life = V("life"), lifeVar = V("lifeVar"), size = V("size"), sizeVar = V("sizeVar"), sp = V("speed"), spV = V("speedVar"), dir = V("dir"), spr = V("spread"), spin = V("spin"), spinVar = V("spinVar"), strip = V("strip"), carry = V("carry"), wave = V("wave"), wavef = V("wavef"), align = !!emVal(e, "align"), out = !!emVal(e, "out"), deep = num(emVal(e, "deep"));      // far ones land further back
    const sq = srcN ? null : zone === "cursor" ? matAt(s, sim, n, g) : null, scOf = (q: Aff) => Math.max(0.001, Math.sqrt(Math.abs(q[0] * q[3] - q[1] * q[2])));
    const ell = out && !srcN && n.geom.type === "ellipse" ? Math.max(n.geom.rx, n.geom.ry, 1) : 0;      // a ring (also one that lies flat): straight away from its middle, keeping its shape
    const mvx = (B[4] - A[4]) * fps, mvy = (B[5] - A[5]) * fps, moves = !!emVal(e, "auto") && Math.hypot(mvx, mvy) > 40; const evx = (B[4] - A[4]) * fps * carry, evy = (B[5] - A[5]) * fps * carry;
    for (let i = c0 + 1; i <= c1; i++) {
      const sc0 = srcN ? 1 : scOf(sq ?? (FL ? matAt(s, sim, n, g) : B)) * (FL?.k ?? 1); const o = w++ * F_N, u = burst ? 1 : (i - sim.cum[k - 1]) / Math.max(1e-9, sim.cum[k] - sim.cum[k - 1]), bb: [number, number, number] | null = BM ? burnBirth(BM, burnLevel(ba0 + (ba1 - ba0) * u), burnLevel(ba1), rnd(seed, i, 1)) : null, aq = !bb && FL ? bornIn(FL.P, FL.W, FL.edge, i, (c) => rnd(seed, i, c + 100)) : null, [lx, ly, nx, ny] = bb ? [bb[0], bb[1], 0, 0] : aq ? [aq.x, aq.y, aq.nx, aq.ny] : birthPoint(Z, zone, edge, seed, i);
      const m = (aq ? aq.p.a.map((q, j) => q + (aq.p.b[j] - q) * u) : A.map((q, j) => q + (B[j] - q) * u)) as Aff, x = m[0] * lx + m[2] * ly + m[4], y = m[1] * lx + m[3] * ly + m[5] + (aq ? FL!.up * FL!.k * (0.3 + 0.7 * rnd(seed, i, 105)) : 0);
      let sc = sc0; if (aq && AR!.far !== undefined && AR!.far !== 1) { const Y = areaBox(FL!.P); sc *= AR!.far + (1 - AR!.far) * Math.max(0, Math.min(1, (y - Y[0]) / Math.max(1, Y[1] - Y[0]))); }
      let gi = -1, gd = 0; if (DG.length) { let q = rnd(seed, i, 102) * DG.reduce((p, z) => p + z.share, 0); gi = 0; while (gi < DG.length - 1 && (q -= DG[gi].share) > 0) gi++; gd = rnd(seed, i, 103); sc *= DG[gi].far + (1 - DG[gi].far) * gd; }
      let base = (dir * Math.PI) / 180 + (aq ? 0 : Math.atan2(m[1], m[0])); if (out && ell) base = Math.atan2(m[1] * lx + m[3] * ly, m[0] * lx + m[2] * ly); else if (out && (nx || ny)) base = Math.atan2(m[1] * nx + m[3] * ny, m[0] * nx + m[2] * ny); if (aq && AR!.way && (nx || ny)) base = Math.atan2(m[1] * nx + m[3] * ny, m[0] * nx + m[2] * ny) + (AR!.way === "in" ? Math.PI : 0);
      if (moves) base = Math.atan2(-mvy, -mvx); const an = base + ((rnd(seed, i, 61) - 0.5) * spr * Math.PI) / 180, v0 = sp * (moves ? 0.18 : 1) * (1 + (rnd(seed, i, 62) * 2 - 1) * spV), v = ell ? v0 * Math.hypot(lx, ly) / ell : v0, wq = wave ? wave * Math.sin(((f + u) / fps) * wavef * 6.2832) : 0; let vx = Math.cos(an) * v + evx / sc - Math.sin(base) * wq; const vy = Math.sin(an) * v + evy / sc + Math.cos(base) * wq;
      if (gi >= 0 && DG[gi].aim > 0) {      // it is thrown so that it comes down on its ground, not only by luck
        const H = DG[gi], q0 = aimX(H, rnd(seed, i, 104)), v2 = q0 === null ? null : spanAt(H.loops, q0); if (q0 !== null && v2) { const G0 = V("grav") + modsFor(s, n.id).reduce((p, q) => p + (q.type === "gravity" ? num(q.p.strength, 1) * 980 * Math.sin((num(q.p.angle, 90) * Math.PI) / 180) : 0), 0), nr = sc * (1 - deep * 0.6 * (1 - rnd(seed, i, 68))), h = (v2[0] + (v2[1] - v2[0]) * gd - y) / nr, disc = vy * vy + 2 * G0 * h; if (G0 > 50 && disc > 0) { const T = (-vy + Math.sqrt(disc)) / G0, D = V("damp"); if (T > 0.05) vx += (((q0 - x) / nr / T) * (1 + D * T * 0.5) - vx) * H.aim; } } }
      S[o] = f + u; S[o + 1] = Math.max(1, life * fps * (1 + (rnd(seed, i, 63) * 2 - 1) * lifeVar)); S[o + 2] = S[o + 4] = x; S[o + 3] = S[o + 5] = y; S[o + 6] = vx; S[o + 7] = vy;
      S[o + 8] = S[o + 9] = align || (!spin && !emVal(e, "tum")) ? 0 : rnd(seed, i, 64) * 360; S[o + 10] = spin * (1 - spinVar + spinVar * (rnd(seed, i, 65) * 2 - 1));
      S[o + 11] = size * sc * (1 + (rnd(seed, i, 66) * 2 - 1) * sizeVar * 0.8); S[o + 12] = i; S[o + 13] = -1; S[o + 14] = S[o + 16] = vx * sc; S[o + 15] = S[o + 17] = vy * sc; S[o + 20] = sc; S[o + 21] = m[4]; S[o + 22] = m[5]; S[o + 23] = x; S[o + 24] = y; S[o + 25] = seed; S[o + 26] = gi; S[o + 27] = gd; S[o + 28] = 1e9; S[o + 29] = bb ? bb[2] : -1; S[o + 19] = rnd(seed, i, 68); S[o + 18] = strip * sc * (deep > 0 ? S[o + 19] : rnd(seed, i, 67));
    }
    sim.n = w;
  }
  // 3) move: forces (the physics modifiers with this emitter in their list), wind, wander, the ground
  const mods = modsFor(s, n.id).filter((m) => PHYS.includes(m.type)).map((m) => ({ type: m.type, p: at(s, m, g) })), floor = mods.find((m) => m.type === "collide")?.p, forces = mods.filter((m) => m.type !== "collide" && m.type !== "spring");
  const wm = modsFor(s, n.id).find((m) => m.type === "wind"), wp = wm ? at(s, wm, g) : null, wt = s.anim?.tracks["wind:"], W0: Wind = s.wind ?? { strength: 0, direction: 1, gustSize: 600, gustSpeed: 120 };
  const W: Wind = wp ? { strength: num(wp.strength, 0.6), direction: num(wp.dir, 1) < 0 ? -1 : 1, gustSize: num(wp.gust, 600), gustSpeed: num(wp.gustSpeed, 140) } : wt ? { ...W0, ...Object.fromEntries(Object.entries(wt).map(([q, ks]) => [q, valueAt(ks, Math.max(0, g)) ?? (W0 as unknown as Record<string, number>)[q]])) } : W0;
  const wind = R("wind", g) * 320, wan = R("wan", g), wanf = R("wanf", g), follow = R("follow", g), grav = R("grav", g), damp = R("damp", g), turb = R("turb", g), tbs = 6.283 / Math.max(20, R("turbs", g)), tbf = R("turbf", g) * 6.283, t1 = g / fps, F0 = follow > 0 ? matAt(s, sim, holder, f) : null, F1 = F0 ? matAt(s, sim, holder, g) : null;
  const gnd = floor ? -1 : R("gnd", g), own = gnd >= 0, gM = own ? matAt(s, sim, holder, g) : null, gy = gM ? gM[5] + gnd * (srcN ? 1 : Math.sqrt(Math.abs(gM[0] * gM[3] - gM[1] * gM[2]))) : 0;
  const fa = floor ? (num(floor.angle) * Math.PI) / 180 : 0, fnx = Math.sin(fa), fny = -Math.cos(fa), fy = floor ? num(floor.floor, s.frame.h) : gy, fpx = floor ? num(floor.px, s.frame.w / 2) : 0, bnc0 = floor ? num(floor.bounce, 0.5) : 0.35, fric0 = floor ? num(floor.friction, 0.4) : 0.5, DGR = drawnGrounds(s, sim, n, e, g), walls = !!floor && floor.walls !== false && !DGR.length;
  for (let i = 0; i < w; i++) {
    const o = i * F_N; if (i < old) { S[o + 4] = S[o + 2]; S[o + 5] = S[o + 3]; S[o + 9] = S[o + 8]; S[o + 16] = S[o + 14]; S[o + 17] = S[o + 15]; }
    if (S[o + 13] >= 0 && land !== "bounce") continue;      // it has landed and stays there
    const dt = (i < old ? 1 : Math.max(0, g - S[o])) / fps / SUB; if (dt <= 0) continue;
    const id = S[o + 12], size = S[o + 11], r = land === "bounce" ? size * 0.3 : 0, sc = S[o + 20], sd0 = S[o + 25], m = Math.max(0.2, Math.min(10, (size / sc / 100) ** 2)), ph = rnd(sd0, id, 70) * 900, near = 1 - num(emVal(e, "deep")) * 0.6 * (1 - S[o + 19]);
    let dx = 0, dy = 0;
    if (wind) dx += windAt(W, S[o + 2], t1) * wind;
    if (wan) { dx += (noise1(t1 * wanf + ph) * 2 - 1) * wan; dy += (noise1(t1 * wanf * 0.9 + ph + 371.3) * 2 - 1) * wan * 0.7; }
    let ax0 = 0, ay0 = grav, airX = 0, airY = 0, airK = 0, tq = 0;
    for (const q of forces) {      // the parts that are the same over the whole frame
      if (q.type === "gravity") { const a = (num(q.p.angle, 90) * Math.PI) / 180, G = num(q.p.strength, 1) * 980; ax0 += Math.cos(a) * G; ay0 += Math.sin(a) * G; }
      else if (q.type === "air") { const a = (num(q.p.angle) * Math.PI) / 180, sd = ph / 900, tu = num(q.p.turb, 0.3), gu = 1 + num(q.p.gust, 0.5) * (noise1(t1 * num(q.p.gustFreq, 0.5) + S[o + 2] / 800) * 2 - 1), K = num(q.p.push, 1.5) / m;
        airX += K * (Math.cos(a) * num(q.p.speed, 300) * gu + tu * 200 * (noise1(t1 * 1.7 + sd * 40) * 2 - 1)); airY += K * (Math.sin(a) * num(q.p.speed, 300) * gu + tu * 200 * (noise1(t1 * 1.3 + sd * 70) * 2 - 1)); airK += K; tq += tu * 30 * (noise1(t1 + sd * 9) * 2 - 1) / m; }
    }
    for (let q = 0; q < SUB; q++) {
      let ax = ax0, ay = ay0; const x = S[o + 2], y = S[o + 3];
      if (airK) { const q2 = Math.min(1 / dt, airK) / airK; ax += (airX - airK * S[o + 6]) * q2; ay += (airY - airK * S[o + 7]) * q2; }
      if (turb) { rollAt((x * tbs) / sc + sd0 * 7.7, (y * tbs) / sc + sd0 * 3.1, t1 * tbf, RO); const K = Math.min(1 / dt, 3.5); ax += RO[0] * turb * K * 0.6; ay += RO[1] * turb * K * 0.6; }
      for (const F of forces) switch (F.type) {
        case "drag": { const L = Math.min(1 / dt, num(F.p.linear, 1.2)); ax -= L * S[o + 6]; ay -= L * S[o + 7]; S[o + 10] *= Math.max(0, 1 - num(F.p.angular, 2) * dt); break; }
        case "attract": case "vortex": { const ex = num(F.p.cx) - x, ey = num(F.p.cy) - y, d = Math.hypot(ex, ey) || 1, fall = Math.max(0, 1 - d / Math.max(1, num(F.p.radius, 600))); if (!fall) break;
          if (F.type === "attract") { const K = num(F.p.strength, 800) * fall * (F.p.mode === "repel" ? -1 : 1); ax += (ex / d) * K; ay += (ey / d) * K; }
          else { const T = num(F.p.spin, 900) * fall, P = num(F.p.pull, 200) * fall; ax += (-ey / d) * T + (ex / d) * P; ay += (ex / d) * T + (ey / d) * P; } break; }
        case "buoyancy": { const surf = num(F.p.surface, 700) + num(F.p.wave, 12) * Math.sin(t1 * num(F.p.waveSpeed, 0.6) * 6.283 + x / 180), bot = y + size * 0.3; if (bot > surf) { const sub = Math.min(1, (bot - surf) / (size * 0.6)), K = Math.min(1 / dt, num(F.p.resist, 3) * sub); ay -= num(F.p.density, 1.5) * 980 * sub; ax -= K * S[o + 6]; ay -= K * S[o + 7]; } break; }
      }
      if (damp) { const q2 = Math.max(0, 1 - damp * dt); S[o + 6] *= q2; S[o + 7] *= q2; }
      S[o + 6] += ax * dt; S[o + 7] += ay * dt; S[o + 10] += tq * dt; S[o + 2] += (S[o + 6] + dx) * dt * near * sc; S[o + 3] += (S[o + 7] + dy) * dt * near * sc; S[o + 8] += S[o + 10] * dt;
      let use = !!floor || own, nx = fnx, ny = fny, bnc = bnc0, fric = fric0, dist = 0;
      if (DGR.length) { const q2 = landOn(DGR, S[o + 26], S[o + 27], S[o + 2], y, r); use = !!q2 && S[o + 7] > -1; S[o + 28] = q2 ? q2.y : 1e9; if (q2) { nx = q2.nx; ny = q2.ny; bnc = q2.g.bnc; fric = q2.g.slide; dist = (S[o + 3] - q2.y) * ny; } }
      else if (use) dist = (S[o + 2] - fpx) * fnx + (S[o + 3] - fy - S[o + 18]) * fny;
      if (use) {
        if (dist < r) {
          S[o + 2] += nx * (r - dist); S[o + 3] += ny * (r - dist); if (S[o + 13] < 0) S[o + 13] = f + (1 - dt * fps * (SUB - 1 - q));
          if (land !== "bounce") { S[o + 6] = S[o + 7] = S[o + 10] = 0; break; }
          const vn = S[o + 6] * nx + S[o + 7] * ny; if (vn < 0) { const E = Math.abs(vn) < 40 ? 0 : bnc; S[o + 6] -= (1 + E) * vn * nx; S[o + 7] -= (1 + E) * vn * ny; }
          const vt = S[o + 6] * -ny + S[o + 7] * nx, K = vt * Math.min(1, fric * 0.3); S[o + 6] += ny * K; S[o + 7] -= nx * K; S[o + 10] *= 0.7;
        }
        if (walls) { if (S[o + 2] < r) { S[o + 2] = r; if (S[o + 6] < 0) S[o + 6] *= -bnc0; } else if (S[o + 2] > s.frame.w - r) { S[o + 2] = s.frame.w - r; if (S[o + 6] > 0) S[o + 6] *= -bnc0; } }
      }
    }
    if (F0 && F1 && i < old) { S[o + 2] += (F1[4] - F0[4]) * follow; S[o + 3] += (F1[5] - F0[5]) * follow; }
    if (S[o + 13] < 0 || land === "bounce") { S[o + 14] = (S[o + 6] + dx) * sc; S[o + 15] = (S[o + 7] + dy) * sc; if (i >= old) { S[o + 16] = S[o + 14]; S[o + 17] = S[o + 15]; } }
  }
}
// how many are born up to each frame (kept as a running list: the numbers of the particles never change)
function fillCounts(s: Scene, sim: Sim, id: Id, e: Emitter, upto: number) {
  const nd = s.nodes[id] as ShapeNode, dens = (g: number) => fillAt(s, sim, nd, e, g - 1, g)?.n ?? 1;      // a drawn place gets as many as it needs
  const fps = s.anim?.fps ?? 24, R = reader(s, id, e), burst = emVal(e, "mode") === "burst", start = num(emVal(e, "start")), stop = num(emVal(e, "stop")), every = Math.round(num(emVal(e, "every"))), cursor = emVal(e, "zone") === "cursor", over = Math.round(num(emVal(e, "over")) * fps);
  const life = Math.max(0.05, maxOf(s, id, e, "life")), cap = MAX_ALIVE / (life + 0.4);
  const bn = emVal(e, "zone") === "shape" && emVal(e, "edge") === "burn" ? burnOf(s.nodes[e.src ?? ""]) : undefined, bt = bn ? s.anim?.tracks[e.src!] : undefined;
  for (let k = sim.cum.length; sim.f0 + k <= upto; k++) {
    const g = sim.f0 + k, on = (!stop || g <= stop) && (emVal(e, "edge") !== "burn" || emVal(e, "zone") !== "shape" || (!!bn && Math.abs(burnAmt(bn, bt, g) - burnAmt(bn, bt, g - 1)) > 1e-6)); let add = 0;      // (off a burning edge only while it eats on)
    if (burst && over > 1) { const q = every > 0 ? (g - start) % every : g - start; if (on && g >= start && q < over) add = (R("count", g) * dens(g)) / over; }
    else if (burst) { if (on && g >= start && (g === start || (every > 0 && (g - start) % every === 0))) add = Math.round(Math.max(1, R("count", g) * dens(g))); }
    else if (on && (!cursor || cursorAt(e.cur, g))) add = Math.min(cap, R("rate", g) * dens(g)) / fps;
    sim.cum.push(sim.cum[k - 1] + Math.max(0, add));
  }
}
// everything alive between frames f - 1 and f (null = nothing to draw)
export function snapAt(s: Scene, id: Id, f: number): Snap | null {
  const n = s.nodes[id], e = emitOf(n); if (!n || n.kind !== "shape" || !e) return null;
  const key = simKey(s, n, e); let sim = SIMS.get(id); if (!sim || sim.key !== key) { SIMS.set(id, (sim = simStart(s, n, e, key))); if (SIMS.size > 64) { const k = SIMS.keys().next().value; if (k !== undefined && k !== id) SIMS.delete(k); } }
  if (f <= sim.f0) return null;
  const hit = sim.snaps.get(f); if (hit) return hit;
  fillCounts(s, sim, id, e, f);
  if (sim.at > f || sim.at < f - sim.win) { sim.at = Math.max(sim.f0, f - sim.win); sim.n = 0; }      // a jump: only the last lifetime matters
  while (sim.at < f) { step(s, sim, n, e, sim.at); sim.at++; }
  const out: Snap = { n: sim.n, s: sim.s.slice(0, sim.n * F_N), f };
  if (sim.snaps.size >= 24) sim.snaps.delete(sim.snaps.keys().next().value!); sim.snaps.set(f, out); return out;
}

// ---- drawing: one instance per particle (12 numbers) ----
export const INST = 12;      // x, y, axis X (2), axis Y (2), art layer, opacity, r, g, b, haze
const rgb = (c: string): [number, number, number] => { const v = parseInt(c.replace("#", "").slice(0, 6), 16) || 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
const ease = (u: number) => u * u * (3 - 2 * u);
export interface Blob { c0: number[]; c1: number[]; c2: number[]; core: number; melt: boolean; fuse: number; c3: number[]; deep: number; lick: number; dark: number; strand: number; blend: number; ageFade: number; halo: number; clipY: number | null; soft: number; wob: number; line: number; seam: number; lc: number[]; px: number; op: number }
// the strip a ribbon is painted on: evenly spaced points, corners rounded to about its own thickness, and on the inside of a bend never wider
// than the bend itself (else the strip folds over itself and shows spikes). 4 numbers per corner: x, y, along (0..1), across (1 = half width)
export function ribbonStrip(P: Float32Array, n: number, hw: number, ext = 3.4, N = 72): { v: Float32Array; len: number } {
  const D = new Float64Array(n); for (let i = 1; i < n; i++) D[i] = D[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
  const L = Math.max(1e-3, D[n - 1]); let q = new Float64Array(N * 2), r = new Float64Array(N * 2);
  for (let i = 0, k = 0; i < N; i++) { const d = (i / (N - 1)) * L; while (k < n - 2 && D[k + 1] < d) k++; const w = Math.min(1, Math.max(0, (d - D[k]) / (D[k + 1] - D[k] || 1))); for (let c = 0; c < 2; c++) q[i * 2 + c] = P[k * 2 + c] + (P[k * 2 + 2 + c] - P[k * 2 + c]) * w; }
  const h = L / (N - 1), sg = Math.min(hw * 1.1, L * 0.1), it = Math.min(120, Math.round((2 * sg * sg) / (h * h)));
  for (let j = 0; j < it; j++) { r.set(q); for (let i = 2; i < N * 2 - 2; i++) r[i] = q[i] * 0.5 + (q[i - 2] + q[i + 2]) * 0.25; [q, r] = [r, q]; }
  let len = 0; const S = new Float64Array(N), T = new Float64Array(N * 2), K = new Float64Array(N), v = new Float32Array((N + 1) * 8);
  for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), x = q[b * 2] - q[a * 2], y = q[b * 2 + 1] - q[a * 2 + 1], l = Math.hypot(x, y); if (i) len += Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1]); S[i] = len; T[i * 2] = l > 1e-6 ? x / l : i ? T[i * 2 - 2] : 1; T[i * 2 + 1] = l > 1e-6 ? y / l : i ? T[i * 2 - 1] : 0; }
  len = Math.max(1e-3, len);
  for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); K[i] = Math.asin(Math.max(-1, Math.min(1, T[a * 2] * T[b * 2 + 1] - T[a * 2 + 1] * T[b * 2]))) / Math.max(1e-6, S[b] - S[a]); }      // how much it bends (+ = toward the first side)
  const lim = (sgn: number) => { const W = new Float64Array(N), o = new Float64Array(N); for (let i = 0; i < N; i++) W[i] = Math.min(ext * hw, 0.9 / Math.max(1e-6, sgn * K[i])); for (let i = 0; i < N; i++) { let m = Infinity; for (let j = 0; j < N; j++) m = Math.min(m, W[j] + Math.abs(S[j] - S[i]) * 0.7); o[i] = m; } return o; }, A = lim(1), B = lim(-1);
  for (let i = -1; i < N; i++) {      // (one extra pair ahead of the head: room for its glow)
    const j = Math.max(0, i), tx = T[j * 2], ty = T[j * 2 + 1], x = q[j * 2] - (i < 0 ? tx * hw * 3 : 0), y = q[j * 2 + 1] - (i < 0 ? ty * hw * 3 : 0), u = i < 0 ? (-hw * 3) / len : S[j] / len, o = (i + 1) * 8;
    v[o] = x - ty * A[j]; v[o + 1] = y + tx * A[j]; v[o + 2] = u; v[o + 3] = A[j] / hw; v[o + 4] = x + ty * B[j]; v[o + 5] = y - tx * B[j]; v[o + 6] = u; v[o + 7] = -B[j] / hw;
  }
  return { v, len };
}
export interface Ribbon { pts: Float32Array; n: number; hw: number; len: number; c: number[][]; lick: number; dark: number; strand: number; blend: number; fade: number; halo: number; flow: number; warp: number; edge: number; head: number; cool: number; tail: number; twos: boolean; op: number; seed: number }
const RSIM = new WeakMap<Scene, Map<Id, Sim>>();
export interface Shade { kind: string; k: number[]; c: number[][]; blend: number; halo: number; line: number; soft: number; twos: boolean; hold: boolean; join: boolean; sp: number }
// a layer of real maps: 24 numbers per particle (REAL): x, y, half width, turn | tall, which map, frame, mirrored | colour r g b, opacity | heat, shade, fire light, adds light | to the fire x y, eaten, blur | tint, haze, ground y, soft foot
export const REAL = 24;
export interface RealFx { soft?: boolean; op?: number; kind: string; n: number; data: Float32Array; fire: number[][]; sun: number; ldir: number; amb: number; firel: number; toon: number; glow: number; heat: Float32Array; crack?: { wide: number; deep: number; plate: number }; solid?: { chip: number; long: number; shine: number; bend: number; clear: number }; wave?: { wide: number; air: number; bend: number }; slash?: { arc: number; wide: number; streaks: number; bend: number }; plant?: boolean; sheet?: boolean; water?: { clear: number; foam: number; bend: number; shine: number } }      // heat = how much each one shines on the others
export interface Drawn { rk?: Float32Array; real?: RealFx; sh?: Shade; ribbon?: Ribbon; blob?: Blob; clipY: number | null; n: number; data: Float32Array; art: string; glow: number; glowSize: number; add: number; shade: number; lit: boolean }
let BUF = new Float32Array(INST * 1024); const NONE = new Float32Array(0);
// "Always there": a fixed set of particles standing on the emitter (a portal, a shield, a flame, a waterfall), no simulation
function heldAt(s: Scene, n: ShapeNode, e: Emitter, t: number, fps: number): Snap | null {
  const start = num(emVal(e, "start")), stop = num(emVal(e, "stop")), pre = start > 0 ? 0 : num(emVal(e, "pre")); if (t < start - pre * fps || (stop > 0 && t >= stop)) return null;
  const R = reader(s, n.id, e), seed = R("seed", t), zone = String(emVal(e, "zone")), srcN = zone === "shape" && e.src ? s.nodes[e.src] : undefined, Z = srcN ? zoneNode(s, srcN) : zoneOf(n.geom), edge = String(emVal(e, "edge")), cur = zone === "cursor" ? cursorAt(e.cur, t) : null; if (zone === "cursor" && e.cur?.length && !cur) return null;
  let m = HSIM.get(s); if (!m) HSIM.set(s, (m = new Map())); let sim = m.get(n.id); if (!sim) m.set(n.id, (sim = { mats: new Map(), posed: new Map() } as unknown as Sim));
  const f0 = Math.floor(t), w = t - f0, A = matAt(s, sim, srcN ?? n, f0), B = w > 1e-6 ? matAt(s, sim, srcN ?? n, f0 + 1) : A, a = cur ? ([1, 0, 0, 1, cur[0], cur[1]] as Aff) : (A.map((q, i) => q + (B[i] - q) * w) as Aff), FL = fillAt(s, sim, n, e, f0, f0 + (w > 1e-6 ? 1 : 0)), N = Math.max(1, Math.min(400, Math.round(R("count", t) * (FL?.n ?? 1)))), S = new Float32Array(N * F_N), size = R("size", t), sizeVar = R("sizeVar", t), turn = Math.atan2(a[1], a[0]), hsM = cur ? matAt(s, { mats: new Map(), posed: new Map() } as unknown as Sim, n, f0) : a, hs = (srcN ? 1 : Math.max(0.001, Math.sqrt(Math.abs(hsM[0] * hsM[3] - hsM[1] * hsM[2])))) * (FL?.k ?? 1), dir = (R("dir", t) * Math.PI) / 180 + turn;
  for (let i = 0; i < N; i++) { const o = i * F_N, aq = FL ? bornIn(FL.P, FL.W, FL.edge, i + 1, (c) => rnd(seed, i + 1, c + 100)) : null, [lx, ly] = aq ? [aq.x, aq.y] : birthPoint(Z, zone, edge, seed, i + 1), h = aq ? (aq.p.a.map((q, j) => q + (aq.p.b[j] - q) * w) as Aff) : a, x = h[0] * lx + h[2] * ly + h[4], y = h[1] * lx + h[3] * ly + h[5] + (aq ? FL!.up * FL!.k * (0.3 + 0.7 * rnd(seed, i + 1, 105)) : 0);
    S[o] = start - pre * fps; S[o + 1] = 1e9; S[o + 2] = S[o + 4] = x; S[o + 3] = S[o + 5] = y; S[o + 14] = S[o + 16] = Math.cos(dir); S[o + 15] = S[o + 17] = Math.sin(dir); S[o + 8] = S[o + 9] = 0; S[o + 20] = hs; S[o + 25] = seed; S[o + 11] = size * hs * (1 + (rnd(seed, i + 1, 66) * 2 - 1) * sizeVar * 0.8); S[o + 12] = i + 1; S[o + 13] = -1; S[o + 19] = rnd(seed, i + 1, 68); }
  if (N > 1) { const ord = [...Array(N).keys()].sort((p, q) => S[p * F_N + 3] - S[q * F_N + 3]), T = new Float32Array(N * F_N); ord.forEach((p, i) => T.set(S.subarray(p * F_N, p * F_N + F_N), i * F_N)); return { n: N, s: T, f: Math.ceil(t) }; }      // the nearer (lower) ones in front
  return { n: N, s: S, f: Math.ceil(t) };
}
const HSIM = new WeakMap<Scene, Map<Id, Sim>>();
// what belongs to the whole layer (one value for all its particles at a time); everything else with keys is taken at the birth of each particle
const LAYER = new Set(["fc0", "fc1", "fc2", "sunl", "ldir", "amb", "firel", "toon", "glow", "glowSize", "add", "shade", "clear", "foamy", "bend", "shine", "cwide", "cdeep", "cplate", "wwid", "wair", "sarc", "sstr", "chip", "curlz", "long", "core", "fuse", "c3", "hot", "lick", "dark", "strand", "blend", "ageFade", "halo", "soft", "wob", "line", "seam", "lc", "k1", "k2", "k3", "k4", "k5", "k6", "rc4", "gnd", "orb"]);
const BORN = new Set([...[...LOOK].filter((k) => !LAYER.has(k)), "seed", "dir", "spread", "ox", "oy", "spl", "ds", "de", "dtx", "dty"]);
const RK: number[] = [];      // the drawing order of the rows the last part wrote
function byBirth(s: Scene, n: ShapeNode, time: number, cam: Scene["camera"], op: number, hazeK: number, far: number, S: Snap, ks: [string, Key[]][], R: (k: string, f: number) => number): Drawn | null {
  const G = new Map<string, { f: number; at: number[] }>(); for (let i = 0; i < S.n; i++) { const f = Math.ceil(S.s[i * F_N] - 1e-6), key = ks.map(([k, q]) => (k === "seed" ? R(k, f) : valueAt(q, Math.max(0, f)))).join("|"), g = G.get(key); if (g) g.at.push(i); else G.set(key, { f, at: [i] }); }
  const parts: { d: Drawn; k: number[] }[] = []; for (const g of G.values()) { const q = new Float32Array(g.at.length * F_N); g.at.forEach((a, i) => q.set(S.s.subarray(a * F_N, a * F_N + F_N), i * F_N)); const d = drawnAt(s, n, time, cam, op, hazeK, { S: { n: g.at.length, s: q, f: S.f }, f: g.f }, far); if (d) parts.push({ d: d.real ? d : { ...d, data: d.data.slice(0, d.n * INST) }, k: RK.slice() }); }
  if (parts.length < 2) return parts[0]?.d ?? null; const row: [number, number, number][] = [], W = parts[0].d.real ? REAL : INST, src = parts.map((p) => p.d.real?.data ?? p.d.data);
  parts.forEach((p, a) => { const m = p.d.real?.n ?? p.d.n; for (let i = 0; i < m; i++) row.push([p.k.length === m ? p.k[i] : a, a, i]); }); row.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const D = new Float32Array(row.length * W), H = new Float32Array(row.length); row.forEach(([, a, i], j) => { D.set(src[a].subarray(i * W, i * W + W), j * W); if (W === REAL) H[j] = parts[a].d.real!.heat[i] ?? 0; });
  const Z = parts[parts.length - 1].d; return Z.real ? { ...Z, rk: Float32Array.from(row, (q) => q[0]), n: row.length, real: { ...Z.real, n: row.length, data: D, heat: H } } : { ...Z, n: row.length, data: D };
}
// flying through depth: from its birth place (small = far away) to where it arrives (big = near), it doubles in size again and again, so it seems slow far away and fast close by.
// What it does on its way (rolling air, rising, falling) and how wide the stream is grow with it.
const mapDepth = (a: number, V: { s: number; e: number; x: number; y: number }): [number, number] => { const k = V.s * Math.pow(V.e / V.s, a); return [k, Math.abs(V.e - V.s) < 1e-4 ? a : (k - V.s) / (V.e - V.s)]; };
function throughDepth(S: Snap, now: number, u: number, fps: number, V: (k: string) => number): Snap {
  const Q = { s: Math.max(0.01, V("ds")), e: Math.max(0.01, V("de")), x: V("dtx"), y: V("dty") }, big = Math.max(Q.s, Q.e), deep = V("deep") > 0, s = S.s.slice(), prev = S.f - 1;
  const put = (o: number, px: number, py: number, f: number): [number, number, number] => { const [k, w] = mapDepth(Math.max(0, Math.min(1, (f - s[o]) / s[o + 1])), Q), c = s[o + 20], bx = s[o + 23] - s[o + 21], by = s[o + 24] - s[o + 22]; return [s[o + 21] + (Q.x * w) * c + (bx * k) / Q.s + (px - s[o + 23]) * k, s[o + 22] + (Q.y * w) * c + (by * k) / Q.s + (py - s[o + 24]) * k, k]; };
  for (let i = 0; i < S.n; i++) { const o = i * F_N, f0 = Math.max(prev, s[o]), P = put(o, s[o + 4], s[o + 5], f0), N = put(o, s[o + 2], s[o + 3], S.f), k = mapDepth(Math.max(0, Math.min(1, ((u > 0 ? now : S.f) - s[o]) / s[o + 1])), Q)[0], dt = Math.max(1e-3, S.f - f0) / fps;
    s[o + 4] = P[0]; s[o + 5] = P[1]; s[o + 2] = N[0]; s[o + 3] = N[1]; s[o + 14] = s[o + 16] = (N[0] - P[0]) / dt; s[o + 15] = s[o + 17] = (N[1] - P[1]) / dt; s[o + 11] *= k; s[o + 20] *= k; s[o + 18] *= k; if (!deep) s[o + 19] = k / big; }
  return { n: S.n, s, f: S.f };
}
// the particles of one emitter at a time (seconds), in page units through the scene camera; valid until the next call
export function drawnAt(s: Scene, n: ShapeNode, time: number, cam: Scene["camera"], op = 1, hazeK = 0, sub?: { S: Snap; f: number }, far = 0): Drawn | null {
  const e = emitOf(n); if (!e) return null;
  const fps = s.anim?.fps ?? 24, t = time * fps, fl = Math.floor(t + 1e-6), u = Math.max(0, t - fl) < 1e-6 ? 0 : t - fl, rb = !!emVal(e, "ribbon"), hold = !rb && emVal(e, "mode") === "hold", S1 = (sub ? sub.S : rb ? null : hold ? heldAt(s, n, e, t, fps) : snapAt(s, n.id, u > 0 ? fl + 1 : fl))!; if (!rb && (!S1 || !S1.n)) return null;
  const now = u > 0 ? t : fl, R = reader(s, n.id, e), tr = s.anim?.tracks[n.id];
  // settings with keys: every particle keeps what it was born with, so the particles born at another value are drawn as their own part
  const bk = sub || rb || hold || !tr || emVal(e, "reach") === "all" ? [] : Object.keys(tr).filter((k) => k.startsWith(EMK) && tr[k].length > 1 && BORN.has(k.slice(EMK.length)));
  if (bk.length && tr) return byBirth(s, n, time, cam, op, hazeK, far, S1, bk.map((k) => [k.slice(EMK.length), tr[k]]), R);
  const when = (k: string) => (sub && !LAYER.has(k) ? sub.f : now), V = (k: string) => R(k, when(k)), S0 = rb || hold || !emVal(e, "dz") ? S1 : throughDepth(S1, now, u, fps, V), C = (k: string) => rgb(String((tr?.[EMK + k]?.length ? valueAt(tr[EMK + k], Math.max(0, when(k))) : undefined) ?? emVal(e, k)));
  if (rb) {      // a flame ribbon: the line of where its stuff is now (left the emitter a moment ago, flew on, slowed, snaked), drawn by a shader
    const N = 40, life = Math.max(0.05, V("life")), sp = V("speed"), dir = (V("dir") * Math.PI) / 180, slow = V("rslow"), lift = V("rlift"), wave = V("wave"), wavef = V("wavef"), seed = V("seed"), M = camAff(cam, s.frame.w, s.frame.h, n.depth), pts = new Float32Array(N * 2), ts = now / fps;
    let m = RSIM.get(s); if (!m) RSIM.set(s, (m = new Map())); let sim = m.get(n.id); if (!sim) m.set(n.id, (sim = { mats: new Map(), posed: new Map() } as unknown as Sim));
    const dx = Math.cos(dir), dy = Math.sin(dir); let len = 0;
    for (let i = 0; i < N; i++) {
      const a = (i / (N - 1)) * life, f = now - a * fps, f0 = Math.floor(f), w = f - f0, A0 = matAt(s, sim, n, f0), A1 = w > 1e-6 ? matAt(s, sim, n, f0 + 1) : A0, p0 = affApply(A0, 0, 0), p1 = affApply(A1, 0, 0);
      const d = slow > 0.001 ? (sp * (1 - Math.exp(-slow * a))) / slow : sp * a, sw = wave * Math.sin((ts - a) * wavef * 6.283 + seed) * (1 - Math.exp(-a * 4));
      const x = p0[0] + (p1[0] - p0[0]) * w + dx * d - dy * sw, y = p0[1] + (p1[1] - p0[1]) * w + dy * d + dx * sw - 0.5 * lift * a * a;
      pts[i * 2] = M[0] * x + M[4]; pts[i * 2 + 1] = M[3] * y + M[5]; if (i) len += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    }
    return { ribbon: { pts, n: N, hw: Math.max(1, V("size") * M[0]), len: Math.max(1, len), c: [C("c0"), C("c1"), C("c2"), C("c3"), C("rc4")], lick: V("lick"), dark: V("dark"), strand: V("strand"), blend: V("blend"), fade: V("ageFade"), halo: V("halo"), flow: V("rflow"), warp: V("rwarp"), edge: V("redge"), head: V("rhead"), cool: V("rcool"), tail: V("rtail"), twos: !!emVal(e, "twos"), op: V("op") * op, seed },
      clipY: null, n: 1, data: NONE, art: e.art, glow: 0, glowSize: 1, add: V("add"), shade: 0, lit: false };
  }
  const A = ART[e.art] ?? ART.flake, own = e.pics?.length ? e.pics.length : 0, nv = own || A.variants, fr = own ? 1 : A.frames, seed = V("seed"), land = String(emVal(e, "land")), splashAt = nv * fr;
  const s0 = V("s0"), s1 = V("s1"), s2 = V("s2"), mid = Math.max(0.01, Math.min(0.99, V("mid"))), c0 = C("c0"), c1 = C("c1"), c2 = C("c2"), ownC = emVal(e, "cmode") === "own", list = emVal(e, "cmode") === "random" ? String(emVal(e, "cols")).split(",").filter(Boolean).map(rgb) : null, cVar = V("cVar");
  const fin = V("fin"), fout = V("fout"), o0 = V("op") * op, tw = V("tw"), twf = V("twf"), tum = V("tum"), str = V("str"), align = !!emVal(e, "align"), deep = V("deep"), spl = V("spl"), base = V("size"), flat = V("flat"), mg = !!emVal(e, "merge") && !emVal(e, "sh"), cut = V("cut"), fw = s.frame.w, fh = s.frame.h, tsec = now / fps;
  const clipY = emVal(e, "clip") && !areaOf(n)?.born ? affApply(affMul(camAff(cam, fw, fh, n.depth), worldAff(s, n, false)), 0, 0)[1] : null, dk = V("dk"), dkc = C("dkc");
  const ofx = V("ox"), ofy = V("oy"), kind = String(emVal(e, "sh")), rot0 = V("rot0"), rotV = V("rotVar"), spinV = V("spinVar"), spin = V("spin"), asp = Math.max(0.05, V("asp")), ax = Math.sqrt(asp), hs = num(emVal(e, "start")), he = num(emVal(e, "stop")), hf = Math.max(1, V("life") * fps * 0.5), ap = !hold ? 1 : ease(Math.max(0, Math.min(1, Math.min(num(emVal(e, "pre")) > 0 && hs <= 0 ? 1 : (now - hs + 0.5) / hf, he > 0 ? (he - now) / hf : 1))));
  const real = String(emVal(e, "real")); if (real && !rb) { const d = realAt(e, S0, { now, u, hold, fps, seed, op, hazeK, far, fw, fh, cam, depth: n.depth, V, C, ap, clipY, gy: SOLID.has(real) || SHEET.has(real) ? groundOf(s, n, e, t, V("gnd"), cam) : null, cx: V("orb") ? centreX(s, n, e, t, cam) : 0, fill: !!areaOf(n)?.born && !!areaOf(n)!.areas.length, to: real === "bolt" && e.to ? middleAt(s, e.to, t, cam) : null }); if (d && RK.length === d.real?.n) d.rk = Float32Array.from(RK); return d; }
  if (BUF.length < S0.n * INST) BUF = new Float32Array(S0.n * INST * 2);
  const P = S0.s, D = BUF, prev = S0.f - 1; let k = 0; RK.length = 0;
  for (let i = 0; i < S0.n; i++) {
    const q = i * F_N, birth = P[q], life = P[q + 1]; if (birth > now) continue;
    const landed = P[q + 13] >= 0 && P[q + 13] <= now, ends = land === "splash" || land === "gone"; let age = hold ? 0.5 : (now - birth) / life; if (!(landed && ends) && age >= 1) continue;
    const from = Math.max(birth, prev), w = u > 0 ? Math.max(0, Math.min(1, (now - from) / Math.max(1e-6, S0.f - from))) : 1, id = P[q + 12], dn = P[q + 19];
    const x = P[q + 4] + (P[q + 2] - P[q + 4]) * w, y = P[q + 5] + (P[q + 3] - P[q + 5]) * w, ex = P[q + 16] + (P[q + 14] - P[q + 16]) * w, ey = P[q + 17] + (P[q + 15] - P[q + 17]) * w;
    const dep = Math.max(0, n.depth * (1 - deep * 0.6 * (1 - dn))), far = 1 - deep * 0.65 * (1 - dn), M = camAff(cam, fw, fh, dep);
    let layer: number, sx: number, sy: number, ang: number, o = o0, dark = 1;
    if (landed && ends) {      // its splash (or nothing)
      const a = (now - P[q + 13]) / (SPLASH_S * fps); if (land === "gone" || a >= 1) continue; age = Math.min(1, age);
      layer = splashAt + Math.min(SPLASH_FRAMES - 1, Math.floor(a * SPLASH_FRAMES)); sx = sy = spl * P[q + 20] * far * (0.55 + 0.45 * (P[q + 11] / Math.max(1, base))); ang = 0; if (rnd(seed, id, 71) < 0.5) sx = -sx;
    } else {
      const m = age < mid ? s0 + (s1 - s0) * ease(age / mid) : s1 + (s2 - s1) * ease((age - mid) / (1 - mid)), v = A.dark ? (dk > 0 && !mg && rnd(seed, id, 85) < dk ? nv - 1 : Math.floor(rnd(seed, id, 72) * (nv - 1)) % Math.max(1, nv - 1)) : Math.floor(rnd(seed, id, 72) * nv) % nv; sx = sy = P[q + 11] * m * far; if (sx <= 0.01) continue;
      layer = v * fr + (fr < 2 ? 0 : A.loop ? Math.floor((tsec * A.loop + rnd(seed, id, 73) * fr)) % fr : Math.min(fr - 1, Math.floor(Math.min(1, age / (A.grow ?? 1)) * fr)));
      ang = ((P[q + 9] + (P[q + 8] - P[q + 9]) * w) * Math.PI) / 180;
      if (align) ang = Math.atan2(ey, ex); else if (A.flip && rnd(seed, id, 74) < 0.5) sx = -sx;
      if (str && !(landed && land === "stay")) sx *= 1 + (str * Math.hypot(ex, ey)) / 1000;
      if (tum && !(landed && land === "stay")) { const c = Math.cos((tsec * tum * (0.6 + 0.8 * rnd(seed, id, 75)) + rnd(seed, id, 76)) * 6.283); sy *= Math.abs(c) < 0.12 ? 0.12 * Math.sign(c || 1) : c; if (c < 0) dark = 0.78; }
      if (fin > 0 && age < fin) o *= age / fin; if (fout > 0 && age > 1 - fout) o *= (1 - age) / fout;
      if (tw) { const z = 0.5 + 0.5 * Math.sin((tsec * twf * (0.7 + 0.6 * rnd(seed, id, 77)) + rnd(seed, id, 78)) * 6.283); o *= 1 - tw * (1 - z * z); }
    }
    if (kind && !(landed && ends)) { sx = Math.abs(sx) * ax; sy = Math.abs(sy) / ax; ang = (align ? ang : 0) + ((rot0 + (rnd(seed, id, 87) - 0.5) * 360 * rotV + (spin * (1 - spinV + spinV * (rnd(seed, id, 65) * 2 - 1)) * (now - birth)) / fps) * Math.PI) / 180; layer = ap; }
    if (hold) { o *= ap; if (kind !== "rune" && kind !== "beam") { const g = 0.75 + 0.25 * ap; sx *= g; sy *= g; } }
    if (flat && !(landed && ends)) sy *= 1 - flat;
    if (mg && !align) { sy *= 0.74 + 0.36 * rnd(seed, id, 83); ang = rnd(seed, id, 84) * 3.1416; }      // puffs are uneven ovals, each turned its own way
    if (o <= 0.003) continue;
    let cr: number, cg: number, cb: number;
    if (ownC && P[q + 29] >= 0) { cr = (P[q + 29] >> 16 & 255) / 255; cg = (P[q + 29] >> 8 & 255) / 255; cb = (P[q + 29] & 255) / 255; }
    else if (list?.length) { const c = list[Math.floor(rnd(seed, id, 79) * list.length) % list.length]; cr = c[0]; cg = c[1]; cb = c[2]; }
    else { const a = age < mid ? c0 : c1, b = age < mid ? c1 : c2, z = age < mid ? age / mid : (age - mid) / (1 - mid); cr = a[0] + (b[0] - a[0]) * z; cg = a[1] + (b[1] - a[1]) * z; cb = a[2] + (b[2] - a[2]) * z; }
    if (dk > 0 && !mg && rnd(seed, id, 85) < dk) { cr = dkc[0]; cg = dkc[1]; cb = dkc[2]; }
    const j = dark * (1 + cVar * (rnd(seed, id, 80) - 0.5) * 0.9), c = Math.cos(ang), si = Math.sin(ang), z = k++ * INST; RK.push(id);
    if (kind) { if (landed && ends) continue; }
    if (mg) { layer = rnd(seed, id, 81) < cut ? 1 : 0; cr = 1 - age; cg = rnd(seed, id, 82); }
    const sd = kind ? rnd(seed, id, 82) : 0;
    D[z] = M[0] * (x + ofx) + M[4]; D[z + 1] = M[3] * (y + ofy) + M[5]; D[z + 2] = c * sx * M[0]; D[z + 3] = si * sx * M[0]; D[z + 4] = -si * sy * M[0]; D[z + 5] = c * sy * M[0];
    D[z + 6] = layer; D[z + 7] = mg ? o / Math.max(0.01, o0) : o; D[z + 8] = kind ? age : mg ? cr : cr * j; D[z + 9] = kind ? sd : mg ? cg : cg * j; D[z + 10] = kind ? (now - birth) / fps : cb * j; D[z + 11] = hazeK > 0 && dep > 0 && dep < 1 ? Math.min(1, hazeK * (1 - dep)) : 0;
  }
  return k ? { ...(kind ? { sh: { kind, k: [1, 2, 3, 4, 5, 6].map((i) => V("k" + i)), c: [c0, c1, c2, C("c3"), C("rc4")], blend: V("blend"), halo: V("halo"), line: V("line"), soft: V("soft"), twos: !!emVal(e, "twos"), hold, join: !!emVal(e, "join"), sp: V("shv") } } : {}), ...(mg && !kind ? { blob: { c0, c1, c2, core: V("core"), melt: !!emVal(e, "melt"), fuse: V("fuse"), c3: C("c3"), deep: V("hot"), lick: V("lick"), dark: V("dark"), strand: V("strand"), blend: V("blend"), ageFade: V("ageFade"), halo: V("halo"), clipY, soft: V("soft"), wob: V("wob"), line: V("line"), seam: V("seam"), lc: C("lc"), px: base, op: o0 } } : {}), clipY, n: k, data: D, art: e.art, glow: V("glow"), glowSize: V("glowSize"), add: V("add"), shade: V("shade"), lit: !!emVal(e, "lit") } : null;
}
// the real maps: where every particle is in its own little simulation, how hot, how big, which colour
export const CRACK = new Set(["crack", "split", "glass", "dry"]), FLAT = new Set(["dot", "drop", "ring", "bolt", ...CRACK, "rock", "brick", "wood", "shard", "metal", "wave", "slash", "leaf", "maple", "petal", "feather", "seed", "bfly", "flake", "plant", "ice", "spike", "iceb", "frost"]), ICE = new Set(["ice", "spike", "iceb"]), SOLID = new Set(["rock", "brick", "wood", "shard", "metal", ...ICE]), SHEET = new Set(["leaf", "maple", "petal", "feather", "seed", "bfly", "flake"]);      // FLAT = nothing for the smoke light to work on
export const WATER = new Set(["crown", "column", "splat", "gush", "ring", "drop"]);
const sm = (a: number, b: number, x: number) => ease(Math.max(0, Math.min(1, (x - a) / (b - a))));
function realAt(e: Emitter, S0: Snap, q: { now: number; u: number; hold: boolean; fps: number; seed: number; op: number; hazeK: number; far: number; fw: number; fh: number; cam: Scene["camera"]; depth: number; V: (k: string) => number; C: (k: string) => [number, number, number]; ap: number; clipY: number | null; to: [number, number] | null; gy: { y: number; k: number; own?: boolean } | null; cx: number; fill?: boolean }): Drawn | null {
  if (SOLID.has(String(emVal(e, "real"))) || SHEET.has(String(emVal(e, "real")))) return solidsAt(e, S0, q); if (emVal(e, "real") === "plant") return plantsAt(e, S0, q);
  if (emVal(e, "real") === "bolt") return boltsAt(e, S0, q);
  const { V, C, now, seed, hold, fps } = q, kind = String(emVal(e, "real")), dot = kind === "dot" || kind === "drop", water = WATER.has(kind), slash = kind === "slash", crack = CRACK.has(kind) || kind === "frost", cgrow = V("cgrow"), flame = kind === "flame", P = S0.s, prev = S0.f - 1, s0 = V("s0"), s1 = V("s1"), s2 = V("s2"), mid = Math.max(0.01, Math.min(0.99, V("mid"))), c0 = C("c0"), c1 = C("c1"), c2 = C("c2"), cVar = V("cVar");
  const fin = V("fin"), fout = V("fout"), o0 = V("op") * q.op, heat = V("heat"), hv = V("heatVar"), cool = V("cool"), ero = V("ero"), pace = V("pace"), older = V("older"), rs = V("rsoft"), feet = Math.max(V("feet"), q.fill && flame ? 0.8 : 0), anc = !!emVal(e, "anc"), align = !!emVal(e, "align"), str = V("str"), tw = V("tw"), twf = V("twf"), add = V("add"), addEnd = V("addEnd"), deep = V("deep"), asp = Math.max(0.05, V("asp")), av = V("rotVar"), rot0 = (V("rot0") * Math.PI) / 180, flat = V("flat"), orb = V("orb"), ox = V("ox"), oy = V("oy"), sec = now / fps;
  const ownC = emVal(e, "cmode") === "own", list = emVal(e, "cmode") === "random" ? String(emVal(e, "cols")).split(",").filter(Boolean).map(rgb) : null, land = String(emVal(e, "land")), D = new Float32Array(S0.n * REAL), H = new Float32Array(S0.n); let k = 0;
  const ord: number[] = []; for (let i = 0; i < S0.n; i++) ord.push(i); if (!dot && !hold) ord.sort(q.fill ? (a, b) => P[a * F_N + 24] - P[b * F_N + 24] || a - b : (a, b) => P[a * F_N + 19] - P[b * F_N + 19] || a - b); RK.length = 0;
  for (const i of ord) {
    const z = i * F_N, birth = P[z], life = P[z + 1]; if (birth > now) continue; const age = hold ? 0.4 : (now - birth) / life; if (age >= 1 || (land === "gone" && P[z + 13] >= 0 && P[z + 13] <= now)) continue;
    const from = Math.max(birth, prev), w = q.u > 0 ? Math.max(0, Math.min(1, (now - from) / Math.max(1e-6, S0.f - from))) : 1, id = P[z + 12], dn = P[z + 19], r = (c: number) => rnd(seed, id, c), at = hold ? sec : (now - birth) / fps;
    const ex = P[z + 16] + (P[z + 14] - P[z + 16]) * w, ey = P[z + 17] + (P[z + 15] - P[z + 17]) * w, far = 1 - deep * 0.65 * (1 - dn), dep = Math.max(0, q.depth * (1 - deep * 0.6 * (1 - dn))), M = camAff(q.cam, q.fw, q.fh, dep);
    let x = M[0] * (P[z + 4] + (P[z + 2] - P[z + 4]) * w + ox) + M[4]; let y0 = M[3] * (P[z + 5] + (P[z + 3] - P[z + 5]) * w + oy) + M[5], m = age < mid ? s0 + (s1 - s0) * ease(age / mid) : s1 + (s2 - s1) * ease((age - mid) / (1 - mid)); let hw = P[z + 11] * (kind === "wave" ? s0 + (s1 - s0) * Math.pow(age, s1 < s0 ? 1.7 : 0.48) : m) * far * M[0]; if (orb) { const g = round(x, y0, q.cx, orb, at, id); x = g[0]; y0 = g[1]; hw *= 1 + 0.22 * g[2]; } if (hw <= 0.05) continue;
    let o = o0 * (fin > 0 && age < fin ? age / fin : 1) * (fout > 0 ? 1 - sm(1 - fout, 1, age) : 1) * (hold ? q.ap : 1); if (tw) { const b = 0.5 + 0.5 * Math.sin((sec * twf * (0.7 + 0.6 * r(77)) + r(78)) * 6.283); o *= 1 - tw * (1 - b * b); } if (o <= 0.003) continue;
    const h = heat * Math.max(0, 1 + (r(90) * 2 - 1) * hv) * Math.exp(-cool * at * (hold ? 0 : 1)); let ang = align ? Math.atan2(ey, ex) + rot0 : (P[z + 9] + (P[z + 8] - P[z + 9]) * w) * (Math.PI / 180) + rot0 + (r(87) - 0.5) * 6.283 * av, tall = dot ? 1 : asp * (0.86 + 0.28 * r(88)), y = y0, xs = 0, fr = 0, op = o;
    if (dot) { const sp = Math.hypot(ex, ey) * M[0], l = Math.max(hw, hw + sp * 0.012 * str); tall = hw / l; op = o * Math.min(1, Math.sqrt(tall) * 1.15); hw = l; ang = str || align ? Math.atan2(ey, ex) : 0; }
    else {
      if (align && kind !== "gush" && !slash) ang += Math.PI / 2; if (anc) { const up = hw * tall * (water ? 0.82 : q.fill && flame ? 0.56 : 0.93); y -= Math.cos(ang) * up; if (align) xs = Math.sin(ang) * up; }
      fr = slash ? (hold || cgrow <= 0 ? 1 : 1 - (1 - Math.min(1, age / cgrow)) ** 2) : crack ? (hold || cgrow <= 0 ? 63 : Math.min(63, (age / cgrow) * 63)) : flame ? (at * 40 * pace * (0.75 + 0.5 * r(91)) + r(92) * 64) % 64 : hold ? (() => { const v = (r(92) * 40 + sec * pace * 6) % 80; return 18 + (v < 40 ? v : 80 - v); })() : Math.min(63, (older * r(92) + age * pace) * 63); tall *= 1 - flat;
    }
    let col: number[]; if (P[z + 29] >= 0 && ownC) col = [(P[z + 29] >> 16 & 255) / 255, (P[z + 29] >> 8 & 255) / 255, (P[z + 29] & 255) / 255]; else if (list?.length) col = list[Math.floor(r(79) * list.length) % list.length]; else { const a = age < mid ? c0 : c1, b = age < mid ? c1 : c2, g = age < mid ? age / mid : (age - mid) / (1 - mid); col = [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * g); }
    const j = 1 + cVar * (r(80) - 0.5) * 1.1, wm = cVar * (r(93) - 0.5) * 0.06, t = k * REAL; D[t] = x + xs; D[t + 1] = y; D[t + 2] = hw; D[t + 3] = ang; D[t + 4] = tall; D[t + 5] = Math.floor(r(72) * 2) % 2; D[t + 6] = fr; D[t + 7] = r(74) < 0.5 ? 1 : 0;
    D[t + 8] = Math.max(0, col[0] * j + wm); D[t + 9] = Math.max(0, col[1] * j); D[t + 10] = Math.max(0, col[2] * j - wm); D[t + 11] = op; D[t + 12] = h; D[t + 13] = 1; D[t + 14] = 0; D[t + 15] = add * (1 - sm(0, 0.6, hold ? 0 : age) * addEnd * (flame || dot ? 0 : 1));
    D[t + 18] = ero * Math.pow(hold ? 0 : age, 1.2 + 1.4 * r(94)); D[t + 19] = Math.min(4, rs * 4 + (deep ? Math.abs(dn - 0.6) * deep * 2.4 : 0)); D[t + 20] = r(95) - 0.5; D[t + 21] = Math.max(q.far, q.hazeK > 0 && dep > 0 && dep < 1 ? Math.min(1, q.hazeK * (1 - dep)) : 0); D[t + 22] = q.clipY ?? 1e9; D[t + 23] = feet;
    if (crack) { D[t + 3] = 0; D[t + 16] = Math.cos(ang); D[t + 17] = Math.sin(ang); D[t + 15] = 0; D[t + 14] = sec + r(96) * 50; }      // it turns lying on the ground, then the ground is seen from the side
    if (slash) { D[t + 3] = 0; D[t + 17] = ang; D[t + 7] = V("sarc") < 0 ? 1 : 0; D[t + 16] = hold ? 0 : Math.max(0, (age - cgrow) / Math.max(0.01, 1 - cgrow)); D[t + 15] = add; }
    H[k] = dot || crack || slash ? 0 : h * op * hw * hw * tall * (flame ? 1 : Math.pow(1 - age, 2.2)); RK.push(dot || hold ? id : dn + id * 1e-7); k++;
  }
  return k ? { real: { ...(dot && rs > 0.6 ? { soft: true } : {}), op: V("op"), kind, n: k, data: D, fire: [C("fc0"), C("fc1"), C("fc2")], sun: V("sunl"), ldir: V("ldir"), amb: V("amb"), firel: V("firel"), toon: V("toon"), glow: V("glow"), heat: H, ...(slash ? { slash: { arc: (Math.abs(V("sarc")) * Math.PI) / 180, wide: V("wwid"), streaks: V("sstr"), bend: V("bend") }, ...(V("bend") > 0 ? { water: { clear: 1, foam: 0, bend: V("bend"), shine: 1 } } : {}) } : {}), ...(crack ? { crack: { wide: V("cwide"), deep: V("cdeep"), plate: V("cplate") } } : {}), ...(kind === "wave" ? { wave: { wide: V("wwid"), air: V("wair"), bend: V("bend") }, water: { clear: 1, foam: 0, bend: V("bend"), shine: 1 } } : {}), ...(kind === "glass" || kind === "frost" ? { water: { clear: 1, foam: 0, bend: V("bend"), shine: V("shine") } } : {}), ...(water ? { water: { clear: V("clear"), foam: V("foamy"), bend: V("bend"), shine: V("shine") } } : {}) }, clipY: q.clipY, n: k, data: NONE, art: e.art, glow: 0, glowSize: 1, add, shade: 0, lit: !!emVal(e, "lit") } : null;
}
// the middle of the object lightning strikes, on the picture
function middleAt(s: Scene, id: Id, t: number, cam: Scene["camera"]): [number, number] | null {
  const n = s.nodes[id]; if (!n) return null; let m = HSIM.get(s); if (!m) HSIM.set(s, (m = new Map())); let sim = m.get(id) as (Sim & { box?: [number, number] }) | undefined; if (!sim) m.set(id, (sim = { mats: new Map(), posed: new Map() } as unknown as Sim));
  sim.box ??= (() => { const b = zoneNode(s, n).box; return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as [number, number]; })(); const f0 = Math.floor(t), w = t - f0, A = matAt(s, sim, n, f0), B = w > 1e-6 ? matAt(s, sim, n, f0 + 1) : A, a = A.map((q, i) => q + (B[i] - q) * w), x = a[0] * sim.box[0] + a[2] * sim.box[1] + a[4], y = a[1] * sim.box[0] + a[3] * sim.box[1] + a[5], M = camAff(cam, s.frame.w, s.frame.h, n.depth); return [M[0] * x + M[4], M[3] * y + M[5]];
}
// the middle of an emitter, for what goes round it; a turn round it = in front (+1) and behind (-1)
function centreX(s: Scene, n: ShapeNode, e: Emitter, t: number, cam: Scene["camera"]): number { let m = HSIM.get(s); if (!m) HSIM.set(s, (m = new Map())); let sim = m.get(n.id); if (!sim) m.set(n.id, (sim = { mats: new Map(), posed: new Map() } as unknown as Sim)); const M = camAff(cam, s.frame.w, s.frame.h, n.depth), src = String(emVal(e, "zone")) === "shape" && e.src ? s.nodes[e.src] : undefined; return M[0] * matAt(s, sim, src ?? n, Math.floor(t))[4] + M[4]; }
const round = (x: number, y: number, cx: number, orb: number, at: number, id: number): [number, number, number] => { const a = (orb * at * Math.PI) / 180 + rnd(5, id, 64) * 6.283, d = x - cx; return [cx + d * Math.cos(a), y + Math.abs(d) * 0.28 * Math.sin(a) * (d < 0 ? -1 : 1), Math.sin(a) * (d < 0 ? -1 : 1)]; };
// the ground under an emitter, on the picture (its own ground, or the one of a Ground force)
function groundOf(s: Scene, n: ShapeNode, e: Emitter, t: number, gnd: number, cam: Scene["camera"]): { y: number; k: number; own?: boolean } | null {
  if (!areaOf(n)?.noGround && grounded(s, n, e) && guides(s, "ground").length) return { y: 0, k: 1, own: true };      // drawn grounds: every piece knows its own
  const M = camAff(cam, s.frame.w, s.frame.h, n.depth), fl = modsFor(s, n.id).find((m) => m.type === "collide"); if (fl) return { y: M[3] * num(fl.p.floor, s.frame.h) + M[5], k: M[3] }; if (gnd < 0) return null;
  let m = HSIM.get(s); if (!m) HSIM.set(s, (m = new Map())); let sim = m.get(n.id); if (!sim) m.set(n.id, (sim = { mats: new Map(), posed: new Map() } as unknown as Sim)); const src = String(emVal(e, "zone")) === "shape" && e.src ? s.nodes[e.src] : undefined; const gm = matAt(s, sim, src ?? n, Math.floor(t)); return { y: M[3] * (gm[5] + gnd * (src ? 1 : Math.sqrt(Math.abs(gm[0] * gm[3] - gm[1] * gm[2])))) + M[5], k: M[3] };
}
// debris: every particle is a solid piece that turns in space. 24 numbers: x y half-size kind (1 = its shadow) · rows of its turn + seed, haze, opacity · colour + heat · blur x y, cut-off height, light
const norm3 = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross3 = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function turn3(ax: number[], an: number, v: number[]): number[] { const c = Math.cos(an), s = Math.sin(an), d = (ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2]) * (1 - c), x = cross3(ax, v); return [0, 1, 2].map((i) => v[i] * c + x[i] * s + ax[i] * d); }
function solidsAt(e: Emitter, S0: Snap, q: Parameters<typeof realAt>[2]): Drawn | null {
  const { V, C, now, seed, hold, fps } = q, P = S0.s, kind = String(emVal(e, "real")), s0 = V("s0"), s1 = V("s1"), s2 = V("s2"), mid = Math.max(0.01, Math.min(0.99, V("mid"))), c0 = C("c0"), c1 = C("c1"), cVar = V("cVar"), fin = V("fin"), fout = V("fout"), o0 = V("op") * q.op, heat = V("heat"), hv = V("heatVar"), cool = V("cool"), deep = V("deep"), blur = V("blur"), shad = q.gy ? V("shad") : 0, sheet = SHEET.has(kind) && kind !== "bfly", flap = V("flap"), orb = V("orb"), align = !!emVal(e, "align"), anc = !!emVal(e, "anc"), cgrow = V("cgrow"), ownC = emVal(e, "cmode") === "own", list = emVal(e, "cmode") === "random" ? String(emVal(e, "cols")).split(",").filter(Boolean).map(rgb) : null, prev = S0.f - 1, D = new Float32Array(S0.n * 2 * REAL), land = String(emVal(e, "land"));
  const ord: number[] = []; for (let i = 0; i < S0.n; i++) ord.push(i); ord.sort((a, b) => P[a * F_N + 19] - P[b * F_N + 19] || a - b); let k = 0; const body: number[][] = [], BK: number[] = []; RK.length = 0;
  for (const i of ord) {
    const z = i * F_N, birth = P[z], life = P[z + 1]; if (birth > now) continue; const age = hold ? 0.4 : (now - birth) / life, ld = P[z + 13], down = ld >= 0 && ld <= now; if (age >= 1 || (land === "gone" && down)) continue; const from = Math.max(birth, prev), w = q.u > 0 ? Math.max(0, Math.min(1, (now - from) / Math.max(1e-6, S0.f - from))) : 1, id = P[z + 12], dn = P[z + 19], r = (c: number) => rnd(seed, id, c), at = hold ? now / fps : (now - birth) / fps;
    const far = 1 - deep * 0.65 * (1 - dn), dep = Math.max(0, q.depth * (1 - deep * 0.6 * (1 - dn))), M = camAff(q.cam, q.fw, q.fh, dep), x1 = M[0] * (P[z + 4] + (P[z + 2] - P[z + 4]) * w) + M[4], y1 = M[3] * (P[z + 5] + (P[z + 3] - P[z + 5]) * w) + M[5], g3 = orb ? round(x1, y1, q.cx, orb, at, id) : null, x = g3 ? g3[0] : x1, y = g3 ? g3[1] : y1, m = age < mid ? s0 + (s1 - s0) * ease(age / mid) : s1 + (s2 - s1) * ease((age - mid) / (1 - mid)), hw = P[z + 11] * m * far * M[0] * (g3 ? 1 + 0.22 * g3[2] : 1); if (hw < 0.2) continue;
    const o = o0 * (fin > 0 && age < fin ? age / fin : 1) * (fout > 0 ? 1 - sm(1 - fout, 1, age) : 1) * (hold ? q.ap : 1); if (o <= 0.003) continue; const an0 = ((P[z + 9] + (P[z + 8] - P[z + 9]) * w) * Math.PI) / 180, an = (sheet && !down ? an0 * 0.5 + Math.sin(at * (1.6 + 1.3 * r(66)) + r(67) * 6.283) * 0.9 : an0) + (hold ? at * (r(65) - 0.5) * V("spin") * 0.0349 : 0);
    // a turn of its own at birth, then round its own axis; flat pieces come to lie flat on the ground
    const ax = norm3([r(41) - 0.5, (r(42) - 0.5) * 0.6, r(43) - 0.5 + 0.15]), b0 = norm3([r(44) - 0.5, r(45) - 0.5, r(46) - 0.5]); let X = turn3(ax, an, turn3(b0, r(47) * 6.283, [1, 0, 0])), Z = turn3(ax, an, turn3(b0, r(47) * 6.283, [0, 0, 1]));
    let cx = x, cy = y, cut = q.clipY ?? 1e9, x23 = r(51);
    if (kind === "flake") { X = turn3([0, 0, 1], an, [1, 0, 0]); const tx = norm3([r(41) - 0.5, r(42) - 0.5, 0]), ta = Math.sin(at * (0.7 + r(43)) + r(44) * 6.283) * 0.95; X = turn3(tx, ta, X); Z = turn3(tx, ta, [0, 0, 1]); }
    if (kind === "bfly") { const vx = P[z + 14] * M[0], vy = P[z + 15] * M[3], hd = Math.atan2(-vy, vx) * 0.6 + Math.PI * 0.2 + (r(41) - 0.5) * 0.5, Y0 = norm3([Math.cos(hd), Math.sin(hd), 0.35]); Z = norm3([(r(42) - 0.5) * 0.7 - 0.25, 0.45, 0.85]); X = norm3(cross3(Y0, Z)); Z = norm3(cross3(X, Y0)); const f = at * flap * (0.8 + 0.4 * r(43)) + r(44), glide = 0.5 + 0.5 * Math.sin(at * 0.9 + r(45) * 6.283); x23 = 0.62 + 0.72 * Math.sin(f * 6.283) * (glide > 0.86 ? 0.25 : 1); }
    if (kind === "iceb") { const ya = (r(41) - 0.5) * 0.35 + 0.16; X = [Math.cos(ya), 0, -Math.sin(ya)]; Z = norm3([Math.sin(ya), 0.05, Math.cos(ya)]); }
    if (kind === "spike") {      // stands on its spot and comes out of the ground (or hangs from it)
      const a = align ? Math.atan2(P[z + 15], P[z + 14]) : ((V("dir") + (r(41) - 0.5) * V("spread")) * Math.PI) / 180, g = hold || cgrow <= 0 || !anc ? 1 : (() => { const v = Math.min(1, age / cgrow) - 1; return 1 + 2.3 * v * v * v + 1.3 * v * v; })(), hl = hw * V("long"); X = norm3([Math.cos(a), -Math.sin(a), (r(42) - 0.35) * 0.5]); const sd = norm3(cross3(X, [0, 0, 1])); Z = turn3(X, r(47) * 6.283, norm3(cross3(sd, X)));
      if (anc) { cx += Math.cos(a) * hl * (2 * g - 1.03); cy += Math.sin(a) * hl * (2 * g - 1.03); const dn2 = Math.sin(a) > 0.3; if (!align) { cut = dn2 ? y - hw * 0.02 : Math.min(cut, y + hw * 0.06 * r(46)); x23 = dn2 ? -1 : 1; } } }
    if (down && kind !== "rock" && !ICE.has(kind) && (now - ld) / fps > 0.2) { const g = ease(Math.min(1, ((now - ld) / fps - 0.2) / 0.55)), ya = r(48) * 6.283, tl = (r(49) - 0.5) * 0.24, Zf = norm3([tl, 0.90, 0.44]), Xf = norm3([Math.cos(ya), -Math.sin(ya) * 0.44, Math.sin(ya) * 0.9]), sg = Z[0] * Zf[0] + Z[1] * Zf[1] + Z[2] * Zf[2] < 0 ? -1 : 1, sx = X[0] * Xf[0] + X[1] * Xf[1] + X[2] * Xf[2] < 0 ? -1 : 1; Z = norm3([0, 1, 2].map((j) => Z[j] * sg * (1 - g) + Zf[j] * g)); X = [0, 1, 2].map((j) => X[j] * sx * (1 - g) + Xf[j] * g); }
    const dt = X[0] * Z[0] + X[1] * Z[1] + X[2] * Z[2]; X = norm3([0, 1, 2].map((j) => X[j] - Z[j] * dt)); const Y = cross3(Z, X);
    const vx = P[z + 14] * M[0], vy = P[z + 15] * M[3], bl = (blur * 0.55) / fps / hw, bk = Math.min(1, 1.1 / Math.max(1e-6, Math.hypot(vx, vy) * bl)), mix = r(80), cc = ownC && P[z + 29] >= 0 ? [(P[z + 29] >> 16 & 255) / 255, (P[z + 29] >> 8 & 255) / 255, (P[z + 29] & 255) / 255] : list?.length ? list[Math.floor(r(79) * list.length) % list.length] : [0, 1, 2].map((j) => c0[j] + (c1[j] - c0[j]) * mix), jt = 1 + cVar * (r(81) - 0.5) * 0.9, hz = Math.max(q.far, q.hazeK > 0 && dep > 0 && dep < 1 ? Math.min(1, q.hazeK * (1 - dep)) : 0), clip = cut, h = heat * Math.max(0, 1 + (r(90) * 2 - 1) * hv) * Math.exp(-cool * at);
    const sd = r(50);
    if (shad > 0 && q.gy) { const g = P[z + 28] < 1e8 ? M[3] * P[z + 28] + M[5] : q.gy.own ? 1e9 : q.gy.y + P[z + 18] * q.gy.k, up = Math.max(0, g - y) / Math.max(1, hw), t = k * REAL, so = (shad * o * 0.85) / (1 + up * 0.28); if (so > 0.01 && up < 14) { D[t] = x; D[t + 1] = g; D[t + 2] = hw * (0.66 + Math.min(1.2, up * 0.10)); D[t + 3] = 1; D[t + 15] = so; D[t + 18] = Math.min(1, up * 0.22); D[t + 11] = hz; D[t + 22] = 1e9; RK.push(dn + id * 1e-7 - 10); k++; } }
    body.push([cx, cy, hw, 0, X[0], X[1], X[2], sd, Y[0], Y[1], Y[2], hz, Z[0], Z[1], Z[2], o, cc[0] * jt, cc[1] * jt, cc[2] * jt, h, vx * bl * bk, vy * bl * bk, clip, x23]); BK.push(dn + id * 1e-7);
  }
  for (const b of body) { D.set(b, k * REAL); k++; } for (const b of BK) RK.push(b); if (!k) return null;
  return { real: { kind, n: k, data: D, fire: [C("fc0"), C("fc1"), C("fc2")], sun: V("sunl"), ldir: V("ldir"), amb: V("amb"), firel: V("firel"), toon: V("toon"), glow: V("glow"), heat: new Float32Array(k), ...(SHEET.has(kind) ? { sheet: true } : {}), solid: { chip: SHEET.has(kind) ? V("curlz") : V("chip"), long: V("long"), shine: V("shine"), bend: V("bend"), clear: V("clear") }, ...(kind === "shard" || ICE.has(kind) ? { water: { clear: 1, foam: 0, bend: V("bend"), shine: V("shine") } } : {}) }, clipY: q.clipY, n: k, data: NONE, art: e.art, glow: 0, glowSize: 1, add: 0, shade: 0, lit: !!emVal(e, "lit") };
}
// plants: every particle is one plant that grows from where it is born
function plantsAt(e: Emitter, S0: Snap, q: Parameters<typeof realAt>[2]): Drawn | null {
  const { V, C, now, seed, hold, fps } = q, P = S0.s, len = V("blen"), sv = V("sizeVar"), cg = V("cgrow"), fin = V("fin"), fout = V("fout"), o0 = V("op") * q.op, sec = now / fps, M = camAff(q.cam, q.fw, q.fh, q.depth), k = M[0], S: number[] = [], L: number[] = [], F: number[] = [], out: number[][] = [], c = [C("c0"), C("c1"), C("c2")], list = emVal(e, "cmode") === "random" ? String(emVal(e, "cols")).split(",").filter(Boolean).map(rgb) : null, dir = V("dir"), spr = V("spread"), curl = V("bbow");
  const ord: number[] = []; for (let i = 0; i < S0.n; i++) ord.push(i); ord.sort((a, b) => P[a * F_N + 3] - P[b * F_N + 3] || a - b);      // the ones further down stand in front
  for (const i of ord) {
    const z = i * F_N, birth = P[z], life = P[z + 1]; if (birth > now) continue; const age = hold ? 0.4 : (now - birth) / life; if (age >= 1) continue; const id = P[z + 12], r = (j: number) => rnd(seed, id, j), l = len * P[z + 20] * (1 + (r(66) * 2 - 1) * sv * 0.7), g = hold || cg <= 0 ? 1 : 1 - (1 - Math.min(1, age / cg)) ** 2;
    const o = o0 * (fin > 0 && age < fin ? age / fin : 1) * (fout > 0 ? 1 - sm(1 - fout, 1, age) : 1) * (hold ? q.ap : 1); if (o <= 0.004) continue; const x = M[0] * P[z + 2] + M[4], y = M[3] * P[z + 3] + M[5], s2 = Math.floor(seed * 131 + id * 7919);
    S.length = L.length = F.length = 0; plantSegs(S, L, F, { x, y, a: ((dir + (r(61) - 0.5) * spr) * Math.PI) / 180, len: l * k, w: P[z + 11] * k, curl: curl * (0.5 + r(99)) * (r(100) < 0.5 ? -1 : 1), fork: V("bfork"), leaves: V("leafs"), leaf: V("leafsz") * k * P[z + 20], flowers: V("flwr"), thorns: V("thorn"), up: V("upw"), grow: g * l * k * (V("bfork") > 0 ? 2.1 : 1.5), sway: V("swayp"), at: sec + r(68) * 0.6, c: list?.length ? [c[0], c[1], list[Math.floor(r(79) * list.length) % list.length]] : c, vary: V("cVar") }, (a, b) => rnd(s2, a, b));
    for (const A of [S, L, F]) for (let j = 0; j < A.length; j += 12) { const w = A.slice(j, j + 12); w.push(o); out.push(w); }
  }
  const n = Math.min(9000, out.length); if (!n) return null; const D = new Float32Array(n * REAL); for (let i = 0; i < n; i++) { const t = i * REAL, w = out[i]; D.set(w.slice(0, 8), t); D[t + 8] = w[8]; D[t + 9] = w[9]; D[t + 10] = w[10]; D[t + 11] = w[12]; D[t + 12] = q.clipY ?? 1e9; D[t + 13] = w[11]; D[t + 14] = Math.max(q.far, q.hazeK > 0 && q.depth > 0 && q.depth < 1 ? Math.min(1, q.hazeK * (1 - q.depth)) : 0); }
  return { real: { kind: "plant", n, data: D, fire: [C("fc0"), C("fc1"), C("fc2")], sun: V("sunl"), ldir: V("ldir"), amb: V("amb"), firel: 1, toon: V("toon"), glow: 0, heat: new Float32Array(n), plant: true }, clipY: q.clipY, n: 1, data: NONE, art: e.art, glow: 0, glowSize: 1, add: 0, shade: 0, lit: !!emVal(e, "lit") };
}
// lightning: every particle is one bolt from where it is born, in the direction it would fly (or to the object it strikes)
function boltsAt(e: Emitter, S0: Snap, q: Parameters<typeof realAt>[2]): Drawn | null {
  const { V, C, now, seed, hold, fps } = q, P = S0.s, len = V("blen"), jag = V("bjag"), fork = V("bfork"), bow = V("bbow"), hz = V("bhz"), cg = V("cgrow"), fk = V("bflick"), fin = V("fin"), fout = V("fout"), o0 = V("op") * q.op, dir = (V("dir") * Math.PI) / 180, sv = V("sizeVar"), sec = now / fps, out: number[] = [], M = camAff(q.cam, q.fw, q.fh, q.depth), heat = V("heat"), hv = V("heatVar");
  for (let i = 0; i < S0.n; i++) {
    const z = i * F_N, birth = P[z], life = P[z + 1]; if (birth > now) continue; const age = hold ? 0.4 : (now - birth) / life; if (age >= 1) continue; const id = P[z + 12], r = (c: number) => rnd(seed, id, c), at = hold ? sec : (now - birth) / fps, vx = P[z + 14], vy = P[z + 15], hk = hz > 0 ? Math.floor(at * hz + r(97)) : 0, a = hold ? Math.atan2(vy, vx) + (rnd(seed + hk * 17, id, 61) - 0.5) * (V("spread") * Math.PI) / 180 : Math.hypot(vx, vy) > 0.01 ? Math.atan2(vy, vx) : dir;
    const x = M[0] * P[z + 2] + M[4], y = M[3] * P[z + 3] + M[5], l = len * P[z + 20] * (1 + (r(66) * 2 - 1) * sv * 0.7) * M[0], shape = hk, grow = hold || cg <= 0 ? 1 : Math.min(1, age / cg);
    let I = o0 * (fin > 0 && age < fin ? age / fin : 1) * (fout > 0 ? 1 - sm(1 - fout, 1, age) : 1) * (hold ? q.ap : 1);
    if (fk > 0) { const f = Math.floor(sec * 24); let v = grow < 1 ? 0.30 : 0; if (grow >= 1) { if (hold || hz > 0) v = 0.45 + 0.75 * rnd(seed + 7, id * 31 + f, 98); else for (let k = 0; k < 3; k++) { const b = k ? cg + (1 - cg) * (0.12 + 0.3 * k * (0.5 + r(98 + k))) : cg; if (age >= b) v = Math.max(v, (k ? 0.45 + 0.4 * r(101 + k) : 1.25) * Math.exp(-(age - b) * 9)); } } I *= 1 + (v - 1) * fk; }
    I *= heat * (1 + (r(90) * 2 - 1) * hv); if (I < 0.01) continue; const s2 = Math.floor(seed * 131 + shape * 7919 + id * 13), B = q.to ?? [x + Math.cos(a) * l, y + Math.sin(a) * l], big = Math.hypot(B[0] - x, B[1] - y);
    boltSegs(out, { ax: x, ay: y, bx: B[0], by: B[1], w: P[z + 11] * M[0], I, jag, fork, bow: Math.abs(bow) * (0.55 + 0.9 * r(99)) * (bow < 0 && r(100) < 0.5 ? -1 : 1), grow, sway: hz > 0 ? 0.6 + 0.4 * Math.sin(at * 9 + id) : 0, px: Math.max(0.35, big / 1400) }, (j, c) => rnd(s2, j, c));
  }
  const n = Math.min(5200, out.length >> 3); if (!n) return null; const D = new Float32Array(n * REAL), H = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i * REAL, o = i * 8; for (let j = 0; j < 8; j++) D[t + j] = out[o + j]; D[t + 8] = q.clipY ?? 1e9; H[i] = out[o + 6] * (out[o + 4] + out[o + 5]) * Math.hypot(out[o + 2] - out[o], out[o + 3] - out[o + 1]) * 2.2; }
  return { real: { kind: "bolt", n, data: D, fire: [C("fc0"), C("fc1"), C("fc2")], sun: 1, ldir: 0, amb: 1, firel: 1, toon: V("toon"), glow: V("glow"), heat: H }, clipY: q.clipY, n: 1, data: NONE, art: e.art, glow: 0, glowSize: 1, add: 1, shade: 0, lit: false };
}
// the light inside a whole effect: smoke that lies toward the light throws shade on the rest, hot parts shine on what is near them
export function lightReal(L: RealFx[]): void {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, hx = 0, hy = 0, hs = 0; for (const q of L) if (!FLAT.has(q.kind)) for (let i = 0; i < q.n; i++) { const o = i * REAL, x = q.data[o], y = q.data[o + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); const h = q.heat[i]; hx += x * h; hy += y * h; hs += h; } if (!(x1 >= x0)) return;
  const c = Math.max(8, Math.max(x1 - x0, y1 - y0) / 36), W = Math.ceil((x1 - x0) / c) + 9, G = Math.ceil((y1 - y0) / c) + 9, ax = x0 - 4 * c, ay = y0 - 4 * c, D = new Float32Array(W * G), F = new Float32Array(W * G); hx /= hs || 1; hy /= hs || 1;
  for (const q of L) if (!FLAT.has(q.kind)) for (let i = 0; i < q.n; i++) { const o = i * REAL, d = q.data, k = ((d[o] - ax) / c | 0) + ((d[o + 1] - ay) / c | 0) * W, area = (d[o + 2] * d[o + 2] * d[o + 4]) / (c * c); D[k] += d[o + 11] * (1 - d[o + 15]) * area * 0.32; F[k] += (q.heat[i] / (c * c)) * 0.5; }
  for (const q of L) if (q.kind === "bolt") for (let i = 0; i < q.n; i++) { const o = i * REAL, x = ((q.data[o] - ax) / c) | 0, y = ((q.data[o + 1] - ay) / c) | 0; if (x > 0 && y > 0 && x < W && y < G) { const h = q.heat[i]; F[x + y * W] += (h / (c * c)) * 9; hx = (hx * hs + q.data[o] * h) / (hs + h || 1); hy = (hy * hs + q.data[o + 1] * h) / (hs + h || 1); hs += h; } }      // a flash lights the clouds it runs through
  const rr = 5; for (const A of [D, F]) for (let p = 0; p < rr; p++) { const B = A.slice(); for (let y = 1; y < G - 1; y++) for (let x = 1; x < W - 1; x++) { const k = x + y * W; A[k] = (B[k] * 4 + (B[k - 1] + B[k + 1] + B[k - W] + B[k + W]) * 2 + B[k - W - 1] + B[k - W + 1] + B[k + W - 1] + B[k + W + 1]) / 16; } }
  const S = (A: Float32Array, x: number, y: number) => { const i = Math.max(0, Math.min(W - 2, (x - ax) / c - 0.5)), j = Math.max(0, Math.min(G - 2, (y - ay) / c - 0.5)), a = i | 0, b = j | 0, f = i - a, g = j - b, k = a + b * W; return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + W] * (1 - f) + A[k + W + 1] * f) * g; };
  for (const q of L) if (!FLAT.has(q.kind)) { const a = (q.ldir * Math.PI) / 180, lx = Math.cos(a) * c * 1.1, ly = Math.sin(a) * c * 1.1; for (let i = 0; i < q.n; i++) { const o = i * REAL, d = q.data, x = d[o], y = d[o + 1]; let s = 0; for (let p = 1; p < 9; p++) s += S(D, x + lx * p, y + ly * p); d[o + 13] = Math.exp(-s * 0.10); d[o + 14] = hs ? Math.min(2.2, S(F, x, y) * 1.4) : 0; const dx = hx - x, dy = hy - y, l = Math.hypot(dx, dy) + c * 0.6; d[o + 16] = dx / l; d[o + 17] = dy / l; } }
}
export const SPLASH_FRAMES = 6;
export const aliveAt = (s: Scene, id: Id, f: number) => snapAt(s, id, f)?.n ?? 0;
