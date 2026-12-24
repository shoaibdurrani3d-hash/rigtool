// 360 Creator for the body (owner 2026-12-24, mockup "Character System"): hand edits per part and per angle ON TOP of the sliders. They are
// kept apart from the drawings (moves in body heights, bends in the part's box), so any slider can still change and the edits stay.
//   - Transform: move / turn / size round the part's joint. An arm carries its forearm and hand, a leg its shin and foot (as bones do); the
//     joints move too (each bone's rest in that angle), so the character bends in the right place afterwards.
//   - Deform: a 2x2 / 3x3 / 4x4 lattice over the part; Points: pull the outline at a place, soft round it.
//   - Targets: every edit belongs to Base or to a body-morph end (Heavy / Thin / Muscle) and fades in with that slider.
//   - Layer order per angle, and strokes drawn onto a part in one angle.
// Everything works on the layers of bodyRigDef (the same points in every angle), so turning still blends point by point.
import { latticeAt } from "../head360";
import type { Slot } from "../rig";
import { prj, type V3 } from "./geom3";
import type { BodyParams } from "./params";
import type { StandIn } from "./standin";
import type { P2 } from "./shape2";

export type EditTarget = "base" | "heavy" | "thin" | "muscle";
export const EDIT_TARGETS: EditTarget[] = ["base", "heavy", "thin", "muscle"];
export interface PartEdit { x?: number; y?: number; r?: number; sx?: number; sy?: number; h?: 1; grid?: 2 | 3 | 4; dv?: number[]; pts?: [number, number, number, number][] }      // x, y in body heights; r deg; pts = place (u, v) and pull (du, dv) in the part's box
export interface DrawStroke { part: string; v: Slot; pts: P2[]; col: string; w: number }      // pts in the part's box, w in body heights
export interface BodyEdits { t?: Partial<Record<EditTarget, Partial<Record<Slot, Record<string, PartEdit>>>>>; order?: Partial<Record<Slot, string[]>>; draw?: DrawStroke[]; turn?: Record<string, "sprite"> }

export interface PartInfo { key: string; label: string; layer: string; joint: string; end?: string; child?: string; sd?: "R" | "L" }
const limb = (s: "R" | "L"): PartInfo[] => [
  { key: `ua${s}`, label: `Upper arm ${s}`, layer: `arm${s}`, joint: `ua${s}`, end: `fa${s}`, child: `fa${s}`, sd: s }, { key: `fa${s}`, label: `Forearm ${s}`, layer: `arm${s}`, joint: `fa${s}`, end: `ha${s}`, child: `ha${s}`, sd: s },
  { key: `ha${s}`, label: `Hand ${s}`, layer: `hand${s}`, joint: `ha${s}`, sd: s },
];
const leg = (s: "R" | "L"): PartInfo[] => [
  { key: `th${s}`, label: `Thigh ${s}`, layer: `leg${s}`, joint: `th${s}`, end: `sh${s}`, child: `sh${s}`, sd: s }, { key: `sh${s}`, label: `Shin ${s}`, layer: `leg${s}`, joint: `sh${s}`, end: `ft${s}`, child: `ft${s}`, sd: s },
  { key: `ft${s}`, label: `Foot ${s}`, layer: `shoe${s}`, joint: `ft${s}`, sd: s },
];
export const PARTS: PartInfo[] = [
  { key: "head", label: "Head", layer: "head", joint: "head" }, { key: "neck", label: "Neck", layer: "neck", joint: "neck" }, { key: "torso", label: "Torso", layer: "torso", joint: "chest" },
  ...limb("R"), ...limb("L"), { key: "hips", label: "Hips", layer: "torso", joint: "hips" }, { key: "skirt", label: "Skirt", layer: "skirt", joint: "hips" }, ...leg("R"), ...leg("L"),
];
export const PART_BY: Record<string, PartInfo> = Object.fromEntries(PARTS.map((p) => [p.key, p]));
/** what carries a part (as bones do): moved, turned with it; its own size stays */
const CARRIED: Record<string, string> = { torso: "hips", neck: "torso", head: "neck", uaR: "torso", uaL: "torso", thR: "hips", thL: "hips", skirt: "hips" };
export const parentOf = (key: string): string | null => CARRIED[key] ?? PARTS.find((q) => q.child === key)?.key ?? null;
/** the layers (what is in front of what), for the order list */
export const LAYER_LABEL: Record<string, string> = { head: "Head", hair: "Hair (behind)", neck: "Neck", torso: "Torso + hips", skirt: "Skirt", armR: "Arm R", armL: "Arm L", handR: "Hand R", handL: "Hand L", legR: "Leg R", legL: "Leg L", shoeR: "Foot R", shoeL: "Foot L" };

