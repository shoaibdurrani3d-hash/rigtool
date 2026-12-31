// F3 (owner 2026-12-12, face mockup sheet F3 = Cartoon Animator's Facial Animation Setup): every face feature of a head made from your own
// layers (F1) has a list of EXPRESSIONS. Each expression is made per layer by Deform (a 12-point box = the border of a 4×4 lattice, with
// a Control Area 0.5-1.5), Transform (move / turn / size) and, in Sprite Mode, an element (the layer's drawing to show). Smooth Mode =
// expressions by deform / transform of the feature's layer AND the layers under it (eyelids that close smoothly), Sprite Mode = picture
// swaps too. Counts like Cartoon Animator: eyes 18 (Sprite) / 12 (Smooth), mouth 23 (Sprite: 11 + the 12 lip-sync visemes) / 11 (Smooth).
// The strengths are keyable rig values "rig.e.<feature>.<expression>" (0..1; the Face Key Editor keys them - F4); they blend by adding.
// Every expression starts from a made default (a ball-face guess per expression: Reset brings it back); Clear = neutral.
// Applied in the 360 head pass (head360.ts) BEFORE the head turn, so an expression rides every angle point.
import type { Id, Scene } from "./types";
import { setRig, rigOf, SLOTS } from "./rig";
import { VISEMES } from "./visemes";
import { setClip } from "./charViews";
import { faceLayer, headLayers, type HeadLayer } from "./headLayers";
import { boxInParent, latticeAt, type HXf } from "./head360";
import { affApply, affInv, affMul, affOf, type Aff } from "./geom";

export type FFeat = "browL" | "browR" | "eyeL" | "eyeR" | "irisL" | "irisR" | "nose" | "mouth";
export const FEATS: FFeat[] = ["browL", "browR", "eyeL", "eyeR", "irisL", "irisR", "nose", "mouth"];
export const FEAT_LABEL: Record<FFeat, string> = { browL: "Brow L", browR: "Brow R", eyeL: "Eye L", eyeR: "Eye R", irisL: "Iris L", irisR: "Iris R", nose: "Nose", mouth: "Mouth" };
export type FMode = "sprite" | "smooth";
export interface ExpLayer { dv?: number[]; xf?: HXf; spr?: number }      // dv = the 12 border handles' moves (dx, dy in box units)
/** an expression made in the 😀 Expression editor: its name and the Face Creator's settings it changes; b = what they were on the face it was made on (so it fits another face as the same change) */
export interface OwnExp { n: string; p: Record<string, unknown>; b: Record<string, unknown>; mix?: Record<string, number> }      // mix = made from the sliders of the Face Key Editor instead (feature.expression: strength), for heads that are not from the Face Creator too
export interface Exp { layers: Record<Id, ExpLayer>; area?: number; draw?: 1; own?: OwnExp }      // draw = the Face Creator draws the face again for it (core/faceDraw.ts); the layers' own moves come on top
export interface FaceFx { frame: Id; mode: { eye: FMode; mouth: FMode }; exp: Partial<Record<FFeat, Record<string, Exp>>>; twin?: Record<Id, [Id, number]>; own?: OwnExp[] }      // own = the expressions made for this character (core/faceExpr.ts)      // twin: the same layer in the side view's head (and how narrow it is there): it follows every expression, look and mouth shape

