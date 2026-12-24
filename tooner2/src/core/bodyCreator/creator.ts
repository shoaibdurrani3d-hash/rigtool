// Character Creator (C2): the window's pure logic. Every slider is a path into BodyParams; 🎲 Random stays inside the preset's own
// ranges; 👪 Look-alikes keep the locked sections; Save / Open = the body's slider values as JSON; start bodies = slider values only.
import { cleanEdits } from "./edits";
import { cleanSheet } from "./sheets";
import { BOTTOM0, FACES, HAND_STYLES, PRESETS, TOP0, isSkirt, makeBody, type BodyParams, type HandStyle, type PresetId } from "./params";

export type CcSection = "Style preset" | "Proportions" | "Body" | "Arms & legs" | "Hands" | "Feet & shoes" | "Top" | "Bottom" | "Line" | "Face & hair" | "Shading";
export const CC_SECTIONS: CcSection[] = ["Style preset", "Face & hair", "Proportions", "Body", "Arms & legs", "Hands", "Feet & shoes", "Top", "Bottom", "Line", "Shading"];
export const CC_ICON: Record<string, string> = { "Style preset": "🎨", Proportions: "📏", Body: "🧍", "Arms & legs": "🦵", Hands: "✋", "Feet & shoes": "👟", Top: "👕", Bottom: "👖", Line: "✎", "Face & hair": "🙂", Shading: "🌗" };
/** later steps, shown greyed in the rail */
export const CC_LATER: string[][] = [["▦", "FFD per view"], ["✊", "Hand poses"]];

/** one slider / switch / colour. k = path ("arm.w.2"); card = the card it sits in; a..b = slider range; vis = shown only when true */
export interface CcSlider { k: string; l: string; sec: CcSection; card: string; t: "r" | "s" | "c"; a?: number; b?: number; step?: number; lo?: string; hi?: string; o?: string[]; sw?: string[]; vis?: (P: BodyParams) => boolean }
const SKIN = ["#f6d5bd", "#f2b48c", "#e9b48e", "#e5a683", "#d99a74", "#c68a62", "#b9774f", "#8d5a3b", "#5e3b28"];
const CLOTH = ["#c8302c", "#3fae8f", "#41608f", "#2b4f8a", "#2f7d5b", "#f7f4ee", "#242226", "#e9c46a", "#8a5a8f", "#7a6a5a"];
const ACC = ["#f4e3b5", "#f2efe4", "#2a2326", "#6a88b5", "#a32826", "#e98a5a", "#5aa9c2", "#e9c46a", "#f7f4ee", "#2f7d5b"];
const HAIR = ["#15110f", "#2a1c18", "#3a2a20", "#4a2418", "#7a4b2a", "#b5482a", "#d9a441", "#efd9a8", "#8a8580", "#f0eee8"];
const INKS = ["#1d1b22", "#241a24", "#3a2a24", "#2b3a55", "#000000"];
const r = (k: string, l: string, sec: CcSection, card: string, a: number, b: number, step: number, lo: string, hi: string, vis?: CcSlider["vis"]): CcSlider => ({ k, l, sec, card, t: "r", a, b, step, lo, hi, vis });
const sel = (k: string, l: string, sec: CcSection, card: string, o: string[], vis?: CcSlider["vis"]): CcSlider => ({ k, l, sec, card, t: "s", o, vis });
const col = (k: string, l: string, sec: CcSection, card: string, sw: string[]): CcSlider => ({ k, l, sec, card, t: "c", sw });
const isShape = (P: BodyParams) => P.mode === "shape", isAnat = (P: BodyParams) => P.mode === "anat";
const ARM_W = ["Shoulder", "Upper arm", "Elbow", "Forearm", "Wrist"], LEG_W = ["Hip", "Thigh", "Knee", "Calf", "Ankle"];

