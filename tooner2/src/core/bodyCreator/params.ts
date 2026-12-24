// Character Creator (C1): body settings. A body is only numbers (slider values); a style preset is a full set of them.
// Body mode "shape" = one graphic body shape (style groups 1-3); "anat" = levels for shoulders, chest, waist, hips (groups 4-6).
export type ShapeType = "ball" | "pear" | "box" | "bean" | "vshape";
export type HeadShape = "round" | "box" | "egg" | "long" | "pear" | "bean";
export interface BodyParams {
  preset: PresetId; name: string; mode: "shape" | "anat";
  H: number; heads: number; legF: number;                                   // height, heads tall, crotch height as a part of H
  head: { shape: HeadShape; w: number; n: number; df: number; db: number; chin: number };
  neck: { len: number; w: number };                                         // in head heights
  shape: { type: ShapeType; W: number; d: number; belly: number; drop: number; n: number };
  anat: { sh: number; ch: number; wa: number; hp: number; chD: number; beD: number; buD: number };
  arm: { len: number; w: number[]; spread: number; elbow: number };        // w: shoulder, upper, elbow, fore, wrist
  leg: { w: number[]; gap: number; spread: number; knee: number };         // w: hip, thigh, knee, calf, ankle
  hand: HandParams;
  shoe: { L: number; w: number; h: number; sole: number; top: number; col: string; soleCol: string; kind: ShoeKind };
  top: TopParams; bottom: BottomParams;
  skin: string; style: { ow: number; ink: string; shade: ShadeKind; shadeK: number; light: number };      // shade (C7): flat / cel / cel + rim, how dark 0..1, the light's direction (deg, -90 = left)
  morph: { fat: number; muscle: number };                                   // body morph 0..100 (50 = as the sliders say): thin <-> heavy, slim <-> muscle
  edits?: import("./edits").BodyEdits;                                      // 360 Creator: hand edits per part and angle, over the sliders
  sheets?: { hand?: import("./sheets").BodySheet; foot?: import("./sheets").BodySheet };      // hands / feet from a sprite sheet
  face: Record<string, unknown>;                                            // C6: the Face Creator's settings that differ from its defaults (skin = the body's)
}
// H1 hands of any shape: fingers 3-5 (the thumb counts), size in head heights; the rest are multipliers (1 = the standard hand) or 0..1.
// style = the last Hand style picked (a set of the values below; the sliders then change them freely).
export type ShoeKind = "plain" | "sneaker" | "boot" | "sandal" | "bare" | "heel";
export type ShadeKind = "flat" | "cel" | "rim";
export type HandStyle = "cartoon" | "realistic" | "mitten" | "claw" | "toon3";
export interface HandParams {
  fingers: 3 | 4 | 5; size: number; style?: HandStyle;
  palmW: number; palmL: number; fingerL: number; fingerW: number; spread: number; split: number; thumb: number; tip: number; claw: number; curl: number; glove: OnOff; gloveCol: string;      // curl 0 open .. 1 fist
}
export const HAND0: Omit<HandParams, "fingers" | "size"> = { style: "cartoon", palmW: 1, palmL: 1, fingerL: 0.85, fingerW: 1, spread: 0, split: 0.35, thumb: 1, tip: 0, claw: 0, curl: 0, glove: "off", gloveCol: "#f7f4ee" };
/** Hand style: a starting set of hand values (fingers and size stay the body's own unless the style needs other fingers) */
export const HAND_STYLES: Record<HandStyle, Partial<HandParams>> = {
  cartoon: { ...HAND0, style: "cartoon", fingers: 4 },
  realistic: { style: "realistic", fingers: 5, palmW: 0.92, palmL: 1, fingerL: 1.1, fingerW: 0.9, spread: 0.05, split: 0.6, thumb: 1, tip: 0, claw: 0 },
  mitten: { style: "mitten", palmW: 1.1, palmL: 0.95, fingerL: 0.75, fingerW: 1.05, spread: 0, split: 0, thumb: 1.05, tip: 0, claw: 0 },
  claw: { style: "claw", fingers: 4, palmW: 1, palmL: 0.9, fingerL: 1.15, fingerW: 0.8, spread: 0.45, split: 1, thumb: 0.9, tip: 0.7, claw: 0.6 },
  toon3: { style: "toon3", fingers: 4, palmW: 1.15, palmL: 0.85, fingerL: 0.95, fingerW: 1.15, spread: 0.1, split: 0.8, thumb: 1.1, tip: 0, claw: 0 },
};
// C4 clothes. Top: kind (tee / shirt / jacket / hoodie), neckline, open front (inner shirt shows), pattern (stripes go round the body,
// v-stripes run down it, band = one chest band), cuffs. Bottom: pants / shorts / skirt / dress (skirt + dress flare out from the hips).
export type TopKind = "tee" | "shirt" | "jacket" | "hoodie";
export type Neckline = "crew" | "v" | "scoop" | "collar";
export type Pattern = "plain" | "stripes" | "vstripes" | "band";
export type OnOff = "off" | "on";
export interface TopParams {
  col: string; sleeve: number; hem: number;                                // sleeve 0..1 along the arm, hem 0..1 down the torso
  kind: TopKind; neck: Neckline; open: number; inner: string;               // open 0..1 = how wide the front is open (inner colour shows)
  pattern: Pattern; acc: string; patN: number; patW: number; cuff: OnOff;  // acc = pattern / cuff / collar colour; patW = stripe part of each repeat
}
export interface BottomParams {
  col: string; type: "pants" | "shorts" | "skirt" | "dress"; len: number;   // len 0..1 down the leg (skirt: crotch -> floor)
  loose: number;                                                            // how wide the trousers are (1 = close, 2.4 = shalwar)
  flare: number; pattern: Exclude<Pattern, "band"> | "hemband"; acc: string; patN: number; patW: number; belt: OnOff; cuff: OnOff;
}
export const TOP0: Omit<TopParams, "col" | "sleeve" | "hem"> = { kind: "tee", neck: "crew", open: 0, inner: "#f7f4ee", pattern: "plain", acc: "#f4e3b5", patN: 4, patW: 0.4, cuff: "off" };
export const BOTTOM0: Omit<BottomParams, "col" | "type" | "len"> = { loose: 1, flare: 0.3, pattern: "plain", acc: "#2a2326", patN: 4, patW: 0.4, belt: "off", cuff: "off" };
export const isSkirt = (P: BodyParams) => P.bottom.type === "skirt" || P.bottom.type === "dress";
export type PresetId = "retro" | "tvflat" | "stylised";
export const PRESET_NAMES: Record<PresetId, string> = { retro: "Retro shape-based", tvflat: "Modern TV flat", stylised: "Stylised teen / adult" };
// the start bodies' faces, made in the Face Creator (only the settings that differ from its defaults), after the approved mockup's heads
const flat = { shade: "none", detail: 0.1, outline: 2.2, lineVar: 0, lineCol: "black", irisStyle: "flat", eyeCol: "#1d1b22", lipFill: 0, lipLine: 0, lowerLine: 0, crease: 0, earStyle: "simple", lashes: 0 };
const cel = { shade: "cel", detail: 0.45, outline: 1.5, lineVar: 0.15, lineCol: "black", irisStyle: "ring", lipFill: 0.25, noseStyle: "simple", earStyle: "simple" };
export const FACES: Record<string, Record<string, unknown>> = {
  "Big Mo": { ...flat, gender: 0.9, age: 0.5, faceW: 1.2, jawSharp: 0.85, chinW: 0.55, hairStyle: "bald", noseStyle: "blob", noseTip: 2, noseW: 1.4, browThick: 2.2, browTilt: 0.35, browCol: "#2a2326", eyeOpen: 0.45, eyeSize: 0.95, stubble: 0.35, corners: -0.35, mouthW: 0.95 },
  "Aunt Vee": { ...flat, gender: -0.7, age: 0.5, faceW: 0.95, hairStyle: "curly", hairVol: 0.35, hairCol: "#b5482a", noseStyle: "button", eyeSize: 1.1, blush: 0.5, lipFill: 0.6, lipCol: "#b5402f", corners: -0.1 },
  Pip: { ...flat, age: 0.08, eyeType: "circle", eyeSize: 1.2, eyeOpen: 0.8, noseStyle: "dot", hairStyle: "short", hairCol: "#3a2a24", hat: "beanie", hatCol: "#2f8a5c", blush: 0.5, corners: 0.4 },
  "Slim Sid": { ...flat, gender: 0.8, age: 0.75, faceL: 1.15, faceW: 0.9, hairStyle: "quiff", hairCol: "#f0eee8", noseStyle: "simple", noseL: 1.3, stache: "chevron", beardStyle: "goatee", browThick: 1.2, eyeOpen: 0.5 },
  Nico: { ...flat, age: 0.18, eyeType: "circle", eyeSize: 1.2, eyeOpen: 0.8, irisS: 0.4, noseStyle: "button", hairStyle: "spiky", hairVol: 0.5, bangs: 0.35, hairCol: "#3a2a20", corners: 0.45, faceW: 1.12, jawSharp: 0, chinW: 0.5 },
  Dad: { ...flat, gender: 0.8, age: 0.5, eyeType: "circle", eyeSize: 1.15, irisS: 0.35, hairStyle: "side part", hairCol: "#7a6a5e", beardStyle: "full", beardLen: 0.3, stache: "natural", glasses: "round", noseStyle: "simple", corners: 0.2 },
  Mom: { ...flat, gender: -0.8, eyeType: "circle", eyeSize: 1.25, irisS: 0.38, hairStyle: "bob", bangs: 0.45, hairCol: "#1f1b24", noseStyle: "button", lipFill: 0.7, lipCol: "#c0483f", lashes: 0.4, corners: 0.35 },
  Tess: { ...flat, age: 0.12, gender: -0.5, eyeType: "circle", eyeSize: 1.4, irisS: 0.36, hairStyle: "bob", hairCol: "#7a3b22", hat: "beanie", hatCol: "#c8302c", noseStyle: "dot", blush: 0.45, corners: 0.4 },
  Theo: { ...cel, gender: 0.45, age: 0.28, hairStyle: "spiky", hairVol: 0.35, bangs: 0.6, hairCol: "#2a1c18", eyeCol: "#5a3a22", browThick: 1.2, jawSharp: 0.45, corners: 0.1 },
  Lena: { ...cel, gender: -0.8, age: 0.3, hairStyle: "long", bangs: 0.3, hairPart: 0.5, hairCol: "#4a2418", eyeCol: "#5f7f3a", lashes: 0.6, lipFill: 0.8, lipCol: "#a8453f", corners: 0.2, chinW: 0.18 },
  Marco: { ...cel, gender: 1, age: 0.4, hairStyle: "buzz", hairCol: "#15110f", beardStyle: "short boxed", beardLen: 0.35, stache: "natural", browThick: 1.7, browTilt: 0.35, jawSharp: 0.8, chinW: 0.45, faceW: 1.05, eyeCol: "#3b2416", noseW: 1.2 },
  Ray: { ...cel, gender: 0.7, age: 0.8, hairStyle: "bald", browCol: "#b9b2a6", browThick: 1.3, noseStyle: "simple", noseTip: 1.4, bags: 0.5, corners: 0.15, earSize: 1.15 },
};
const base = {
  head: { shape: "round" as HeadShape, w: 0.9, n: 2, df: 0.95, db: 1, chin: 0 }, neck: { len: 0.12, w: 0.16 },
  shape: { type: "ball" as ShapeType, W: 60, d: 0.75, belly: 0, drop: 0, n: 2.2 }, anat: { sh: 34, ch: 31, wa: 27, hp: 29, chD: 0.55, beD: 0.5, buD: 0.58 },
};
export const PRESETS: Record<PresetId, BodyParams> = {
  retro: { ...base, preset: "retro", name: "Big Mo", mode: "shape", H: 300, heads: 3.2, legF: 0.16, skin: "#f2b48c",
    head: { ...base.head, shape: "box", w: 1.02, n: 2.6, df: 0.92 }, neck: { len: 0.02, w: 0.4 },
    shape: { type: "ball", W: 98, d: 0.78, belly: 0.22, drop: 0.06, n: 2.2 },
    arm: { len: 1.02, w: [11, 10, 9, 8.5, 8], spread: 16, elbow: 24 }, leg: { w: [12, 11, 10, 10, 9], gap: 0.32, spread: 2, knee: 0 },
    hand: { ...HAND0, fingers: 4, size: 0.5 }, shoe: { L: 0.48, w: 0.11, h: 11, sole: 3, top: 1, col: "#2a2326", soleCol: "#2a2326", kind: "plain" },
    top: { ...TOP0, col: "#c8302c", sleeve: 0.36, hem: 0.82, kind: "shirt", neck: "collar", pattern: "vstripes", acc: "#f4e3b5", patN: 8, patW: 0.25 },
    bottom: { ...BOTTOM0, col: "#6e6a3a", type: "pants", len: 0.95, belt: "on", acc: "#2a2326" }, style: { ow: 3.2, ink: "#1d1b22", shade: "flat", shadeK: 0.5, light: -55 }, morph: { fat: 50, muscle: 50 }, face: FACES["Big Mo"] },
  tvflat: { ...base, preset: "tvflat", name: "Nico", mode: "anat", H: 300, heads: 3.5, legF: 0.37, skin: "#e9b48e",
    head: { ...base.head, shape: "round", w: 0.92 }, neck: { len: 0.12, w: 0.16 }, anat: { sh: 34, ch: 31, wa: 27, hp: 29, chD: 0.55, beD: 0.5, buD: 0.58 },
    arm: { len: 1.12, w: [10, 9.5, 9, 8.5, 8], spread: 7, elbow: 16 }, leg: { w: [12, 11.5, 11, 11, 10], gap: 0.5, spread: 4, knee: 2 },
    hand: { ...HAND0, fingers: 4, size: 0.3 }, shoe: { L: 0.42, w: 0.1, h: 14, sole: 5, top: 1, col: "#f4f2ec", soleCol: "#d9d4c8", kind: "sneaker" },
    top: { ...TOP0, col: "#3fae8f", sleeve: 0.32, hem: 0.74, pattern: "band", acc: "#f2efe4" },
    bottom: { ...BOTTOM0, col: "#41608f", type: "pants", len: 0.86, cuff: "on", acc: "#6a88b5" }, style: { ow: 1.8, ink: "#1d1b22", shade: "flat", shadeK: 0.5, light: -55 }, morph: { fat: 50, muscle: 50 }, face: FACES.Nico },
  stylised: { ...base, preset: "stylised", name: "Theo", mode: "anat", H: 330, heads: 6.6, legF: 0.49, skin: "#e5a683",
    head: { ...base.head, shape: "egg", w: 0.76, df: 0.98, chin: 0.4 }, neck: { len: 0.3, w: 0.27 }, anat: { sh: 52, ch: 45, wa: 35, hp: 37, chD: 0.62, beD: 0.52, buD: 0.62 },
    arm: { len: 1.12, w: [17, 14.5, 11.5, 11, 8.5], spread: 8, elbow: 16 }, leg: { w: [23, 19, 13, 15.5, 9], gap: 0.5, spread: 7, knee: 3 },
    hand: { ...HAND0, ...HAND_STYLES.realistic, fingers: 5, size: 0.6 }, shoe: { L: 0.78, w: 0.15, h: 15, sole: 5, top: 1.9, col: "#f6f4f0", soleCol: "#d8d3ca", kind: "sneaker" },
    top: { ...TOP0, col: "#b8302e", sleeve: 0.6, hem: 0.8, neck: "v", cuff: "on", acc: "#a32826" },
    bottom: { ...BOTTOM0, col: "#242226", type: "shorts", len: 0.44 }, style: { ow: 2, ink: "#241a24", shade: "rim", shadeK: 0.5, light: -55 }, morph: { fat: 50, muscle: 50 }, face: FACES.Theo },
};
type Deep<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : Deep<T[K]>) : T[K] };
/** a body from a preset plus changed values (nested objects are merged, arrays replaced) */
export function makeBody(preset: PresetId, over: Deep<BodyParams> = {}): BodyParams {
  const P = structuredClone(PRESETS[preset]) as unknown as Record<string, unknown>;
  if (typeof over.name === "string" && FACES[over.name]) P.face = structuredClone(FACES[over.name]);
  for (const [k, v] of Object.entries(over)) P[k] = v && typeof v === "object" && !Array.isArray(v) ? { ...(P[k] as object), ...v } : v;
  return P as unknown as BodyParams;
}
/** the 5 drawn key views; the other side is a mirror */
export const KEY_VIEWS = [0, 45, 90, 135, 180] as const;
export function viewOf(angle: number): { view: number; flip: boolean } {
  const a = ((Math.round(angle) % 360) + 360) % 360;
  return a <= 180 ? { view: a, flip: false } : { view: 360 - a, flip: true };
}