export { VISEMES };      // the lip-sync set's mouths (12)
// Sprite Mode mouth: the drawing an expression uses when no element has its own name (the lip-sync set's mouths); some keep their bend too
// (owner 2026-12-21, front face check: Smile was a white crescent with no lips, Frown / Sad a dark pressed blob) Smile = the character's own
// closed mouth bent up, Smile Open = the open AEI mouth bent up, Frown / Sad = the own mouth turned over (MOUTH_FLIP)
const MOUTH_EL: Record<string, string> = { Smile: "Neutral", "Smile Open": "AEI", Open: "AEI", Frown: "Neutral", Sad: "Neutral", Pucker: "U", Surprise: "O", Wide: "EE", Narrow: "BMP", "Sneer L": "CDGKNRSTXYZ", "Sneer R": "CDGKNRSTXYZ" };
const KEEP_BEND = new Set(["Smile", "Smile Open", "Sneer L", "Sneer R"]);
const MOUTH_FLIP: Record<string, number> = { Frown: -1, Sad: -0.7 };      // the own (smiling) mouth turned over = a frown; Sad flatter
const EYE_SMOOTH = ["Blink", "Half Close", "Squint", "Wide", "Happy", "Sad", "Angry", "Surprise", "Sleepy", "Look Up", "Look Down", "Disgust"];
const MOUTH_SMOOTH = ["Open", "Smile", "Smile Open", "Frown", "Sad", "Pucker", "Wide", "Narrow", "Sneer L", "Sneer R", "Surprise"];
// (assumed: Cartoon Animator's own names are not in the material - only the counts; these follow its thumbnails' kinds)
export function expList(fx: FaceFx | null, f: FFeat): string[] { const own = Object.entries(fx?.exp[f] ?? {}).filter(([, x]) => !!x.own).map(([e]) => e); return own.length ? [...madeList(fx, f), ...own] : madeList(fx, f); }
function madeList(fx: FaceFx | null, f: FFeat): string[] {
  const k = f.slice(0, -1) as "brow" | "eye" | "iris";
  if (f === "nose") return ["Wrinkle", "Flare", "Up", "Down"];
  if (f === "mouth") return fx?.mode.mouth === "sprite" ? [...MOUTH_SMOOTH, ...VISEMES] : MOUTH_SMOOTH;
  if (k === "brow") return ["Raise", "Drop", "Inner Up", "Outer Up", "Squeeze", "Angry", "Sad"];
  if (k === "iris") return ["Look Left", "Look Right", "Look Up", "Look Down", "Small", "Big"];
  return fx?.mode.eye === "sprite" ? [...EYE_SMOOTH, "Closed Happy", "Cry", "Dizzy", "Heart", "Star", "Shocked"] : EYE_SMOOTH;
}
export const modeKey = (f: FFeat): "eye" | "mouth" | null => (f === "eyeL" || f === "eyeR" ? "eye" : f === "mouth" ? "mouth" : null);
export const propOf = (f: FFeat, e: string) => `rig.e.${f}.${e}`;

// ---- the 12-point box: the border of a 4×4 lattice (top row, right side, bottom row, left side, clockwise from the top left) ----
export const REST12: [number, number][] = [[0, 0], [1 / 3, 0], [2 / 3, 0], [1, 0], [1, 1 / 3], [1, 2 / 3], [1, 1], [2 / 3, 1], [1 / 3, 1], [0, 1], [0, 2 / 3], [0, 1 / 3]];
const IDX12 = REST12.map(([u, v]) => Math.round(v * 3) * 4 + Math.round(u * 3));
// the 4×4 lattice moves from the 12 border moves (the 4 inner handles follow the border like a stretched sheet: a Coons patch)
export function expand12(dv: number[]): number[] {
  const g = new Array(32).fill(0); IDX12.forEach((ix, k) => { g[2 * ix] = dv[2 * k] ?? 0; g[2 * ix + 1] = dv[2 * k + 1] ?? 0; });
  const at = (i: number, j: number, c: number) => g[2 * (j * 4 + i) + c];
  for (const j of [1, 2]) for (const i of [1, 2]) for (const c of [0, 1]) { const u = i / 3, v = j / 3;
    g[2 * (j * 4 + i) + c] = (1 - u) * at(0, j, c) + u * at(3, j, c) + (1 - v) * at(i, 0, c) + v * at(i, 3, c) - ((1 - u) * (1 - v) * at(0, 0, c) + u * (1 - v) * at(3, 0, c) + (1 - u) * v * at(0, 3, c) + u * v * at(3, 3, c)); }
  return g;
}
// the move of a point (u, v in the expression's box; outside it the move fades out over a quarter of the box)
export function expDisp(dv32: number[], u: number, v: number): [number, number] {
  const cu = Math.max(0, Math.min(1, u)), cv = Math.max(0, Math.min(1, v)), out = Math.hypot(u - cu, v - cv), k = out <= 0 ? 1 : Math.max(0, 1 - out / 0.25);
  if (k <= 0) return [0, 0]; const d = latticeAt(4, dv32, cu, cv); return [d[0] * k, d[1] * k];
}