export const CC_SLIDERS: CcSlider[] = [
  r("heads", "Heads tall", "Proportions", "Proportions", 2, 8, 0.1, "chibi", "realistic"),
  r("H", "Height", "Proportions", "Proportions", 140, 420, 1, "short", "tall"),
  r("legF", "Leg length (crotch height)", "Proportions", "Proportions", 0.1, 0.6, 0.01, "short legs", "long legs"),
  r("neck.len", "Neck length", "Proportions", "Neck", 0, 0.5, 0.01, "none", "long"),
  r("neck.w", "Neck width", "Proportions", "Neck", 0.08, 0.5, 0.01, "thin", "thick"),
  r("head.w", "Head width", "Proportions", "Head", 0.6, 1.2, 0.01, "narrow", "wide"),
  sel("head.shape", "Head shape", "Proportions", "Head", ["round", "box", "egg", "long", "pear", "bean"]),
  sel("mode", "Body mode", "Body", "Body mode", ["shape", "anat"]),
  col("skin", "Skin colour", "Body", "Skin", SKIN),
  sel("shape.type", "Shape", "Body", "Shape mode", ["ball", "pear", "box", "bean", "vshape"], isShape),
  r("shape.W", "Width", "Body", "Shape mode", 30, 140, 1, "thin", "wide", isShape),
  r("shape.d", "Depth", "Body", "Shape mode", 0.4, 1.2, 0.01, "flat", "deep", isShape),
  r("shape.belly", "Belly", "Body", "Shape mode", 0, 0.5, 0.01, "flat", "round", isShape),
  r("shape.drop", "Drop (below the crotch)", "Body", "Shape mode", -0.2, 0.3, 0.01, "high", "low", isShape),
  r("shape.n", "Corners", "Body", "Shape mode", 1.5, 4, 0.01, "round", "boxy", isShape),
  r("anat.sh", "Shoulders", "Body", "Anatomy mode", 18, 80, 1, "narrow", "broad", isAnat),
  r("anat.ch", "Chest width", "Body", "Anatomy mode", 16, 70, 1, "narrow", "wide", isAnat),
  r("anat.chD", "Chest depth", "Body", "Anatomy mode", 0.3, 0.9, 0.01, "flat", "deep", isAnat),
  r("anat.wa", "Waist", "Body", "Anatomy mode", 16, 60, 1, "slim", "wide", isAnat),
  r("anat.beD", "Belly depth", "Body", "Anatomy mode", 0.3, 1, 0.01, "flat", "round", isAnat),
  r("anat.hp", "Hips", "Body", "Anatomy mode", 16, 60, 1, "narrow", "wide", isAnat),
  r("anat.buD", "Bottom depth", "Body", "Anatomy mode", 0.3, 0.9, 0.01, "flat", "round", isAnat),
  r("arm.len", "Arm length", "Arms & legs", "Arms", 0.7, 1.4, 0.01, "short", "long"),
  r("arm.spread", "Arm spread", "Arms & legs", "Arms", 0, 40, 1, "down", "out"),
  r("arm.elbow", "Elbow bend", "Arms & legs", "Arms", 0, 60, 1, "straight", "bent"),
  ...ARM_W.map((l, i) => r(`arm.w.${i}`, `${l} width`, "Arms & legs", "Arm widths", 3, 30, 0.5, "thin", "thick")),
  r("leg.gap", "Leg gap", "Arms & legs", "Legs", 0.1, 0.8, 0.01, "together", "apart"),
  r("leg.spread", "Stance", "Arms & legs", "Legs", 0, 15, 0.5, "straight", "wide"),
  r("leg.knee", "Knee forward", "Arms & legs", "Legs", 0, 15, 0.5, "straight", "bent"),
  ...LEG_W.map((l, i) => r(`leg.w.${i}`, `${l} width`, "Arms & legs", "Leg widths", 4, 35, 0.5, "thin", "thick")),
  sel("hand.style", "Hand style", "Hands", "Hands", ["cartoon", "realistic", "mitten", "claw", "toon3"]),
  sel("hand.fingers", "Fingers (with the thumb)", "Hands", "Hands", ["3", "4", "5"]),
  r("hand.size", "Hand size", "Hands", "Hands", 0.15, 0.9, 0.01, "small", "big"),
  r("hand.palmW", "Palm width", "Hands", "Palm", 0.6, 1.6, 0.01, "narrow", "wide"),
  r("hand.palmL", "Palm length", "Hands", "Palm", 0.6, 1.5, 0.01, "short", "long"),
  r("hand.fingerL", "Finger length", "Hands", "Fingers", 0.4, 1.6, 0.01, "stubby", "long"),
  r("hand.fingerW", "Finger thickness", "Hands", "Fingers", 0.5, 1.3, 0.01, "thin", "fat"),
  r("hand.spread", "Finger spread", "Hands", "Fingers", 0, 1, 0.01, "together", "fanned"),
  r("hand.split", "Finger split", "Hands", "Fingers", 0, 1, 0.01, "mitten", "separate"),
  r("hand.thumb", "Thumb size", "Hands", "Fingers", 0.4, 1.6, 0.01, "small", "big"),
  r("hand.tip", "Fingertips", "Hands", "Tips & claws", 0, 1, 0.01, "round", "pointed"),
  r("hand.claw", "Claws", "Hands", "Tips & claws", 0, 1, 0.01, "none", "long"),
  r("shoe.L", "Length", "Feet & shoes", "Shoes", 0.25, 1, 0.01, "short", "long"),
  r("shoe.w", "Width", "Feet & shoes", "Shoes", 0.05, 0.2, 0.005, "narrow", "wide"),
  r("shoe.h", "Height", "Feet & shoes", "Shoes", 5, 25, 0.5, "flat", "chunky"),
  r("shoe.sole", "Sole", "Feet & shoes", "Shoes", 0, 10, 0.5, "none", "thick"),
  r("shoe.top", "Ankle height", "Feet & shoes", "Shoes", 0.5, 2.5, 0.05, "low", "boot"),
  col("shoe.col", "Shoe colour", "Feet & shoes", "Shoe colours", ["#2a2326", "#f4f2ec", "#f6f4f0", "#7a4a2c", "#5a3a24", "#8a5a8f", "#26232b", "#c8302c"]),
  col("shoe.soleCol", "Sole colour", "Feet & shoes", "Shoe colours", ["#2a2326", "#d9d4c8", "#d8d3ca", "#5a3520", "#55505c", "#f4f2ec"]),
  col("top.col", "Top colour", "Top", "Top", CLOTH),
  r("top.sleeve", "Sleeve length", "Top", "Top", 0, 1, 0.01, "none", "long"),
  r("top.hem", "Hem (length)", "Top", "Top", 0.3, 1, 0.01, "crop", "long"),
  // C4 clothes details
  sel("top.kind", "Kind", "Top", "Kind & neckline", ["tee", "shirt", "jacket", "hoodie"]),
  sel("top.neck", "Neckline", "Top", "Kind & neckline", ["crew", "v", "scoop", "collar"]),
  r("top.open", "Open front", "Top", "Kind & neckline", 0, 1, 0.01, "closed", "wide open", (P) => P.top.kind !== "tee"),
  col("top.inner", "Inner top colour (open front)", "Top", "Kind & neckline", ["#f7f4ee", "#242226", "#e9c46a", "#c8302c", "#41608f", "#9fb7c9"]),
  sel("top.cuff", "Cuffs", "Top", "Kind & neckline", ["off", "on"]),
  sel("top.pattern", "Pattern", "Top", "Pattern", ["plain", "stripes", "vstripes", "band"]),
  col("top.acc", "Pattern / cuff colour", "Top", "Pattern", ACC),
  r("top.patN", "Stripes", "Top", "Pattern", 1, 12, 1, "few", "many", (P) => P.top.pattern === "stripes" || P.top.pattern === "vstripes"),
  r("top.patW", "Stripe width", "Top", "Pattern", 0.1, 0.9, 0.01, "thin", "wide", (P) => P.top.pattern !== "plain"),
  r("morph.fat", "Thin ↔ Heavy", "Body", "Body morph", 0, 100, 1, "thin", "heavy"),
  r("morph.muscle", "Muscle", "Body", "Body morph", 0, 100, 1, "slim", "strong"),
  sel("shoe.kind", "Shoe type", "Feet & shoes", "Shoe", ["plain", "sneaker", "boot", "sandal", "bare", "heel"]),
  r("hand.curl", "Curl (open → fist)", "Hands", "Fingers", 0, 1, 0.01, "open", "fist"),
  sel("hand.glove", "Gloves", "Hands", "Hands", ["off", "on"]),
  col("hand.gloveCol", "Glove colour", "Hands", "Hands", CLOTH),
  r("bottom.loose", "Trouser width", "Bottom", "Bottom", 0.8, 3, 0.05, "close", "shalwar", (P) => !isSkirt(P)),
  col("bottom.col", "Bottom colour", "Bottom", "Bottom", CLOTH),
  sel("bottom.type", "Type", "Bottom", "Bottom", ["pants", "shorts", "skirt", "dress"]),
  r("bottom.len", "Length", "Bottom", "Bottom", 0.2, 1, 0.01, "short", "full"),
  r("bottom.flare", "Flare (skirt / dress)", "Bottom", "Bottom", 0, 1.2, 0.01, "straight", "wide", isSkirt),
  sel("bottom.pattern", "Skirt pattern", "Bottom", "Details", ["plain", "stripes", "vstripes", "hemband"], (P) => P.bottom.type === "skirt"),
  r("bottom.patN", "Stripes", "Bottom", "Details", 1, 16, 1, "few", "many", (P) => P.bottom.type === "skirt" && (P.bottom.pattern === "stripes" || P.bottom.pattern === "vstripes")),
  r("bottom.patW", "Stripe width", "Bottom", "Details", 0.1, 0.9, 0.01, "thin", "wide", (P) => P.bottom.type === "skirt" && P.bottom.pattern !== "plain" && P.bottom.pattern !== "hemband"),
  sel("bottom.belt", "Belt / waistband", "Bottom", "Details", ["off", "on"], (P) => P.bottom.type !== "dress"),
  sel("bottom.cuff", "Cuffs", "Bottom", "Details", ["off", "on"], (P) => !isSkirt(P)),
  col("bottom.acc", "Pattern / belt / cuff colour", "Bottom", "Details", ACC),
  r("style.ow", "Line width", "Line", "Line", 0, 6, 0.1, "none", "bold"),
  col("style.ink", "Ink colour", "Line", "Line", INKS),
  col("face.hairCol", "Hair colour", "Face & hair", "Hair", HAIR),
  sel("style.shade", "Shading", "Shading", "Shading", ["flat", "cel", "rim"]),
  r("style.shadeK", "Shadow strength", "Shading", "Shading", 0.1, 1, 0.01, "soft", "dark", (P) => P.style.shade !== "flat"),
  r("style.light", "Light direction", "Shading", "Shading", -90, 90, 1, "from left", "from right", (P) => P.style.shade !== "flat"),
];
export const CC_BY: Record<string, CcSlider> = Object.fromEntries(CC_SLIDERS.map((s) => [s.k, s]));

