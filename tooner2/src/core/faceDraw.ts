// 🙂 Drawn expressions (owner 2026-12-31: "make it exactly like Cartoon Animator"): an expression used to pull the drawn eye and mouth about
// like rubber: an open mouth was a stretched line without teeth, a blink a squashed iris. Now the Face Creator draws the character's own face
// again for every expression and every lip shape: lids that close, mouths that open on teeth and tongue, brows that bend. The drawings have the
// same points in the same order, so the face moves softly from one to the next (Cartoon Animator's Smooth Mode).
import type { FaceParams } from "./faceCreator/index";
import type { Geom, Id, Paint, Scene, SceneNode, ShapeNode } from "./types";
import type { FaceFx, FFeat, OwnExp } from "./faceSetup";
import { faceToLayers } from "./faceCreator/toScene";
import { drawHook } from "./faceDrawHook";
type N = (P: Record<string, number>) => Record<string, number | string>;
const hi = (v: number, a: number) => Math.max(v, a);
const round = (P: FaceParams) => ["circle", "round corners", "black dot"].includes(String(P.eyeType ?? "lid curves"));
/** the settings an expression draws the eye with (P = the character's own) */
export const EYE_P: Record<string, N> = {
  Blink: () => ({ shut: 1 }), "Half Close": () => ({ shut: 0.5 }), Squint: (P) => ({ shut: 0.34, low: 0.3, eyeW: P.eyeW * 1.02 }),
  Wide: (P) => ({ eyeOpen: P.eyeOpen * 1.35, eyeSize: P.eyeSize * 1.06, irisS: P.irisS * 0.86 }), Happy: () => ({ low: 0.62, lowCur: 1, shut: 0.06 }),
  Sad: (P) => ({ shut: 0.24, ang: 0.8, eyeTilt: P.eyeTilt - 0.35 }), Angry: (P) => ({ shut: 0.3, ang: -0.9, eyeTilt: P.eyeTilt + 0.2, low: 0.08 }),
  Surprise: (P) => ({ eyeOpen: P.eyeOpen * 1.55, eyeSize: P.eyeSize * 1.1, irisS: P.irisS * 0.74 }), Sleepy: () => ({ shut: 0.62 }),
  "Look Up": (P) => ({ eyeOpen: P.eyeOpen * 1.08, irisY: -0.8 }), "Look Down": () => ({ shut: 0.32, irisY: 0.8 }), Disgust: () => ({ shut: 0.3, low: 0.34, ang: -0.3 }),
  "Closed Happy": () => ({ shut: 1, arc: 1 }), Cry: (P) => ({ shut: 0.4, ang: 0.9, eyeTilt: P.eyeTilt - 0.4, low: 0.15 }), Shocked: (P) => ({ eyeOpen: P.eyeOpen * 1.75, eyeSize: P.eyeSize * 1.16, irisS: P.irisS * 0.5 }),
  // (another pupil: it changes at half strength)
  Heart: (P) => ({ eyeOpen: P.eyeOpen * 1.3, eyeSize: P.eyeSize * 1.06, irisS: 0.8, pupil: 1.5, pupilShape: "heart", pupilCol: "#e0304a", eyeCol: "#ffd3da" }), Star: (P) => ({ eyeOpen: P.eyeOpen * 1.3, eyeSize: P.eyeSize * 1.06, irisS: 0.85, pupil: 0.85, fxPupil: 1, pupilShape: "star", pupilCol: "#ffc928", eyeCol: "#fff3c4" }), Dizzy: (P) => ({ eyeOpen: P.eyeOpen * 1.2, irisS: 0.85, pupil: 0.8, fxPupil: 1, pupilShape: "cross", eyeCol: String(P.sclera ?? "#fbf8f4") }),
};
/** where the eye looks, how big its iris is; o = +1 for the eye on the right of the picture (out is to its right) */
export const IRIS_P: Record<string, (P: Record<string, number>, o: number) => Record<string, number>> = { "Look Left": (P, o) => ({ irisX: P.irisX - 0.9 * o }), "Look Right": (P, o) => ({ irisX: P.irisX + 0.9 * o }), "Look Up": (P) => ({ irisY: P.irisY - 0.85 }), "Look Down": (P) => ({ irisY: P.irisY + 0.85 }), Small: (P) => ({ irisS: P.irisS * 0.7 }), Big: (P) => ({ irisS: Math.min(0.95, P.irisS * 1.3) }) };
export const BROW_P: Record<string, N> = {
  Raise: (P) => ({ browY: P.browY + 0.95, browArch: hi(P.browArch, 0.5) }), Drop: (P) => ({ browY: P.browY - 0.55, browArch: P.browArch * 0.7 }), "Inner Up": (P) => ({ browTilt: P.browTilt - 1.3, browY: P.browY + 0.25 }),
  "Outer Up": (P) => ({ browTilt: P.browTilt + 0.5, browY: P.browY + 0.2 }), Squeeze: (P) => ({ browGap: P.browGap - 0.3, browY: P.browY - 0.15 }), Angry: (P) => ({ browTilt: P.browTilt + 1.45, browY: P.browY - 0.4, browGap: P.browGap - 0.16 }), Sad: (P) => ({ browTilt: P.browTilt - 1.6, browY: P.browY + 0.25, browArch: P.browArch * 0.6 }),
};
/** open = how far the mouth is open; the rest as in the Face Creator */
export const MOUTH_P: Record<string, N> = {
  Open: (P) => ({ open: 1.2, corners: P.corners, openRound: 0.45, mouthW: P.mouthW * 0.95 }), Smile: (P) => ({ corners: 1.25, mouthW: P.mouthW * 1.16 }), "Smile Open": (P) => ({ open: 1.1, corners: 0.95, openRound: 0, mouthW: P.mouthW * 1.2, lowerTeeth: 0 }),
  Frown: (P) => ({ corners: -1.35, mouthW: P.mouthW * 0.98 }), Sad: (P) => ({ corners: -1.05, mouthW: P.mouthW * 0.82 }), Pucker: (P) => ({ mouthW: P.mouthW * 0.5, lipUp: hi(P.lipUp * 1.35, 0.5), lipLow: hi(P.lipLow * 1.35, 0.5) }), Wide: (P) => ({ mouthW: P.mouthW * 1.32 }), Narrow: (P) => ({ mouthW: P.mouthW * 0.66 }),
  "Sneer L": (P) => ({ mouthAsym: -1, corners: hi(P.corners, 0.35) }), "Sneer R": (P) => ({ mouthAsym: 1, corners: hi(P.corners, 0.35) }), Surprise: (P) => ({ open: 1.5, openRound: 1, corners: 0, mouthW: P.mouthW * 0.62 }),
  AEI: (P) => ({ open: 1.15, openRound: 0.25, mouthW: P.mouthW * 1.02 }), L: (P) => ({ open: 0.7, openRound: 0.25, mouthW: P.mouthW * 0.9, tongueUp: 0.8 }), QW: (P) => ({ open: 0.3, openRound: 1, mouthW: P.mouthW * 0.42 }), TH: (P) => ({ open: 0.3, openRound: 0.1, mouthW: P.mouthW * 0.92, tongueUp: 0.5 }), N: (P) => ({ open: 0.26, openRound: 0.1, mouthW: P.mouthW * 0.9 }),
  CDGKNRSTXYZ: (P) => ({ open: 0.42, openRound: 0, mouthW: P.mouthW * 1.02, lowerTeeth: 0.8 }), BMP: (P) => ({ mouthW: P.mouthW * 0.92, lipUp: P.lipUp * 0.7, lipLow: P.lipLow * 0.7 }), FV: (P) => ({ open: 0.16, openRound: 0, mouthW: P.mouthW * 0.92, teethH: 0.9, lowerTeeth: 0 }), EE: (P) => ({ open: 0.34, openRound: 0, corners: hi(P.corners, 0.5), mouthW: P.mouthW * 1.2, lowerTeeth: 0.6 }),
  O: (P) => ({ open: 1, openRound: 1, corners: 0, mouthW: P.mouthW * 0.55 }), U: (P) => ({ open: 0.4, openRound: 1, corners: 0, mouthW: P.mouthW * 0.38 }), CHJSH: (P) => ({ open: 0.5, openRound: 0.55, mouthW: P.mouthW * 0.68, lowerTeeth: 0.9 }),
};
export const NOSE_P: Record<string, N> = { Wrinkle: (P) => ({ noseUp: P.noseUp + 0.4, noseL: P.noseL * 0.93, nostril: hi(P.nostril, 0.7) }), Flare: (P) => ({ nostril: 1, noseW: P.noseW * 1.15 }), Up: (P) => ({ noseUp: P.noseUp + 0.6 }), Down: (P) => ({ noseUp: P.noseUp - 0.6 }) };
export const OPEN0 = 0.07;      // the least open mouth: looks closed, has all the inner parts
const COV0 = 0.0125, openP = (P: FaceParams): FaceParams => ({ ...P, mouthOpen: OPEN0, lowerTeeth: hi(Number(P.lowerTeeth ?? 0.4), 0.06) });      // (the lower teeth are always there, however small: every drawing has the same parts)
/** the settings the parts on the canvas are drawn with: round eyes carry their (hidden) lids from the start */
export const drawnP = (P: FaceParams): FaceParams => (round(P) ? { ...P, lidCovT: hi(Number(P.lidCovT ?? 0), COV0), lidCovB: hi(Number(P.lidCovB ?? 0), COV0) } : P);
/** how a lid closes depends on the kind of eye: shut 0..1, low = the lower lid up, ang = the lid's slope (+ = sad), arc = closed as a smile */
function lids(P: FaceParams, q: Record<string, number>, out: FaceParams): FaceParams {
  const { shut = 0, low = 0, lowCur = 0.5, ang = 0, arc = 0, ...r } = q; Object.assign(out, r);
  if (round(P)) { Object.assign(out, { lidCovT: hi(Number(P.lidCovT), arc ? 0.02 : shut >= 1 ? 0.6 : shut * 0.82), lidAngT: ang * 0.8, lidCurT: shut >= 1 ? 0 : 0.2, lidCovB: hi(Number(P.lidCovB), arc ? 0.86 : shut >= 1 ? 0.4 : low), lidCurB: shut >= 1 && !arc ? 0 : arc || lowCur, ...(shut >= 1 || arc ? { irisSY: 0.04, pupilSY: 0.04 } : {}) }); }
  else if (arc) Object.assign(out, { eyeOpen: Number(P.eyeOpen) * 0.6, loH: -0.95 });      // closed and smiling: an arch
  else if (shut >= 1) Object.assign(out, { eyeOpen: Number(P.eyeOpen) * 0.04, upH: Number(P.upH ?? 1) * 0.1 });
  else Object.assign(out, { upH: Number(P.upH ?? 1) * (1 - 1.2 * shut), loH: Number(P.loH ?? 1) * (1 - 1.5 * low), innerY: Number(P.innerY ?? 0) - ang * 0.5 });      // the upper lid comes down, the lower one stays (a smile pushes it up)
  return out;
}
/** settings of the Expression editor that the face itself does not have: the lids, and where both eyes look */
export const LIDS = { xShut: 0, xLow: 0, xAng: 0, xArc: 0, xLook: 0 } as const;
/** settings with the editor's own sliders -> the engine's settings; side = the eye on the right of the picture (1) or on the left (-1) */
export function realP(P: FaceParams, side = 1): FaceParams {
  const { xShut, xLow, xAng, xArc, xLook, xEyes: _e, xBrows: _b, ...r } = P as Record<string, unknown>; void _e; void _b; const n = (v: unknown) => Number(v ?? 0), Q = (n(xLook) ? { ...r, irisX: Number(r.irisX ?? 0) + 0.9 * n(xLook) * side } : r) as unknown as FaceParams; if (!n(xShut) && !n(xLow) && !n(xAng) && !n(xArc)) return Q;
  return lids(Q, { shut: n(xShut), low: n(xLow), lowCur: 0.5 + 0.5 * n(xLow), ang: n(xAng), arc: n(xArc) > 0.5 && n(xShut) > 0.5 ? 1 : 0 }, { ...Q });
}
/** a face with an expression made by hand on it: the same change as on the face it was made on */
export function ownP(P: FaceParams, o: OwnExp): FaceParams {
  const out: Record<string, unknown> = { ...P }, mine = Object.entries(o.b).every(([k, v]) => typeof v !== "number" || Math.abs(v - Number((P as Record<string, unknown>)[k])) < 1e-6); for (const [k, v] of Object.entries(o.p)) { if (k === "ed" && !mine) continue;      /* (points moved by hand belong to the face they were moved on) */
    const b = o.b[k], me = (P as Record<string, unknown>)[k]; out[k] = typeof v === "number" && typeof b === "number" && typeof me === "number" ? me + (v - b) : v; } return out as unknown as FaceParams;
}
/** an expression's settings -> the engine's: how a lid closes depends on the kind of eye */
export function exprP(P: FaceParams, kind: "eye" | "brow" | "mouth" | "nose", name: string, openSet = false): FaceParams | null {
  const f = { eye: EYE_P, brow: BROW_P, mouth: MOUTH_P, nose: NOSE_P }[kind][name]; if (!f) return null; const q = f(P as never) as Record<string, number>, out: FaceParams = { ...P };
  if (kind === "eye") return lids(P, q, out);
  if (kind === "mouth") { const { open = 0, tongueUp: _t, ...r } = q; void _t; Object.assign(out, r, { mouthOpen: openSet ? hi(open, OPEN0) : open, ...(openSet ? { lowerTeeth: hi(Number(r.lowerTeeth ?? P.lowerTeeth ?? 0.4), 0.06) } : {}) }); return out; }
  return Object.assign(out, q);
}