// ---- the feature's layers ----
/** a Face Creator head: its expressions are drawn */
export const drawnFace = (s: Scene, charId: Id): boolean => { const f = rigOf(s.nodes[charId])?.h360?.frame ?? rigOf(s.nodes[charId])?.fx?.frame, x = f ? (s.nodes[f]?.extra as { faceCreator?: object; fcW?: number; fcWhat?: string } | undefined) : undefined; return !!x?.faceCreator && !!x.fcW && x.fcWhat !== "features"; };
// the head layer that IS this feature (Eye L = the eye layer on the left of the face...), found by name / side / place
export function featureLayer(s: Scene, charId: Id, f: FFeat, rows = headLayers(s, charId)): HeadLayer | null {
  const kind = f === "nose" || f === "mouth" ? f : f.slice(0, -1), side = f === "nose" || f === "mouth" ? null : (f.slice(-1) as "L" | "R");
  const list = rows.filter((q) => q.feature === kind && !q.kids); if (!list.length) return kind === "iris" && drawnFace(s, charId) ? featureLayer(s, charId, side === "L" ? "eyeL" : "eyeR", rows) : null;      // (a drawn face: the iris is part of the eye, it is drawn where it looks)
  if (!side) return list[0];
  const named = list.find((q) => q.side === side); if (named) return named;
  if (list.length === 1) return side === "L" ? list[0] : null;
  return list[side === "L" ? 0 : 1] ?? null;
}
// the layers an expression of this feature edits: the feature's own layer, plus the layers under it in Smooth Mode
export function targetsOf(s: Scene, charId: Id, fx: FaceFx | null, f: FFeat): Id[] {
  const L = featureLayer(s, charId, f); if (!L) return [];
  const n = s.nodes[L.id], mk = modeKey(f), smooth = !mk || !fx || fx.mode[mk] === "smooth";
  return smooth && n?.kind === "group" ? [L.id, ...n.children] : [L.id];
}

// ---- evaluation (the strengths now -> per layer: the bends, the move, the element) ----
export interface ExprOut { bends: Map<Id, { w: number; dv32: number[]; area: number }[]>; xf: Map<Id, { x: number; y: number; r: number; sx: number; sy: number }>; spr: Map<Id, number> }
export function exprOut(fx: FaceFx, fv: Record<string, number>): ExprOut | null {
  const out: ExprOut = { bends: new Map(), xf: new Map(), spr: new Map() }, best = new Map<Id, number>(); let any = false;
  for (const f of FEATS) { const list = fx.exp[f]; if (!list) continue;
    for (const [name, e] of Object.entries(list)) {
      const w = Math.max(0, Math.min(1.5, fv[`${f}.${name}`] ?? 0)); if (w < 1e-4) continue; any = true;
      for (const [id, L] of Object.entries(e.layers)) {
        if (L.dv?.some((q) => Math.abs(q) > 1e-9)) { const a = out.bends.get(id) ?? []; a.push({ w, dv32: expand12(L.dv), area: e.area ?? 1 }); out.bends.set(id, a); }
        if (L.xf) { const o = out.xf.get(id) ?? { x: 0, y: 0, r: 0, sx: 1, sy: 1 }; out.xf.set(id, { x: o.x + (L.xf.x ?? 0) * w, y: o.y + (L.xf.y ?? 0) * w, r: o.r + (L.xf.r ?? 0) * w, sx: o.sx * (1 + ((L.xf.sx ?? 1) - 1) * w), sy: o.sy * (1 + ((L.xf.sy ?? 1) - 1) * w) }); }
        if (L.spr !== undefined && w >= 0.5 && w > (best.get(id) ?? 0)) { best.set(id, w); out.spr.set(id, L.spr); }
      } } }
  return any ? out : null;
}

/** The side view's head has the front's own eye, brow and mouth: what moves one moves the other. */
export function twinsToo(ex: ExprOut | null, tw: FaceFx["twin"]): ExprOut | null {
  if (!ex || !tw) return ex; const out: ExprOut = { bends: new Map(ex.bends), xf: new Map(ex.xf), spr: new Map(ex.spr) };
  for (const [id, [to, k]] of Object.entries(tw)) { const b = ex.bends.get(id), x = ex.xf.get(id), s = ex.spr.get(id); if (b) out.bends.set(to, b); if (x) out.xf.set(to, { ...x, x: x.x * k }); if (s !== undefined) out.spr.set(to, s); }
  return out;
}