/** read / write a slider path ("arm.w.2"); fingers are numbers in the body, strings on the switch */
export function getVal(P: BodyParams, k: string): number | string {
  let o: unknown = P;
  for (const p of k.split(".")) o = (o as Record<string, unknown>)[p];
  if (k === "face.hairCol") return typeof o === "string" ? o : "#4a3022";      // the Face Creator's own default
  if (k === "hand.style") return (o as string | undefined) ?? "cartoon";
  return k === "hand.fingers" ? String(o) : (o as number | string);
}
export function setVal(P: BodyParams, k: string, v: number | string): BodyParams {
  const ps = k.split("."), last = ps.pop()!;
  let o = P as unknown as Record<string, unknown>;
  for (const p of ps) o = o[p] as Record<string, unknown>;
  if (k === "hand.style") { const st = HAND_STYLES[v as HandStyle]; if (st) Object.assign(P.hand, st); return P; }      // a style = a set of hand values
  o[last] = k === "hand.fingers" ? (Number(v) === 5 ? 5 : Number(v) === 3 ? 3 : 4) : v;
  return P;
}
export const clone = (P: BodyParams): BodyParams => JSON.parse(JSON.stringify(P));

/** a little random number source (seeded, so tests and look-alikes repeat) */
export function rng(seed: number) { let a = (seed >>> 0) || 1; return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296); }
/** the range 🎲 Random may use for a slider on this preset: half way from the preset's value to each end of the slider */
export function presetRange(preset: PresetId, s: CcSlider): [number, number] {
  const d = Number(getVal(PRESETS[preset], s.k)), a = s.a!, b = s.b!, k = 0.5;
  return [Math.max(a, d - (d - a) * k), Math.min(b, d + (b - d) * k)];
}
const snap = (s: CcSlider, v: number) => { const st = s.step || 0.01; return Math.round(v / st) * st; };
const fix = (v: number) => Math.round(v * 1000) / 1000;
/** 🎲 Random: every slider inside the preset's range; shapes / head shapes / bottoms may change, the body mode stays the preset's */
export function randomBody(preset: PresetId, rnd: () => number = Math.random, only?: CcSection): BodyParams {
  const P = clone(PRESETS[preset]);
  for (const s of CC_SLIDERS) {
    if (only && s.sec !== only) continue;
    if (s.t === "r") { const [a, b] = presetRange(preset, s); setVal(P, s.k, fix(Math.min(b, Math.max(a, snap(s, a + (b - a) * rnd()))))); }
    else if (s.t === "s" && s.k !== "mode" && s.k !== "hand.fingers" && s.k !== "hand.style" && rnd() < 0.35) setVal(P, s.k, s.o![Math.floor(rnd() * s.o!.length)]);
    else if (s.t === "c" && s.k !== "style.ink" && rnd() < 0.5) setVal(P, s.k, s.sw![Math.floor(rnd() * s.sw!.length)]);
  }
  // arm / leg widths stay in order (thick at the top, thinner down the limb), like the presets
  for (const w of [P.arm.w, P.leg.w]) for (let i = 1; i < w.length; i++) if (i !== 3) w[i] = Math.min(w[i], w[i - 1]);
  if (!only || only === "Face & hair") { const L = Object.values(FACES), hc = P.face.hairCol; P.face = { ...structuredClone(L[Math.floor(rnd() * L.length)]) }; if (only || rnd() < 0.5) P.face.hairCol = hc; }
  P.name = "Random " + PRESETS[preset].name;
  return P;
}