// ---- the drawings ---------------------------------------------------------------------------------------------------------------
type Shapes = Map<Id, { d: string; fill: Paint | null; w: number; l: string }>;
interface Look { base: Shapes; at: Map<string, Shapes>; raw: Map<string, Shapes> }
const LOOKS = new WeakMap<object, Map<string, Look>>();
const shapesOf = (P: FaceParams, hid: Id, w: number): Shapes => { const o: Shapes = new Map(), L = faceToLayers(P, hid, w), walk = (id: Id, l: string) => { const n = L.nodes[id]; if (n?.kind === "group") n.children.forEach((c) => walk(c, l)); else if (n?.kind === "shape" && n.geom.type === "path") o.set(n.id, { d: n.geom.d, fill: n.fill, w: n.stroke?.width ?? 0, l }); }; for (const k of L.kids) walk(k, L.nodes[k].name); return o; };
/** a drawing with a part more or less (a nostril, a vein): the parts that are alike belong together, in order; the others stay as they are */
function paired(B: Shapes, T: Shapes, re: RegExp): Shapes {      // re = the layer(s) this expression draws
  const a = [...B.keys()].filter((k) => re.test(B.get(k)!.l)), b = [...T.keys()].filter((k) => re.test(T.get(k)!.l)); if (a.length === b.length) return a.every((k, i) => k === b[i]) ? T : new Map(a.map((k, i) => [k, T.get(b[i])!]));
  const out: Shapes = new Map(); let j = 0; for (const k of a) { const t = parts(B.get(k)!.d).t; for (let i = j; i < b.length; i++) if (parts(T.get(b[i])!.d).t === t) { out.set(k, T.get(b[i])!); j = i + 1; break; } } return out;
}
const lookOf = (P: FaceParams, hid: Id, w: number, open: boolean): Look => { let m = LOOKS.get(P); if (!m) LOOKS.set(P, (m = new Map())); const k = `${hid}|${w}|${open ? 1 : 0}`; let q = m.get(k); if (!q) m.set(k, (q = { base: shapesOf(open ? openP(P) : drawnP(P), hid, w), at: new Map(), raw: new Map() })); return q; };
const TAGS = new WeakMap<object, number>(); let tagN = 0; const tagOf = (o: object): number => { let n = TAGS.get(o); if (!n) TAGS.set(o, (n = ++tagN)); return n; };
/** the settings a part is drawn with for an expression made by hand (an open mouth has all its inner parts, however little it opens) */
function ownDraw(B: FaceParams, o: OwnExp, kind: string, open: boolean, side: number): FaceParams { const X = realP(ownP(B, o), side); return kind === "mouth" && open ? { ...X, mouthOpen: hi(Number(X.mouthOpen ?? 0), OPEN0), lowerTeeth: hi(Number(X.lowerTeeth ?? 0.4), 0.06) } : X; }
const kindOf = (f: FFeat) => (f === "nose" || f === "mouth" ? f : (f.slice(0, -1) as "eye" | "brow" | "iris"));
function drawing(P: FaceParams, hid: Id, w: number, L: Look, f: FFeat, e: string, open: boolean, own?: OwnExp): Shapes | null {
  const kind = kindOf(f), tag = own ? `${e}#${tagOf(own)}` : e, key = `${f}.${tag}`; let q = L.at.get(key); if (q) return q; const B = drawnP(P);
  const X = own ? ownDraw(B, own, kind, open, f.endsWith("L") ? -1 : 1) : kind === "iris" ? (IRIS_P[e] ? { ...B, ...IRIS_P[e](B as never, f === "irisR" ? 1 : -1) } : null) : exprP(B, kind, e, open); if (!X) return null; const rk = own ? `own${kind === "mouth" ? (open ? "o" : "m") : f.slice(-1)}.${tag}` : kind === "iris" ? key : `${kind}.${e}`; let raw = L.raw.get(rk); if (!raw) L.raw.set(rk, (raw = shapesOf(X as FaceParams, hid, w))); L.at.set(key, (q = paired(L.base, raw, kind === "mouth" ? /^Mouth$/ : kind === "brow" ? (f.endsWith("L") ? /^Brow L$/ : /^Brow R$/) : kind === "nose" ? /^Nose$/ : f.endsWith("L") ? /^Eye L$/ : /^Eye R$/))); return q;
}
/** the features that look different with this expression */
export function featDiff(P: FaceParams, o: OwnExp): FFeat[] {
  const B = drawnP(P), a = shapesOf(B, "d", 100), D = (["L", "R"] as const).map((sd) => shapesOf(realP(ownP(B, o), sd === "L" ? -1 : 1), "d", 100)), at = (S: Shapes, re: RegExp) => JSON.stringify([...S.values()].filter((q) => re.test(q.l)).map((q) => [q.d, q.fill, q.w])), out: FFeat[] = [];
  for (const [f, re, i] of [["browL", /^Brow L$/, 0], ["browR", /^Brow R$/, 1], ["eyeL", /^Eye L$/, 0], ["eyeR", /^Eye R$/, 1], ["nose", /^Nose$/, 0], ["mouth", /^Mouth$/, 0]] as [FFeat, RegExp, number][]) if (at(a, re) !== at(D[i], re)) out.push(f); return out;
}
/** ready expressions, each with its strength, as the settings of one face (to go on from there in the editor) */
export function templateP(P: FaceParams, L: { f: FFeat; e: string; w: number }[]): FaceParams {
  const B = P as unknown as Record<string, number>, out: Record<string, unknown> = { ...P }, side: Record<string, Set<string>> = { eye: new Set(), brow: new Set() }, add = (q: Record<string, number | string>, w: number) => { for (const [k0, v] of Object.entries(q)) { const k = ({ shut: "xShut", low: "xLow", ang: "xAng", arc: "xArc", open: "mouthOpen" } as Record<string, string>)[k0] ?? k0; if (k === "lowCur" || k === "tongueUp") continue; if (typeof v === "number") { const b = typeof B[k] === "number" ? B[k] : 0; out[k] = Number(out[k] ?? b) + (v - b) * w; } else if (w >= 0.5) out[k] = v; } };
  for (const { f, e, w } of L) { const kind = kindOf(f); if (kind === "eye" || kind === "brow") side[kind].add(f.slice(-1)); if (f.endsWith("R") && L.some((q) => q.e === e && q.f === f.slice(0, -1) + "L")) continue;
    if (kind === "iris") { if (e === "Look Left" || e === "Look Right") out.xLook = Number(out.xLook ?? 0) + (e === "Look Left" ? -w : w); else add(IRIS_P[e]?.(B, 1) ?? {}, w); } else add(({ eye: EYE_P, brow: BROW_P, mouth: MOUTH_P, nose: NOSE_P }[kind as "eye"])[e]?.(B) ?? {}, w); }
  for (const [k, key] of [["eye", "xEyes"], ["brow", "xBrows"]] as const) if (side[k].size === 1) out[key] = side[k].has("L") ? "left" : "right"; return out as unknown as FaceParams;
}
export const openId = (hid: Id) => hid + "o";
const alwaysOpen = (P: FaceParams) => Number(P.mouthOpen ?? 0) > 0.02;
/** The mouth on the canvas: its drawing at rest (Neutral) and the same mouth with everything inside it (Open, hidden until it opens) */
export function withOpenMouth(s: Scene, hid: Id, P: FaceParams, w: number): Scene {
  const H = s.nodes[hid]; if (H?.kind !== "group" || alwaysOpen(P)) return s; const m = H.children.find((c) => s.nodes[c]?.name === "Mouth"), M = m ? s.nodes[m] : undefined; if (!m || M?.kind !== "group" || M.children.some((c) => s.nodes[c]?.name === "Open")) return s;
  const L = faceToLayers(openP(P), openId(hid), w), om = L.kids.find((c) => L.nodes[c].name === "Mouth"); if (!om) return s;
  const nodes = { ...s.nodes }, take = (id: Id) => { const n = L.nodes[id]; nodes[id] = n; if (n.kind === "group") n.children.forEach(take); }; take(om);
  const g = (id: Id, name: string, children: Id[], visible: boolean): SceneNode => ({ id, kind: "group", name, parent: m, visible, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children } as SceneNode), a = m + "_rest"; nodes[a] = g(a, "Neutral", M.children, true); for (const c of M.children) nodes[c] = { ...nodes[c], parent: a };
  nodes[om] = { ...nodes[om], name: "Open", parent: m, visible: false }; nodes[m] = { ...M, children: [a, om] }; return { ...s, nodes };
}
/** round eyes: the lids that were added are not shown until something moves them (at rest the face is exactly as you drew it) */
export function markLids(s: Scene, hid: Id, P: FaceParams, w: number): Scene {
  if (drawnP(P) === P) return s; const D = shapesOf(drawnP(P), hid, w), T = shapesOf(P, hid, w), own = new Set([...T.values()].map((q) => q.d));
  const nodes = { ...s.nodes }; for (const [k, q] of D) if (/^Eye [LR]$/.test(q.l) && !own.has(q.d) && nodes[k] && !(nodes[k].extra as { isMask?: boolean } | undefined)?.isMask) nodes[k] = { ...nodes[k], visible: false, extra: { ...(nodes[k].extra as object), lid: 1 } } as SceneNode; return { ...s, nodes };
}
/** the face on this head can be drawn again (its settings are kept with it) */
export const drawnHead = (n: SceneNode | undefined): FaceParams | null => { const x = n?.extra as { faceCreator?: FaceParams; fcW?: number; fcWhat?: string } | undefined; return x?.faceCreator && x.fcW && x.fcWhat !== "features" ? x.faceCreator : null; };