// ---- 2 x 3 matrices as (a, b, c, d, e, f) ----
type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0], RAD = Math.PI / 180;
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const applyM = (m: M, p: P2): P2 => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export const invM = (m: M): M => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const rot = (deg: number): M => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [c, s, -s, c, 0, 0]; };
const about = (p: P2, m: M): M => mul([1, 0, 0, 1, p[0], p[1]], mul(m, [1, 0, 0, 1, -p[0], -p[1]]));
const sst = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a || 1e-9))); return t * t * (3 - 2 * t); };

/** how much each target counts with the body morph now */
export const targetWeights = (P: BodyParams): Record<EditTarget, number> => { const f = ((P.morph?.fat ?? 50) - 50) / 50, m = ((P.morph?.muscle ?? 50) - 50) / 50; return { base: 1, heavy: Math.max(0, f), thin: Math.max(0, -f), muscle: Math.max(0, m) }; };
interface Eff { x: number; y: number; r: number; sx: number; sy: number; h: boolean; bends: { e: PartEdit; w: number }[] }
/** a part's edits in one angle, all targets together */
export function effOf(P: BodyParams, v: Slot, key: string): Eff | null {
  const T = P.edits?.t; if (!T) return null; const W = targetWeights(P); let o: Eff | null = null;
  for (const t of EDIT_TARGETS) { const e = T[t]?.[v]?.[key], w = W[t]; if (!e || w <= 1e-6) continue; o ??= { x: 0, y: 0, r: 0, sx: 1, sy: 1, h: false, bends: [] };
    o.x += (e.x ?? 0) * w; o.y += (e.y ?? 0) * w; o.r += (e.r ?? 0) * w; o.sx *= 1 + ((e.sx ?? 1) - 1) * w; o.sy *= 1 + ((e.sy ?? 1) - 1) * w; if (e.h && w > 0.5) o.h = true; if (e.dv?.some((q) => q) || e.pts?.length) o.bends.push({ e, w }); }
  return o;
}
export interface Box2 { x0: number; y0: number; x1: number; y1: number }
const boxOf = (pts: P2[]): Box2 | null => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 >= x0 ? { x0, y0, x1, y1 } : null; };