// F4 (Face Key Editor › Transform / Deform): per-frame keys on top of the expressions, to push one moment further - stored in rig.fk as
// "k.<layer>.<x|y|r|sx|sy>" (move in head units, turn in degrees, size as an offset: 0.2 = 120 %) and "d.<layer>.<0..23>" (the 12-point
// box's handle moves, box units); keyable as "rig.k...." / "rig.d....". Merged into the expressions' output (moves add, sizes multiply,
// the box bends after the expressions' bends).
export function mergeFrameKeys(ex: ExprOut | null, fk: Record<string, number> | undefined): ExprOut | null {
  if (!fk) return ex; const xf = new Map<Id, Record<string, number>>(), dv = new Map<Id, number[]>();
  for (const [k, v] of Object.entries(fk)) { if (!v) continue; const [t, id, c] = k.split("."); if (!id || c === undefined) continue;
    if (t === "k") xf.set(id, { ...(xf.get(id) ?? {}), [c]: v });
    else if (t === "d") { const a = dv.get(id) ?? new Array(24).fill(0), i = +c; if (i >= 0 && i < 24) { a[i] = v; dv.set(id, a); } } }
  if (!xf.size && !dv.size) return ex;
  const out: ExprOut = ex ? { bends: new Map(ex.bends), xf: new Map(ex.xf), spr: ex.spr } : { bends: new Map(), xf: new Map(), spr: new Map() };
  for (const [id, q] of xf) { const o = out.xf.get(id) ?? { x: 0, y: 0, r: 0, sx: 1, sy: 1 }; out.xf.set(id, { x: o.x + (q.x ?? 0), y: o.y + (q.y ?? 0), r: o.r + (q.r ?? 0), sx: o.sx * (1 + (q.sx ?? 0)), sy: o.sy * (1 + (q.sy ?? 0)) }); }
  for (const [id, a] of dv) if (a.some((q) => Math.abs(q) > 1e-9)) out.bends.set(id, [...(out.bends.get(id) ?? []), { w: 1, dv32: expand12(a), area: 1 }]);
  return out;
}