// ---- one frame --------------------------------------------------------------------------------------------------------------------
const NUM = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi, SPLIT = new Map<string, { t: string; v: number[] }>();
const parts = (d: string) => { let q = SPLIT.get(d); if (!q) { const v: number[] = []; q = { t: d.replace(NUM, (m) => (v.push(+m), "#")).replace(/[\s,]+/g, " "), v }; if (SPLIT.size > 4000) SPLIT.clear(); SPLIT.set(d, q); } return q; };
const r2 = (v: number) => Math.round(v * 100) / 100;
function mixD(own: string, base: string, to: { d: string; w: number }[]): string {
  const O = parts(own), B = parts(base); let best: { d: string; w: number } | null = null; const v = O.t === B.t && O.v.length === B.v.length ? O.v.slice() : null;
  for (const q of to) { const T = parts(q.d); if (v && T.t === B.t && T.v.length === B.v.length) { for (let i = 0; i < v.length; i++) v[i] += (T.v[i] - B.v[i]) * q.w; } else if (q.w >= 0.5 && q.w > (best?.w ?? 0)) best = q; }
  if (best) return best.d; if (!v) return own; let i = 0; return O.t.replace(/#/g, () => " " + r2(v[i++]));
}
interface Kept { g: Geom; f: Paint | null; k: string }
/** the face's shapes as the expressions draw them now: before the head turns (called by rig.ts) */
export function drawFace(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, fx: FaceFx, fv: Record<string, number>): void {
  const hid = fx.frame, H = get(hid), P = drawnHead(H); if (!P || H?.kind !== "group") return; const w = (H.extra as { fcW: number }).fcW;
  const on: { f: FFeat; e: string; w: number; own?: OwnExp }[] = []; for (const f in fx.exp) for (const [e, x] of Object.entries(fx.exp[f as FFeat]!)) { const v = x.draw ? Math.max(0, Math.min(1.5, fv[`${f}.${e}`] ?? 0)) : 0; if (v > 0.004) on.push({ f: f as FFeat, e, w: v, ...(x.own ? { own: x.own } : {}) }); }
  // several at once: a closed eye is closed whatever the mood, and moods share the face (their sum never pulls it further than about one)
  for (const f of ["eyeL", "eyeR", "mouth"] as FFeat[]) { const L = on.filter((q) => q.f === f), shutW = f === "mouth" ? 0 : Math.min(1, L.reduce((a, q) => a + (q.e === "Blink" || q.e === "Closed Happy" ? q.w : 0), 0)), rest = L.filter((q) => q.e !== "Blink" && q.e !== "Closed Happy"), sum = rest.reduce((a, q) => a + q.w, 0), k = (1 - shutW) * (sum > 1.3 ? 1.3 / sum : 1); if (k < 1) for (const q of rest) q.w *= k; }
  const Mo = H.children.map(get).find((n) => n?.name === "Mouth"), two = Mo?.kind === "group" ? Mo.children.map(get) : [], shut = two.find((n) => n?.name === "Neutral"), opn = two.find((n) => n?.name === "Open"), mouth = on.filter((q) => q.f === "mouth"), gape = mouth.reduce((a, q) => a + q.w * Number(q.own ? hi(Number(ownP(P, q.own).mouthOpen ?? 0), 0) : (MOUTH_P[q.e]?.(P as never) as { open?: number } | undefined)?.open ?? 0), 0), isOpen = !!opn && gape > 0.02;
  if (shut && opn) { if (shut.visible !== !isOpen) put({ ...shut, visible: !isOpen }); if (opn.visible !== isOpen) put({ ...opn, visible: isOpen }); }
  const act = on.filter((q) => q.f !== "mouth"), run = (id: Id, list: typeof on, L: Look | null, sh: Id, open: boolean): void => {
    const n = get(id); if (!n) return; if (n.kind === "group") { n.children.forEach((c) => run(c, list, L, sh, open)); return; } if (n.kind !== "shape") return;
    const x = n.extra as { h3m?: Kept; h3g?: { geom: Geom }; lid?: 1 } | undefined, B = L?.base.get(id), to = B && L ? list.map((q) => ({ q, s: drawing(P, sh, w, L, q.f, q.e, open, q.own)?.get(id) })).filter((q) => q.s && (q.s.d !== B.d || JSON.stringify(q.s.fill) !== JSON.stringify(B.fill))) : [], key = to.map((q) => `${q.q.e}${q.q.own ? "#" + tagOf(q.q.own) : ""}${Math.round(q.q.w * 200)}`).join();
    if ((x?.h3m?.k ?? "") === key) return; const g0 = x?.h3m?.g ?? x?.h3g?.geom ?? n.geom, f0 = x?.h3m ? x.h3m.f : n.fill, { h3m: _m, h3g: _g, ...rest } = (x ?? {}) as Record<string, unknown>; void _m; void _g;
    if (!key || g0.type !== "path") { if (x?.h3m) put({ ...n, geom: g0, fill: f0, ...(x.lid ? { visible: false } : {}), extra: (Object.keys(rest).length ? rest : undefined) as never }); return; }
    const top = to.filter((q) => q.q.w >= 0.5 && JSON.stringify(q.s!.fill) !== JSON.stringify(B!.fill) && q.s!.fill?.type === "solid" && B!.fill?.type === "solid").sort((a, b) => b.q.w - a.q.w)[0];
    put({ ...n, geom: { ...g0, d: mixD(g0.d, B!.d, to.map((q) => ({ d: q.s!.d, w: q.q.w }))) }, fill: top ? top.s!.fill : f0, ...(x?.lid ? { visible: true } : {}), extra: { ...rest, h3m: { g: g0, f: f0, k: key } } as never } as ShapeNode);
  };
  for (const cid of H.children) { const c = get(cid); if (!c) continue; const nm = c.name, sd = nm.slice(-1), mine = act.filter((q) => (/^Eye [LR]$/.test(nm) ? q.f === "eye" + sd || q.f === "iris" + sd : /^Brow [LR]$/.test(nm) ? q.f === "brow" + sd : nm === "Nose" ? q.f === "nose" : false));
    if (/^(Eye|Brow) [LR]$|^Nose$/.test(nm)) run(cid, mine, mine.length ? lookOf(P, hid, w, false) : null, hid, false);
    else if (nm === "Mouth") { if (shut && opn) { run(shut.id, isOpen ? [] : mouth, mouth.length && !isOpen ? lookOf(P, hid, w, false) : null, hid, false); run(opn.id, isOpen ? mouth : [], isOpen ? lookOf(P, openId(hid), w, true) : null, openId(hid), true); } else run(cid, mouth, mouth.length ? lookOf(P, hid, w, false) : null, hid, alwaysOpen(P)); } }
}
drawHook.f = drawFace;