/** one angle's edits, ready to use on points */
export interface ViewEdit {
  joint: (id: string) => P2;                         // a joint after the edits
  joint0: (id: string) => P2;                        // ... before them
  M: (key: string) => M;                             // a part's whole move (its own + what its parents give it)
  box: (key: string) => Box2 | null;                 // the part's box before the edits
  point: (layer: string, p: P2) => P2;
  weight: (key: string, p: P2) => number;            // how much a point of its layer belongs to the part
  hidden: (key: string) => boolean;
  turn: (key: string) => number;                     // how far its parents have turned it (deg): a move on the page -> a move in its own directions
}
/** `outline(layer)` = the points of a layer's drawing in this angle before the edits (for the parts' boxes) */
export function viewEdit(P: BodyParams, S: StandIn, v: Slot, outline: (layer: string) => P2[]): ViewEdit {
  const j0 = (id: string): P2 => { const q = S.joints[id] as V3 | undefined; if (!q) return [0, 0]; const p = prj(q, v); return [p.x, p.y]; }, eff = new Map(PARTS.map((q) => [q.key, effOf(P, v, q.key)]));
  const own = (q: PartInfo): M => { const e = eff.get(q.key); if (!e) return I; const J = j0(q.joint); let L: M = [e.sx, 0, 0, e.sy, 0, 0];
    if (q.end) { const E = j0(q.end), a = (Math.atan2(E[1] - J[1], E[0] - J[0]) * 180) / Math.PI - 90; L = mul(rot(a), mul(L, rot(-a))); }      // a limb: X = thickness, Y = length along the bone
    return mul([1, 0, 0, 1, e.x * P.H, e.y * P.H], about(J, mul(rot(e.r), L))); };
  const TM = new Map<string, M>(), whole = (key: string): M => { const had = TM.get(key); if (had) return had; const q = PART_BY[key], up = parentOf(key); let F = I; if (up) { const J1 = j0(q.joint), to = applyM(whole(up), J1); F = mul([1, 0, 0, 1, to[0], to[1]], mul(rot(turnOf(key)), [1, 0, 0, 1, -J1[0], -J1[1]])); } const m = mul(F, own(q)); TM.set(key, m); return m; };      // a part is carried by its parent: moved and turned, not stretched
  const turnOf = (key: string): number => { let a = 0; for (let q = parentOf(key); q; q = parentOf(q)) a += eff.get(q)?.r ?? 0; return a; }; for (const q of PARTS) whole(q.key);
  const weight = (key: string, p: P2): number => { const q = PART_BY[key];
    if (/^(arm|leg)/.test(q.layer)) { const s = q.sd!, arm = q.layer.startsWith("arm"), A = j0(arm ? `ua${s}` : `th${s}`), B = j0(arm ? `fa${s}` : `sh${s}`), C = j0(arm ? `ha${s}` : `ft${s}`), L = Math.hypot(C[0] - A[0], C[1] - A[1]) || 1, d = ((p[0] - B[0]) * (C[0] - A[0]) + (p[1] - B[1]) * (C[1] - A[1])) / L, w = Math.max(2, (arm ? P.arm.w[2] : P.leg.w[2]) * 0.7), k = sst(-w, w, d); return key.startsWith("fa") || key.startsWith("sh") ? k : 1 - k; }
    if (q.layer === "torso") { const k = sst(S.shY + 0.5 * S.T, S.shY + 0.82 * S.T, p[1]); return key === "hips" ? k : 1 - k; }
    return 1; };
  const boxes = new Map<string, Box2 | null>(), box = (key: string) => { if (!boxes.has(key)) boxes.set(key, boxOf(outline(PART_BY[key].layer).filter((p) => weight(key, p) > 0.5))); return boxes.get(key)!; };
  const bend = (key: string, p: P2): P2 => { const e = eff.get(key), b = e?.bends.length ? box(key) : null; if (!e || !b) return p; const w = b.x1 - b.x0 || 1, h = b.y1 - b.y0 || 1; let [x, y] = p;
    for (const { e: q, w: k } of e.bends) { const u = (x - b.x0) / w, t = (y - b.y0) / h; let dx = 0, dy = 0;
      if (q.dv?.length) { const m = latticeAt(q.grid ?? 3, q.dv, Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, t))); dx += m[0]; dy += m[1]; }
      const rad = PULL_R * Math.max(w, h); for (const [pu, pv, du, dv] of q.pts ?? []) { const g = Math.exp(-((((u - pu) * w) / rad) ** 2 + (((t - pv) * h) / rad) ** 2)); dx += du * g; dy += dv * g; }
      x += dx * w * k; y += dy * h * k; }
    return [x, y]; };
  const of = new Map<string, string[]>(); for (const q of PARTS) of.set(q.layer, [...(of.get(q.layer) ?? []), q.key]);
  const point = (layer: string, p: P2): P2 => { let x = 0, y = 0, tw = 0; for (const key of of.get(layer) ?? []) { const w = weight(key, p); if (w <= 1e-6) continue; const q = applyM(TM.get(key)!, bend(key, p)); x += q[0] * w; y += q[1] * w; tw += w; } return tw ? [x / tw, y / tw] : p; };
  const partOfJoint: Record<string, string> = Object.fromEntries(PARTS.filter((q) => q.key !== "skirt").map((q) => [q.joint, q.key]));
  return { joint: (id) => { const k = id === "headTop" ? "head" : partOfJoint[id]; return k ? applyM(TM.get(k)!, j0(id)) : j0(id); }, joint0: j0, M: (k) => TM.get(k) ?? I, box, point, weight, hidden: (k) => !!eff.get(k)?.h, turn: turnOf };
}
export const PULL_R = 0.16;      // how soft a pulled point is (part of the box's longer side)
export const hasEdits = (P: BodyParams): boolean => !!P.edits && (Object.values(P.edits.t ?? {}).some((a) => Object.values(a ?? {}).some((b) => Object.keys(b ?? {}).length)) || !!P.edits.draw?.length);