// ---- made defaults (a cartoon guess per expression; Reset = back to it) ----
type Gen = { dv?: (u: number, v: number) => [number, number]; xf?: HXf };
// in: +1 = the face's middle is to the right of this feature (its inner side is its right side), R = the face's half width (head units)
function gen(f: FFeat, e: string, inner: number, R: number, bh: number): Gen {
  const inn = (u: number) => (inner > 0 ? u : 1 - u), out = (u: number) => 1 - inn(u), ends = (u: number) => (2 * Math.abs(u - 0.5)) ** 2;
  const kind = f === "nose" || f === "mouth" ? f : f.slice(0, -1);
  if (kind === "eye") switch (e) {
    case "Blink": return { dv: (_u, v) => [0, 0.92 * (1 - v)] };
    case "Half Close": return { dv: (_u, v) => [0, 0.45 * (1 - v)] };
    case "Squint": return { dv: (_u, v) => [0, 0.4 * (1 - v) - 0.12 * v] };
    case "Wide": case "Shocked": { const k = e === "Wide" ? 1 : 1.6; return { dv: (u, v) => [(u - 0.5) * 0.15 * k, (v - 0.5) * 0.25 * k] }; }
    case "Happy": case "Closed Happy": { const k = e === "Happy" ? 0.8 : 0.92;      /* (0.55 left a white half moon with the iris in it) */ return { dv: (u, v) => [0, -k * v * (0.55 + 0.45 * Math.sin(Math.PI * u))] }; }
    case "Sad": return { dv: (u, v) => [0, 0.35 * (1 - v) * out(u)] };
    case "Angry": return { dv: (u, v) => [0, 0.4 * (1 - v) * inn(u)] };
    case "Surprise": return { dv: (u, v) => [(u - 0.5) * 0.2, (v - 0.5) * 0.35] };
    case "Sleepy": return { dv: (_u, v) => [0, 0.6 * (1 - v)] };
    case "Look Up": return { dv: (_u, v) => [0, -0.12 * (1 - v)] };
    case "Look Down": return { dv: (_u, v) => [0, 0.3 * (1 - v)] };
    case "Disgust": return { dv: (_u, v) => [0, 0.3 * (1 - v) - 0.15 * v] };
    case "Cry": return { dv: (u, v) => [0, 0.3 * (1 - v) * out(u)] };      // the sad eye; its tear is a picture (defaultExp)
    default: return {};      // Cry, Dizzy, Heart, Star: pictures (Sprite Mode) - draw them as elements
  }
  if (kind === "brow") switch (e) {
    case "Raise": return { xf: { y: -0.12 * R } };
    case "Drop": return { xf: { y: 0.08 * R } };
    case "Inner Up": return { xf: { y: -0.03 * R, r: -12 * inner } };
    case "Outer Up": return { xf: { y: -0.03 * R, r: 12 * inner } };
    case "Squeeze": return { xf: { x: 0.05 * R * inner, y: 0.04 * R } };
    case "Angry": return { xf: { x: 0.03 * R * inner, y: 0.03 * R, r: 16 * inner } };
    case "Sad": return { xf: { y: -0.02 * R, r: -14 * inner } };
  }
  if (kind === "iris") switch (e) {
    case "Look Left": return { xf: { x: -0.1 * R } };
    case "Look Right": return { xf: { x: 0.1 * R } };
    case "Look Up": return { xf: { y: -0.07 * R } };
    case "Look Down": return { xf: { y: 0.07 * R } };
    case "Small": return { xf: { sx: 0.75, sy: 0.75 } };
    case "Big": return { xf: { sx: 1.25, sy: 1.25 } };
  }
  if (kind === "nose") switch (e) {
    case "Wrinkle": return { xf: { y: -0.02 * R, sy: 0.85 } };
    case "Flare": return { xf: { sx: 1.2 } };
    case "Up": return { xf: { y: -0.03 * R } };
    case "Down": return { xf: { y: 0.03 * R } };
  }
  if (kind === "mouth") { const ry = R / bh; switch (e) {      // the mouth's moves in face sizes (R), turned into its box's units
    case "Open": case "AEI": return { dv: (_u, v) => [0, (e === "Open" ? 0.16 : 0.13) * ry * v] };
    case "Smile": case "EE": return { dv: (u, v) => [(u - 0.5) * 0.15, -0.09 * ry * ends(u) + (e === "EE" ? 0.05 * ry * v : 0)] };
    case "Smile Open": return { dv: (u, v) => [(u - 0.5) * 0.15, -0.09 * ry * ends(u) + 0.14 * ry * v] };
    case "Frown": return { dv: (u) => [0, 0.08 * ry * ends(u)] };
    case "Sad": return { dv: (u) => [0, 0.05 * ry * ends(u)] };
    case "Pucker": case "QW": case "U": return { dv: (u, v) => [-(u - 0.5) * 0.45, (v - 0.5) * (e === "Pucker" ? 0.05 : 0.09) * ry] };
    case "Wide": return { dv: (u) => [(u - 0.5) * 0.35, 0] };
    case "Narrow": return { dv: (u) => [-(u - 0.5) * 0.3, 0] };
    case "Sneer L": return { dv: (u) => [0, -0.09 * ry * (1 - u) ** 2] };
    case "Sneer R": return { dv: (u) => [0, -0.09 * ry * u ** 2] };
    case "Surprise": case "O": return { dv: (u, v) => [-(u - 0.5) * 0.35, (v - 0.5) * 0.18 * ry] };
    case "L": case "TH": case "N": case "CDGKNRSTXYZ": return { dv: (_u, v) => [0, 0.07 * ry * v] };
    case "BMP": return { dv: (u, v) => [-(u - 0.5) * 0.1, -(v - 0.5) * 0.6] };
    case "FV": return { dv: (_u, v) => [0, 0.04 * ry * v] };
    case "CHJSH": return { dv: (u, v) => [-(u - 0.5) * 0.25, 0.08 * ry * v] };
  } }
  return {};
}
const own = (n: { t: import("./types").Transform; extra?: unknown }) => (n.extra as { h3?: { t: import("./types").Transform } } | undefined)?.h3?.t ?? n.t;
function centreIn(s: Scene, charId: Id, frame: Id, id: Id): [number, number] | null {
  const n = s.nodes[id], H = s.nodes[frame]; if (!n || !H) return null; const Ai = affInv(affOf(own(H))), P = n.parent ? s.nodes[n.parent] : undefined;
  let F: Aff | null = n.parent === frame ? [1, 0, 0, 1, 0, 0] : n.parent === charId ? Ai : P && P.parent === charId ? affMul(Ai, affOf(own(P))) : null;
  if (!F && P) { const G = P.parent ? s.nodes[P.parent] : undefined; if (G && G.parent === frame) F = affOf(own(P)); else if (G && G.parent === charId) F = affMul(Ai, affMul(affOf(own(G)), affOf(own(P)))); }      // a layer under a feature layer
  if (!F) return null; const b = boxInParent((q) => s.nodes[q], n, own(n)); return b ? affApply(F, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) : null;
}
// one expression's made default for a feature (on its own layer)
export function defaultExp(s: Scene, charId: Id, frame: Id, f: FFeat, e: string, pulled = false): Exp {      // pulled = the default from before the faces were drawn (to know a setting nobody changed)
  const L = featureLayer(s, charId, f), face = faceLayer(s, charId); if (!L) return { layers: {} }; if (!pulled && drawnFace(s, charId)) return { layers: {}, draw: 1 };
  const c = centreIn(s, charId, frame, L.id), lb = boxInParent((q) => s.nodes[q], s.nodes[L.id], own(s.nodes[L.id])), bh = lb ? Math.max(1e-3, lb.y1 - lb.y0) : 10, fc = face ? centreIn(s, charId, frame, face) : null, fb = face ? boxInParent((q) => s.nodes[q], s.nodes[face], own(s.nodes[face])) : null;
  const R = fb ? (fb.x1 - fb.x0) / 2 : 50, inner = c && fc ? (fc[0] >= c[0] ? 1 : -1) : f.endsWith("L") ? 1 : -1, g = gen(f, e, inner, R, bh), lay: ExpLayer = {};
  if (g.dv) lay.dv = REST12.flatMap(([u, v]) => g.dv!(u, v));
  if (g.xf) lay.xf = g.xf;
  if (modeKey(f) === "mouth") {      // Sprite Mode: an element named like the mouth shape (or the drawing that suits the expression); a lip-sync drawing is the shape itself (no bend on it)
    const n = s.nodes[L.id], find = (nm: string) => (n?.kind === "group" ? n.children.findIndex((q) => s.nodes[q]?.name.toUpperCase() === nm.toUpperCase()) : -1);
    const pref = (e === "Smile" || MOUTH_FLIP[e] !== undefined) && find("Neutral") >= 0;      // the character's own mouth first (its lips, its colours)
    const own = pref ? -1 : find(e), alt = own < 0 && MOUTH_EL[e] ? find(MOUTH_EL[e]) : -1;
    if (own >= 0) { lay.spr = own; if (VISEMES.includes(e)) delete lay.dv; }
    else if (alt >= 0) { lay.spr = alt; if (KEEP_BEND.has(e)) { /* the drawing + a bend */ } else delete lay.dv; if (MOUTH_FLIP[e] !== undefined && s.nodes[n.kind === "group" ? n.children[alt] : ""]?.name.toLowerCase() === "neutral") lay.xf = { sy: MOUTH_FLIP[e] }; }
  }
  const layers: Record<Id, ExpLayer> = Object.keys(lay).length ? { [L.id]: lay } : {};
  if (modeKey(f) === "eye") {
    const iris = featureLayer(s, charId, f === "eyeL" ? "irisL" : "irisR");
    // Look Up / Down: the eye's lids AND its iris (the lids alone did not look anywhere)
    if (iris && (e === "Look Up" || e === "Look Down")) layers[iris.id] = { xf: { y: (e === "Look Up" ? -0.06 : 0.07) * R } };
    // the picture eyes: a hidden group fx_* in the eye holds Heart / Star / Dizzy / Tear; the eye's own drawing (and iris) shrinks away, the
    // picture shows (Cry: the sad eye stays and the tear shows)
    const n = s.nodes[L.id], fx = n?.kind === "group" ? n.children.find((c) => /^fx_/.test(s.nodes[c]?.name ?? "")) : undefined, fg = fx ? s.nodes[fx] : undefined;
    const pic = e === "Cry" ? "Tear" : e === "Dizzy" || e === "Heart" || e === "Star" ? e : null;
    if (pic && fg?.kind === "group" && n?.kind === "group") {
      const k = fg.children.findIndex((c) => s.nodes[c]?.name === pic); if (k >= 0) layers[fx!] = { spr: k };
      if (pic !== "Tear") { for (const c of n.children) if (c !== fx) layers[c] = { xf: { sx: 0.02, sy: 0.02 } }; if (iris) layers[iris.id] = { xf: { sx: 0.02, sy: 0.02 } }; delete layers[L.id]; }
    }
  }
  return { layers };
}