/** 👪 Look-alikes: the locks a section can have; a locked section keeps the base's values */
export const CC_LOCKS: CcSection[] = ["Proportions", "Body", "Arms & legs", "Hands", "Feet & shoes", "Top", "Bottom", "Line", "Face & hair", "Shading"];
export function lookAlike(base: BodyParams, locks: Set<string>, seed: number, amt = 0.4): BodyParams {
  const rnd = rng(seed), V = clone(base);
  for (const s of CC_SLIDERS) {
    if (locks.has(s.sec) || s.k === "mode") continue;
    if (s.t === "r") { const span = s.b! - s.a!, v = Number(getVal(base, s.k)) + (rnd() * 2 - 1) * span * 0.25 * amt; setVal(V, s.k, fix(Math.min(s.b!, Math.max(s.a!, snap(s, v))))); }
    else if (s.t === "s" && s.k !== "hand.fingers" && s.k !== "hand.style" && rnd() < amt * 0.35) setVal(V, s.k, s.o![Math.floor(rnd() * s.o!.length)]);
    else if (s.t === "c" && s.k !== "skin" && s.k !== "style.ink" && rnd() < amt * 0.6) setVal(V, s.k, s.sw![Math.floor(rnd() * s.sw!.length)]);
  }
  V.name = base.name + " look-alike";
  return V;
}