// ---- changing them ----
const tidy = (e: PartEdit): PartEdit | null => { const o: PartEdit = {}, r = (v: number) => Math.round(v * 1e5) / 1e5; if (e.x) o.x = r(e.x); if (e.y) o.y = r(e.y); if (e.r) o.r = r(e.r); if (e.sx !== undefined && Math.abs(e.sx - 1) > 1e-6) o.sx = r(e.sx); if (e.sy !== undefined && Math.abs(e.sy - 1) > 1e-6) o.sy = r(e.sy); if (e.h) o.h = 1; if (e.dv?.some((q) => Math.abs(q) > 1e-6)) { o.grid = e.grid ?? 3; o.dv = e.dv.map(r); } if (e.pts?.length) o.pts = e.pts.map((q) => q.map(r) as typeof q); return Object.keys(o).length ? o : null; };
export const getEdit = (P: BodyParams, t: EditTarget, v: Slot, key: string): PartEdit => P.edits?.t?.[t]?.[v]?.[key] ?? {};
export function setEdit(P: BodyParams, t: EditTarget, v: Slot, key: string, f: (e: PartEdit) => PartEdit | null): BodyParams {
  const T = P.edits?.t ?? {}, V = T[t]?.[v] ?? {}, n = f(V[key] ?? {}), e = n && tidy(n), row = { ...V }; if (e) row[key] = e; else delete row[key];
  return { ...P, edits: { ...(P.edits ?? {}), t: { ...T, [t]: { ...(T[t] ?? {}), [v]: row } } } };
}
/** 0 = as made by the sliders, 1 = edited here */
export const isEdited = (P: BodyParams, v: Slot, key: string): boolean => EDIT_TARGETS.some((t) => !!P.edits?.t?.[t]?.[v]?.[key]) || !!P.edits?.draw?.some((d) => d.v === v && d.part === key);
export function clearEdits(P: BodyParams, v: Slot | null, key: string | null): BodyParams {
  let Q = P; for (const t of EDIT_TARGETS) for (const a of [0, 45, 90, 135, 180] as Slot[]) if (v === null || a === v) for (const k of Object.keys(P.edits?.t?.[t]?.[a] ?? {})) if (!key || k === key) Q = setEdit(Q, t, a, k, () => null);
  const E = Q.edits; if (!E) return Q; const draw = E.draw?.filter((d) => !((v === null || d.v === v) && (!key || d.part === key))), order = v === null && !key ? undefined : key ? E.order : Object.fromEntries(Object.entries(E.order ?? {}).filter(([a]) => +a !== v));
  return { ...Q, edits: { ...E, draw: draw?.length ? draw : undefined, order } };
}
/** ⚡ From the front: this part's front edits in the other angles too (a sideways move narrows as the body turns, sizes and bends stay) */
export function fromFront(P: BodyParams, key: string): BodyParams {
  let Q = P; for (const t of EDIT_TARGETS) { const e = P.edits?.t?.[t]?.[0]?.[key]; if (!e) continue; for (const v of [45, 90, 135, 180] as Slot[]) { const c = Math.cos(v * RAD); Q = setEdit(Q, t, v, key, () => ({ ...e, x: (e.x ?? 0) * c, r: (e.r ?? 0) * c, dv: e.dv?.map((q, i) => (i % 2 ? q : q * c)), pts: e.pts?.map(([a, b, x, y]) => [c < 0 ? 1 - a : a, b, x * c, y]) })); } }
  return Q;
}
export const mirrorKey = (k: string): string => (/R$/.test(k) ? k.slice(0, -1) + "L" : /L$/.test(k) ? k.slice(0, -1) + "R" : k);
/** ⇋ onto the other side: front and back mirrored in place; in the turned angles both sides are seen from the same side, so the edit goes over as it is */
export function mirrorEdits(P: BodyParams, key: string): BodyParams {
  const to = mirrorKey(key); let Q = P; if (to === key) return P;
  for (const t of EDIT_TARGETS) for (const v of [0, 45, 90, 135, 180] as Slot[]) { const e = P.edits?.t?.[t]?.[v]?.[key], m = v === 0 || v === 180 ? -1 : 1, n = e?.grid ?? 3;
    Q = setEdit(Q, t, v, to, () => (e ? { ...e, x: (e.x ?? 0) * m, r: (e.r ?? 0) * m, dv: e.dv && (m < 0 ? Array.from({ length: n * n }, (_, i) => { const q = Math.floor(i / n) * n + (n - 1 - (i % n)); return [-e.dv![q * 2], e.dv![q * 2 + 1]]; }).flat() : e.dv), pts: e.pts?.map(([a, b, x, y]) => (m < 0 ? [1 - a, b, -x, y] : [a, b, x, y])) } : null)); }
  return Q;
}
/** the layer order of an angle: the saved one, with parts it does not know at their usual place */
export function orderWith(def: string[], own: string[] | undefined): string[] {
  if (!own?.length) return def; const out = own.filter((k, i) => def.includes(k) && own.indexOf(k) === i);
  def.forEach((k, i) => { if (out.includes(k)) return; let at = 0; for (let j = i - 1; j >= 0; j--) { const q = out.indexOf(def[j]); if (q >= 0) { at = q + 1; break; } } out.splice(at, 0, k); }); return out;
}
/** edits from a file: numbers only */
export function cleanEdits(v: unknown): BodyEdits | undefined {
  const o = v as BodyEdits | undefined; if (!o || typeof o !== "object") return undefined; const N = (q: unknown): q is number => typeof q === "number" && isFinite(q), out: BodyEdits = {}; let P = { edits: undefined } as unknown as BodyParams;
  for (const t of EDIT_TARGETS) for (const a of [0, 45, 90, 135, 180] as Slot[]) for (const [k, e] of Object.entries(o.t?.[t]?.[a] ?? {})) { if (!PART_BY[k] || !e || typeof e !== "object") continue; const g = e.grid === 2 || e.grid === 3 || e.grid === 4 ? e.grid : 3;
    P = setEdit(P, t, a, k, () => ({ ...(N(e.x) ? { x: e.x } : {}), ...(N(e.y) ? { y: e.y } : {}), ...(N(e.r) ? { r: e.r } : {}), ...(N(e.sx) ? { sx: e.sx } : {}), ...(N(e.sy) ? { sy: e.sy } : {}), ...(e.h ? { h: 1 as const } : {}), ...(Array.isArray(e.dv) && e.dv.length === g * g * 2 && e.dv.every(N) ? { grid: g, dv: e.dv } : {}), ...(Array.isArray(e.pts) ? { pts: e.pts.filter((q) => Array.isArray(q) && q.length === 4 && q.every(N)) } : {}) })); }
  if (P.edits?.t) out.t = P.edits.t;
  if (o.order) { const r = Object.fromEntries(Object.entries(o.order).filter(([a, l]) => [0, 45, 90, 135, 180].includes(+a) && Array.isArray(l)).map(([a, l]) => [a, (l as string[]).filter((k) => k in LAYER_LABEL)])); if (Object.keys(r).length) out.order = r; }
  if (Array.isArray(o.draw)) { const d = o.draw.filter((q) => q && PART_BY[q.part] && [0, 45, 90, 135, 180].includes(q.v) && Array.isArray(q.pts) && q.pts.length > 1 && q.pts.every((x) => Array.isArray(x) && x.length === 2 && x.every(N)) && /^#[0-9a-f]{6}$/i.test(q.col) && N(q.w)); if (d.length) out.draw = d; }
  if (o.turn) { const t = Object.fromEntries(Object.entries(o.turn).filter(([k, q]) => PART_BY[k] && q === "sprite")) as BodyEdits["turn"]; if (Object.keys(t!).length) out.turn = t; }
  return Object.keys(out).length ? out : undefined;
}