// ---- the edits ----
export const fxOf = (s: Scene, charId: Id): FaceFx | null => rigOf(s.nodes[charId])?.fx ?? null;
const putFx = (s: Scene, charId: Id, f: (x: FaceFx) => FaceFx) => setRig(s, charId, (r) => (r.fx ? { ...r, fx: f(r.fx) } : r));
const twoEls = (s: Scene, id: Id | undefined) => { const n = id ? s.nodes[id] : undefined; return n?.kind === "group" && n.children.length >= 2; };
// the setup made the first time: every feature found gets its expressions with their made defaults. Eyes / mouth start in Sprite Mode when
// their layer holds several drawings (elements), else Smooth Mode
export function ensureFx(s: Scene, charId: Id): { scene: Scene; ok: boolean; why?: string } {
  if (fxOf(s, charId)) return { scene: s, ok: true };
  const rows = headLayers(s, charId), face = faceLayer(s, charId, rows), fr = rows.find((q) => q.id === face);
  if (!fr) return { scene: s, ok: false, why: "No Face layer: name the face's own layer Face (🗂 Layer Manager)" };
  const frame = rigOf(s.nodes[charId])?.h360?.frame ?? fr.part;
  const mode = { eye: twoEls(s, featureLayer(s, charId, "eyeL", rows)?.id) ? "sprite" as const : "smooth" as const, mouth: twoEls(s, featureLayer(s, charId, "mouth", rows)?.id) ? "sprite" as const : "smooth" as const };
  const fx: FaceFx = { frame, mode, exp: {} };
  for (const f of FEATS) { if (!featureLayer(s, charId, f, rows)) continue; const m: Record<string, Exp> = {}; for (const e of expList(fx, f)) m[e] = defaultExp(s, charId, frame, f, e); fx.exp[f] = m; }
  let out = setRig(s, charId, (r) => ({ ...r, fx, fv: {} }));
  for (const [ir, ey] of [["irisL", "eyeL"], ["irisR", "eyeR"]] as [FFeat, FFeat][]) { const i = featureLayer(out, charId, ir, rows), e = featureLayer(out, charId, ey, rows); if (i && e && i.id !== e.id) out = setClip(out, charId, [i.id], SLOTS, e.id); }      // the iris shows only inside its eye (a blink hides it), like Cartoon Animator
  return { scene: out, ok: true };
}
// Sprite Mode / Smooth Mode for the eyes or the mouth: the list changes; the old settings of those features are cleared (made again)
export function setMode(s: Scene, charId: Id, k: "eye" | "mouth", m: FMode): Scene {
  const fx = fxOf(s, charId); if (!fx || fx.mode[k] === m) return s;
  const nx: FaceFx = { ...fx, mode: { ...fx.mode, [k]: m }, exp: { ...fx.exp } };
  for (const f of (k === "eye" ? ["eyeL", "eyeR"] : ["mouth"]) as FFeat[]) { if (!fx.exp[f]) continue; const e: Record<string, Exp> = {}; for (const n of expList(nx, f)) e[n] = fx.exp[f]![n]?.own ? fx.exp[f]![n] : defaultExp(s, charId, fx.frame, f, n); nx.exp[f] = e; }
  return setRig(s, charId, (r) => ({ ...r, fx: nx, fv: Object.fromEntries(Object.entries(r.fv ?? {}).filter(([q]) => !(k === "eye" ? /^eye[LR]\./ : /^mouth\./).test(q))) }));
}
export const getExp = (fx: FaceFx, f: FFeat, e: string): Exp => fx.exp[f]?.[e] ?? { layers: {} };
export const putExp = (s: Scene, charId: Id, f: FFeat, e: string, x: Exp) => putFx(s, charId, (q) => ({ ...q, exp: { ...q.exp, [f]: { ...(q.exp[f] ?? {}), [e]: x } } }));
export const setExpLayer = (s: Scene, charId: Id, f: FFeat, e: string, layer: Id, patch: ExpLayer) => { const fx = fxOf(s, charId); if (!fx) return s; const x = getExp(fx, f, e); return putExp(s, charId, f, e, { ...x, layers: { ...x.layers, [layer]: { ...(x.layers[layer] ?? {}), ...patch } } }); };
export const setArea = (s: Scene, charId: Id, f: FFeat, e: string, area: number) => { const fx = fxOf(s, charId); if (!fx) return s; return putExp(s, charId, f, e, { ...getExp(fx, f, e), area: Math.max(0.5, Math.min(1.5, area)) }); };
// ＋ / － Strength: every move of the expression times k (deform, move, turn; sizes away from 1)
export function strength(s: Scene, charId: Id, f: FFeat, e: string, k: number): Scene {
  const fx = fxOf(s, charId); if (!fx) return s; const x = getExp(fx, f, e), layers: Record<Id, ExpLayer> = {};
  for (const [id, L] of Object.entries(x.layers)) layers[id] = { ...L, ...(L.dv ? { dv: L.dv.map((q) => q * k) } : {}), ...(L.xf ? { xf: { ...L.xf, ...(L.xf.x !== undefined ? { x: L.xf.x * k } : {}), ...(L.xf.y !== undefined ? { y: L.xf.y * k } : {}), ...(L.xf.r !== undefined ? { r: L.xf.r * k } : {}), ...(L.xf.sx !== undefined ? { sx: 1 + (L.xf.sx - 1) * k } : {}), ...(L.xf.sy !== undefined ? { sy: 1 + (L.xf.sy - 1) * k } : {}) } } : {}) };
  return putExp(s, charId, f, e, { ...x, layers });
}
// ⇄ Flip: the box mirrored left <-> right (and the move / turn)
export const flip12 = (dv: number[]): number[] => { const out = new Array(24).fill(0); REST12.forEach(([u, v], k) => { const m = REST12.findIndex(([a, b]) => Math.abs(a - (1 - u)) < 1e-6 && Math.abs(b - v) < 1e-6); out[2 * m] = -dv[2 * k] || 0; out[2 * m + 1] = dv[2 * k + 1]; }); return out; };
const flipL = (L: ExpLayer): ExpLayer => ({ ...L, ...(L.dv ? { dv: flip12(L.dv) } : {}), ...(L.xf ? { xf: { ...L.xf, ...(L.xf.x !== undefined ? { x: -L.xf.x } : {}), ...(L.xf.r !== undefined ? { r: -L.xf.r } : {}) } } : {}) });
export function flipExp(s: Scene, charId: Id, f: FFeat, e: string, layer: Id): Scene { const fx = fxOf(s, charId); if (!fx) return s; const x = getExp(fx, f, e), L = x.layers[layer]; return L ? putExp(s, charId, f, e, { ...x, layers: { ...x.layers, [layer]: flipL(L) } }) : s; }
// ↺ Reset = the made default again; ✕ Clear = neutral (no change)
export const resetExp = (s: Scene, charId: Id, f: FFeat, e: string) => { const fx = fxOf(s, charId); return fx && !getExp(fx, f, e).own ? putExp(s, charId, f, e, defaultExp(s, charId, fx.frame, f, e)) : s; };
export const clearExp = (s: Scene, charId: Id, f: FFeat, e: string) => putExp(s, charId, f, e, { layers: {} });
// ◫ Mirror Options: the current expression / every expression onto the other side's feature (Eye L -> Eye R...), flipped
export const partnerOf = (f: FFeat): FFeat | null => (f.endsWith("L") ? (f.slice(0, -1) + "R") as FFeat : f.endsWith("R") ? (f.slice(0, -1) + "L") as FFeat : null);
export function mirrorExp(s: Scene, charId: Id, f: FFeat, which: string | "all"): Scene {
  const fx = fxOf(s, charId), g = partnerOf(f); if (!fx || !g) return s;
  const src = targetsOf(s, charId, fx, f), dst = targetsOf(s, charId, fx, g), map = new Map(src.map((q, i) => [q, dst[i]]));
  let out = s;
  for (const e of which === "all" ? Object.keys(fx.exp[f] ?? {}) : [which]) {
    const x = getExp(fx, f, e), layers: Record<Id, ExpLayer> = {};
    for (const [id, L] of Object.entries(x.layers)) { const to = map.get(id); if (to) layers[to] = flipL(L); }
    out = putExp(out, charId, g, e, { ...x, layers });
  }
  return out;
}
// the strengths now (not keyed): show one expression alone (the setup shows the picked one), or none
export const showExp = (s: Scene, charId: Id, f: FFeat | null, e: string | null, w = 1) => setRig(s, charId, (r) => ({ ...r, fv: f && e ? { [`${f}.${e}`]: w } : {} }));