/** face settings from a file: plain values only (nothing that could be markup in the drawing) */
export function cleanFace(v: unknown): Record<string, unknown> {
  const ok = (q: unknown, d: number): unknown => typeof q === "number" ? (isFinite(q) ? q : undefined) : typeof q === "boolean" || q === null ? q : typeof q === "string" ? (/^[\w #.,%()+\-]*$/.test(q) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]*$/.test(q) ? q : undefined)
    : d > 6 ? undefined : Array.isArray(q) ? q.map((x) => ok(x, d + 1) ?? null) : q && typeof q === "object" ? Object.fromEntries(Object.entries(q).filter(([k]) => /^[\w :.\-]+$/.test(k) && k !== "__proto__").map(([k, x]) => [k, ok(x, d + 1)]).filter(([, x]) => x !== undefined)) : undefined;
  return ok(v, 0) as Record<string, unknown>;
}
/** 💾 Save: the body as JSON (only slider values); 📂 Open: merged onto its preset, unknown keys dropped, bad numbers refused */
export function saveBody(P: BodyParams): string { return JSON.stringify({ tooner: "body", v: 2, body: P }, null, 1); }
export function loadBody(text: string): BodyParams {
  const j = JSON.parse(text), b = (j && j.body) || j;
  if (!b || typeof b !== "object") throw new Error("Not a body file");
  const preset: PresetId = b.preset in PRESETS ? b.preset : "tvflat", P = clone(PRESETS[preset]);
  // a body saved before C4 (v1, no clothes details) keeps its plain look: details start plain, not the preset's
  if (!(Number(j?.v) >= 2) && !(b.top && typeof b.top === "object" && "kind" in b.top)) { Object.assign(P.top, TOP0); Object.assign(P.bottom, BOTTOM0); }
  if (typeof b.name === "string") P.name = b.name.slice(0, 80);
  if (b.mode === "shape" || b.mode === "anat") P.mode = b.mode;
  // every value the preset has (sliders and the body's other numbers), taken only when it is the right kind
  const walk = (dst: Record<string, unknown>, src: Record<string, unknown>, path: string) => {
    for (const key of Object.keys(dst)) {
      const k = path + key, d = dst[key], v = src[key], s = CC_BY[k];
      if (v === undefined || k === "mode" || k === "preset" || k === "name") continue;
      if (Array.isArray(d)) { if (Array.isArray(v) && v.length === d.length && v.every((x) => typeof x === "number" && isFinite(x))) dst[key] = [...v]; }
      else if (d && typeof d === "object") { if (v && typeof v === "object") walk(d as Record<string, unknown>, v as Record<string, unknown>, k + "."); }
      else if (typeof d === "number") { if (typeof v === "number" && isFinite(v) && (k !== "hand.fingers" || v === 3 || v === 4 || v === 5)) dst[key] = v; }
      else if (typeof d === "string" && typeof v === "string") {
        if (s?.t === "s" ? s.o!.includes(v) : s?.t === "c" || /col|ink|skin/i.test(key) ? /^#[0-9a-f]{3,8}$/i.test(v) : false) dst[key] = v;
      }
    }
  };
  walk(P as unknown as Record<string, unknown>, { ...b, face: undefined }, "");
  if (["flat", "cel", "rim"].includes(b.style?.shade)) P.style.shade = b.style.shade;
  { const e = cleanEdits(b.edits), h = cleanSheet(b.sheets?.hand, "hand"), f = cleanSheet(b.sheets?.foot, "foot"); if (e) P.edits = e; if (h || f) P.sheets = { ...(h ? { hand: h } : {}), ...(f ? { foot: f } : {}) }; }
  if (b.face && typeof b.face === "object") P.face = cleanFace(b.face);      // a body saved before faces keeps its preset's face
  return P;
}

/** start bodies: the 3 presets + variants (slider values only; C4: Vee and Lena wear their dresses, Dad a collar shirt, Ray a belt...) */
export const START_BODIES: { n: string; p: BodyParams }[] = [
  { n: "Big Mo", p: PRESETS.retro },
  { n: "Aunt Vee", p: makeBody("retro", { name: "Aunt Vee", heads: 3.6, skin: "#f4c6a8", head: { shape: "egg", w: 0.8, df: 0.95 }, shape: { type: "pear", W: 62, d: 0.8, belly: 0.05, drop: 0 }, legF: 0.3,
    arm: { len: 0.95, w: [8, 7, 6.5, 6, 5.5], spread: 6, elbow: 30 }, leg: { w: [8, 7, 7, 6.5, 6], gap: 0.4 }, hand: { fingers: 4, size: 0.42 },
    top: { col: "#2f7d5b", sleeve: 1, hem: 1, kind: "tee", neck: "scoop", pattern: "plain" }, bottom: { type: "dress", col: "#2f7d5b", len: 0.55, flare: 0.15, belt: "off" }, shoe: { L: 0.42, w: 0.08, h: 8, sole: 2, col: "#245a43", soleCol: "#245a43" } }) },
  { n: "Pip", p: makeBody("retro", { name: "Pip", heads: 2.4, H: 170, head: { shape: "round", w: 1, df: 0.95 }, skin: "#f6c9a5", shape: { type: "bean", W: 44, d: 0.85, belly: 0.1, drop: 0 }, legF: 0.18,
    arm: { len: 1, w: [7, 6.5, 6, 6, 5.5], spread: 14 }, leg: { w: [8, 8, 7.5, 7, 7], gap: 0.4 }, hand: { fingers: 4, size: 0.3 }, top: { col: "#2f8a5c", sleeve: 0.3, hem: 0.8, kind: "tee", neck: "crew", pattern: "plain" }, bottom: { type: "pants", col: "#2f8a5c", len: 0.6, belt: "off" },
    shoe: { L: 0.42, w: 0.1, h: 8, sole: 2.5, col: "#2a2326", soleCol: "#2a2326" } }) },
  { n: "Slim Sid", p: makeBody("retro", { name: "Slim Sid", heads: 4.2, head: { shape: "long", w: 0.72, df: 1 }, skin: "#e7b08c", shape: { type: "vshape", W: 46, d: 0.7, belly: 0, drop: 0.02 }, legF: 0.4,
    arm: { len: 1.05, w: [8, 7, 6.5, 6, 5.5], spread: 6, elbow: 20 }, leg: { w: [9, 8, 7, 7, 6.5], gap: 0.4 }, hand: { fingers: 4, size: 0.42 },
    top: { col: "#2b4f8a", sleeve: 1, hem: 0.85, kind: "tee", neck: "v", pattern: "plain" }, bottom: { type: "pants", col: "#2b4f8a", len: 1, belt: "off" }, shoe: { L: 0.45, w: 0.08, h: 8, sole: 3, col: "#f3f0e6", soleCol: "#c9c4b8" } }) },
  { n: "Nico", p: PRESETS.tvflat },
  { n: "Dad", p: makeBody("tvflat", { name: "Dad", heads: 5.6, H: 340, head: { shape: "long", w: 0.8, df: 0.95 }, anat: { sh: 40, ch: 36, wa: 31, hp: 31, chD: 0.55, beD: 0.55, buD: 0.55 }, legF: 0.47, neck: { len: 0.1, w: 0.18 },
    arm: { len: 1.15, w: [10, 9.5, 9, 8.5, 8], spread: 5 }, leg: { w: [13, 12, 11.5, 11.5, 11], gap: 0.5 }, hand: { fingers: 4, size: 0.42 },
    top: { col: "#3e8ea8", sleeve: 0.55, hem: 0.8, kind: "shirt", neck: "collar", pattern: "plain", cuff: "on", acc: "#5aa9c2" }, bottom: { type: "pants", col: "#efe8d6", len: 0.9, acc: "#e2d9c2" }, shoe: { L: 0.5, w: 0.1, h: 12, sole: 4, col: "#7a4a2c", soleCol: "#5a3520", kind: "plain" } }) },
  { n: "Mom", p: makeBody("tvflat", { name: "Mom", heads: 4.8, H: 315, head: { shape: "round", w: 0.85, df: 0.95 }, anat: { sh: 30, ch: 29, wa: 22, hp: 30, chD: 0.6, beD: 0.45, buD: 0.65 }, legF: 0.5, neck: { len: 0.14, w: 0.15 },
    arm: { len: 1.1, w: [8.5, 8, 7.5, 7, 6.5], spread: 8 }, leg: { w: [11, 10, 9, 9, 8], gap: 0.45, spread: 5 }, hand: { fingers: 4, size: 0.36 },
    top: { col: "#f7f4ee", sleeve: 1, hem: 0.42, neck: "v", pattern: "plain" }, bottom: { type: "pants", col: "#7d9ad6", len: 0.8, cuff: "off" }, shoe: { L: 0.42, w: 0.08, h: 9, sole: 3, col: "#8a5a8f", soleCol: "#6a3f70", kind: "plain" } }) },
  { n: "Tess", p: makeBody("tvflat", { name: "Tess", heads: 3, H: 220, anat: { sh: 24, ch: 23, wa: 22, hp: 23, chD: 0.55, beD: 0.5, buD: 0.55 }, legF: 0.34, arm: { len: 1.1, w: [8, 7.5, 7, 7, 6.5], spread: 9 },
    leg: { w: [9, 9, 8.5, 8.5, 8], gap: 0.5, spread: 3 }, hand: { fingers: 4, size: 0.25 }, top: { col: "#2d6f8e", sleeve: 0.9, hem: 0.85, pattern: "plain" }, bottom: { type: "shorts", col: "#2a2a33", len: 0.4, cuff: "off" },
    shoe: { L: 0.42, w: 0.1, h: 16, sole: 5, col: "#26232b", soleCol: "#55505c", top: 1.7 } }) },
  { n: "Theo", p: PRESETS.stylised },
  { n: "Lena", p: makeBody("stylised", { name: "Lena", heads: 6.4, H: 315, skin: "#d99a74", head: { shape: "egg", w: 0.78, df: 0.98, chin: 0.3 }, neck: { len: 0.32, w: 0.22 },
    anat: { sh: 40, ch: 38, wa: 26, hp: 38, chD: 0.66, beD: 0.48, buD: 0.7 }, legF: 0.52, arm: { len: 1.1, w: [12, 10.5, 9, 8.5, 7], spread: 10 }, leg: { w: [19, 16, 10, 13, 7.5], gap: 0.42, spread: 3 }, hand: { fingers: 5, size: 0.52 },
    top: { col: "#c93a3a", sleeve: 0.22, hem: 1, neck: "v", cuff: "off" }, bottom: { type: "dress", col: "#c93a3a", len: 0.32, flare: 0.35 }, shoe: { L: 0.62, w: 0.1, h: 8, sole: 3, col: "#f2efe9", soleCol: "#d8d3ca", kind: "plain" } }) },
  { n: "Marco", p: makeBody("stylised", { name: "Marco", heads: 7, H: 345, skin: "#b9774f", head: { shape: "box", w: 0.8, n: 2.4, df: 0.98, chin: 0.4 }, neck: { len: 0.25, w: 0.4 },
    anat: { sh: 68, ch: 60, wa: 42, hp: 42, chD: 0.72, beD: 0.5, buD: 0.6 }, legF: 0.47, arm: { len: 1.08, w: [24, 20, 16, 15, 11], spread: 14 }, leg: { w: [27, 22, 16, 19, 11], gap: 0.5, spread: 6 }, hand: { fingers: 5, size: 0.62 },
    top: { col: "#e9e6df", sleeve: 0, hem: 0.78, neck: "scoop", cuff: "off" }, bottom: { type: "pants", col: "#5d6b45", len: 0.95 }, shoe: { L: 0.62, w: 0.14, h: 16, sole: 5, col: "#5a3a24", soleCol: "#3a2416", kind: "boot", top: 1.6 } }) },
  { n: "Ray", p: makeBody("stylised", { name: "Ray", heads: 6.2, H: 320, skin: "#efc19f", head: { shape: "pear", w: 0.74, df: 0.98 }, neck: { len: 0.2, w: 0.3 },
    anat: { sh: 44, ch: 44, wa: 46, hp: 42, chD: 0.62, beD: 0.85, buD: 0.55 }, legF: 0.44, arm: { len: 1.1, w: [15, 13, 11, 10, 8.5], spread: 12 }, leg: { w: [21, 18, 13, 14, 10], gap: 0.5, spread: 5 }, hand: { fingers: 5, size: 0.6 },
    top: { col: "#7a8f6a", sleeve: 1, hem: 0.82, neck: "v", cuff: "on", acc: "#6a7f5a" }, bottom: { type: "pants", col: "#7a6a5a", len: 0.98, belt: "on", acc: "#3a2a24" }, shoe: { L: 0.62, w: 0.13, h: 11, sole: 4, col: "#3a2a24", soleCol: "#2a1e1a", kind: "plain" } }) },
];
