// 🔄 Body 360 (ui/turnWindow.tsx, the same maker as the head's): what you change on a character's BODY turn. At any of the 8 turns
// (front, 3/4, side, 3/4 back, back and their left twins) a part can be moved, turned, sized (width and height) or hidden, and the parts can
// get another order. A move / turn / size belongs to the part's BONE: everything on that bone goes with it, and what hangs on it (the hand
// on the arm, the head on the chest) follows the move and the turn and stays on its joint - it does not take the size. Hide and order are
// per part. A left turn you did not set uses the right twin's, the other way round (the left arm takes what the right arm has there).
// Kept by bone id / part name (rig.bfix), so a character changed in its builder keeps it. The turn itself (the drawings at each angle)
// stays as drawn / generated; rig.ts puts these on top, on one smooth curve between the angles you set.
// The pad's places are the head maker's: x = -2 .. 2 (1 = 90 degrees, + right), y = 0.
import { affApply, affMul, type Aff } from "./geom";
import { boxInParent, type HXf } from "./head360";
import { nearestSlot, normView, rigOf, setRig, viewSide, type Bone, type Rig } from "./rig";
import type { Id, Scene, SceneNode } from "./types";
import { isSet, mirrorTurn, offsetAff, TURNS, vkey, type Full, type VOff } from "./views";

export interface BodyFix { vt?: Record<string, Record<string, VOff>>; hide?: Record<string, string[]>; order?: Partial<Record<number, string[]>>; take?: { fps: number; hx: number[]; hy: number[] } }      // vt: "turn:0" -> bone id -> offset; hide: "turn:0" -> part names; order: slot (0 / 45 / 90 / 135 / 180) -> part names, back to front
export const BODY_W = 100;      // one pad unit of a move = 100 character units (the head maker counts in head widths)
export const BODY_XS = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2], BODY_YS = [0];      // one row: the turn
export const bodyPoints = (): [number, number][] => BODY_YS.flatMap((y) => BODY_XS.map((x) => [x, y] as [number, number]));
/** a pad place -> the body's turn (degrees 0 .. 360) */
export const padTurn = (x: number) => normView(x * 90);
export const turnPad = (view: number) => { const v = normView(view); return v > 180 ? (v - 360) / 90 : v / 90; };
export const bodyKey = (x: number, _y = 0) => vkey(padTurn(x), 0);
export function bodyPointName(x: number, y: number): string {
  const a = Math.round(Math.abs(x) * 90), side = x < 0 ? " left" : " right", row = y > 0.5 ? " ↑" : y < -0.5 ? " ↓" : "";
  return (a === 0 ? "Front" : a === 180 ? "Back" : a === 45 ? "¾" + side : a === 90 ? "Side" + side : a === 135 ? "¾ back" + side : a + "°" + side) + row;
}
const first = (n: string) => n.charAt(0).toUpperCase() + n.slice(1).replace(/_/g, " ");
const ZERO: Full = { x: 0, y: 0, s: 1, sy: 1, r: 0, h: 0 }, full = (o: VOff): Full => ({ x: o.x ?? 0, y: o.y ?? 0, s: o.s ?? 1, sy: o.sy ?? o.s ?? 1, r: o.r ?? 0, h: 0 });
/** the other side's bone (same job, same place in its limb), itself for a bone in the middle */
export function twinBone(bones: Bone[], id: string): string {
  const b = bones.find((q) => q.id === id); if (!b || b.side === "C") return id; const other = b.side === "L" ? "R" : "L", depth = (q: Bone) => { let d = 0; for (let p = q.parent; p && d < 40; p = bones.find((z) => z.id === p)?.parent ?? null) d++; return d; };
  const c = bones.filter((q) => q.side === other && q.role === b.role && depth(q) === depth(b)), i = bones.filter((q) => q.side === b.side && q.role === b.role && depth(q) === depth(b)).indexOf(b);
  return (c[i] ?? c[0])?.id ?? id;
}
export const twinName = (n: string) => (/[_ ]R$/.test(n) ? n.slice(0, -1) + "L" : /[_ ]L$/.test(n) ? n.slice(0, -1) + "R" : /[_ ]r$/.test(n) ? n.slice(0, -1) + "l" : /[_ ]l$/.test(n) ? n.slice(0, -1) + "r" : n);
const K: (keyof Full)[] = ["x", "y", "s", "sy", "r"];
/** a bone's change at any turn: what you set at each of the 8 turns (nothing set = as drawn there), on one smooth curve through all 8
 *  (Catmull-Rom round the circle), so a change belongs to its angle and runs out toward the angles beside it */
export function boneOffset(f: BodyFix | undefined, bone: string, view: number): Full {
  if (!f?.vt) return ZERO; const at = (i: number): Full => { const o = f.vt![`${TURNS[((i % 8) + 8) % 8]}:0`]?.[bone]; return o ? full(o) : ZERO; };
  const v = normView(view) / 45, i = Math.floor(v + 1e-9) % 8, u = v - Math.floor(v + 1e-9), p1 = at(i); if (u < 1e-9) return p1; const p0 = at(i - 1), p2 = at(i + 1), p3 = at(i + 2);
  if (p0 === ZERO && p1 === ZERO && p2 === ZERO && p3 === ZERO) return ZERO; const u2 = u * u, u3 = u2 * u, o = { ...ZERO };
  for (const k of K) o[k] = 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
  return o;
}
/** is this part hidden at this turn (the nearest of the 8) */
export function bodyHidden(f: BodyFix | undefined, name: string, view: number): boolean {
  if (!f?.hide) return false; const t = ((Math.round(normView(view) / 45) * 45) % 360 + 360) % 360; return !!f.hide[`${t}:0`]?.includes(name);
}
/** every moved bone's matrix at this turn (the character's space): its own change round its joint, on top of what it hangs on.
 *  joint(id) = where the bone's joint is now; owns(id) = it has parts of its own (a forearm drawn in the arm's part goes with the arm) */
export function bodyMats(f: BodyFix | undefined, bones: Bone[], joint: (id: string) => [number, number] | null, owns: (id: string) => boolean, view: number): Map<string, Aff> | null {
  if (!f?.vt || !Object.keys(f.vt).length) return null; const out = new Map<string, Aff>(), rot = new Map<string, number>(), done = new Set<string>(), by = new Map(bones.map((b) => [b.id, b]));
  const I: Aff = [1, 0, 0, 1, 0, 0], go = (b: Bone, d = 0): void => {
    if (done.has(b.id) || d > 60) return; const par = b.parent ? by.get(b.parent) : undefined; if (par) go(par, d + 1); done.add(b.id);
    const Fp = par ? out.get(par.id) ?? I : I, rp = par ? rot.get(par.id) ?? 0 : 0, J = joint(b.id);
    if (!J || !owns(b.id)) { out.set(b.id, Fp); rot.set(b.id, rp); return; }      // drawn in the part above it: all of that part's change
    const o = boneOffset(f, b.id, view), Jp = affApply(Fp, J[0], J[1]), a = (rp * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const G: Aff = [c, s, -s, c, Jp[0] - (c * J[0] - s * J[1]), Jp[1] - (s * J[0] + c * J[1])];      // what it hangs on: turned with it, its joint where that part's change puts it
    out.set(b.id, affMul(G, offsetAff(o, J[0], J[1]))); rot.set(b.id, rp + o.r);
  };
  bones.forEach((b) => go(b));
  for (const [k, m] of out) if (Math.abs(m[0] - 1) < 1e-9 && Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9 && Math.abs(m[3] - 1) < 1e-9 && Math.abs(m[4]) < 1e-9 && Math.abs(m[5]) < 1e-9) out.delete(k);
  return out.size ? out : null;
}
/** the parts of the body (the character's own children that hang on a bone), back to front as the scene has them */
export function bodyParts(s: Scene, id: Id): { name: string; label: string; node: Id; bone: string }[] {
  const ch = s.nodes[id] as (SceneNode & { children?: Id[] }) | undefined, r = rigOf(ch); if (!ch || !r) return []; const on = new Map(r.parts.map((p) => [p.node, p.bone])), seen = new Set<string>(), out: { name: string; label: string; node: Id; bone: string }[] = [];
  for (const c of ch.children ?? []) { const n = s.nodes[c], b = on.get(c); if (!n || !b || seen.has(n.name)) continue; seen.add(n.name); out.push({ name: n.name, label: first(n.name), node: c, bone: b }); }
  return out;
}
/** the character alone, at rest, turned to a pad place */
export function bodyPosed(s: Scene, id: Id, x: number, y: number): Scene {
  return setRig(s, id, (r) => ({ ...r, view: padTurn(x), pitch: y, pose: {}, fw: {}, z: {}, vo: {}, root: undefined, pins: undefined, m3: undefined, fv: {}, hx: 0, hy: 0 }));
}
export interface BodyAt { box: Record<string, [number, number, number, number]>; order: string[]; hide: Record<string, boolean> }
/** every part's box (the character's space, as it is drawn there with your changes), the order back to front, and what is hidden. `p` = bodyPosed(...) */
export function bodyAt(p: Scene, id: Id): BodyAt {
  const out: BodyAt = { box: {}, order: [], hide: {} }, ch = p.nodes[id] as (SceneNode & { children?: Id[] }) | undefined, r = rigOf(ch); if (!ch || !r) return out; const on = new Set(r.parts.map((q) => q.node)), get = (q: Id) => p.nodes[q];
  for (const c of ch.children ?? []) { const n = p.nodes[c]; if (!n || !on.has(c) || out.box[n.name]) continue; const mine = bodyHidden(r.bfix, n.name, r.view); if (!n.visible && !mine) continue;      // (a part the turn itself does not show here is not in the list)
    const b = boxInParent(get, n); if (!b) continue; out.box[n.name] = [b.x0, b.y0, b.x1, b.y1]; out.order.push(n.name); out.hide[n.name] = mine; }
  return out;
}
const toXf = (o: Full, h: boolean): Required<Pick<HXf, "x" | "y" | "r" | "sx" | "sy" | "h">> => ({ x: o.x / BODY_W, y: o.y / BODY_W, r: o.r, sx: o.s, sy: o.sy, h: h ? 1 : 0 });
const boneOf = (r: Rig, s: Scene, id: Id, name: string) => { const ch = s.nodes[id] as SceneNode & { children?: Id[] }; for (const p of r.parts) if (s.nodes[p.node]?.name === name && ch.children?.includes(p.node)) return p.bone; return null; };
/** a part's change at a pad place, as the head maker counts (also where it is only blended from the angles beside it) */
export function bodyValue(s: Scene, id: Id, name: string, x: number): ReturnType<typeof toXf> {
  const r = rigOf(s.nodes[id]), b = r ? boneOf(r, s, id, name) : null; if (!r || !b) return toXf(ZERO, false);
  return toXf(boneOffset(r.bfix, b, padTurn(x)), bodyHidden(r.bfix, name, padTurn(x)));
}
const R2 = (v: number, k = 100) => Math.round(v * k) / k;
/** set a part's change at a point (a pad key "x:y"): move / turn / size go to its bone, hide to the part */
export function setBodyXf(s: Scene, id: Id, key: string, name: string, o: HXf): Scene {
  const r = rigOf(s.nodes[id]), b = r ? boneOf(r, s, id, name) : null; if (!r || !b) return s; const [x] = key.split(":").map(Number), k = bodyKey(x), f = r.bfix ?? {};
  const v: VOff = { x: R2((o.x ?? 0) * BODY_W), y: R2((o.y ?? 0) * BODY_W), r: R2(o.r ?? 0), s: R2(o.sx ?? 1, 1000), sy: R2(o.sy ?? o.sx ?? 1, 1000) }, row = { ...(f.vt?.[k] ?? {}) };
  if (isSet(v)) row[b] = v; else delete row[b];
  const vt = { ...(f.vt ?? {}) }; if (Object.keys(row).length) vt[k] = row; else delete vt[k];
  const hid = bodyHidden(f, name, padTurn(x)), want = (o.h ?? 0) >= 0.5, hide = { ...(f.hide ?? {}) };
  if (hid !== want) { const base = hide[k] ?? []; hide[k] = want ? [...new Set([...base, name])] : base.filter((q) => q !== name); if (!hide[k].length) delete hide[k]; }
  return setBodyFix(s, id, { ...f, vt, hide });
}
const slotOf = (x: number) => nearestSlot(viewSide(padTurn(x)).a);
export function resetBodyPoint(s: Scene, id: Id, key: string, name?: string): Scene {
  const r = rigOf(s.nodes[id]); if (!r) return s; const [x] = key.split(":").map(Number), k = bodyKey(x), f = r.bfix ?? {}, vt = { ...(f.vt ?? {}) }, hide = { ...(f.hide ?? {}) }, order = { ...(f.order ?? {}) };
  if (name) { const b = boneOf(r, s, id, name), row = { ...(vt[k] ?? {}) }; if (b) delete row[b]; if (Object.keys(row).length) vt[k] = row; else delete vt[k]; if (hide[k]) { hide[k] = hide[k].filter((q) => q !== name); if (!hide[k].length) delete hide[k]; } }
  else { delete vt[k]; delete hide[k]; delete order[slotOf(x)]; }
  return setBodyFix(s, id, { ...f, vt, hide, order });
}
export function setBodyOrder(s: Scene, id: Id, key: string, names: string[]): Scene { const f = bodyFixOf(s, id), [x] = key.split(":").map(Number); return setBodyFix(s, id, { ...f, order: { ...(f.order ?? {}), [slotOf(x)]: names } }); }
/** this point onto its left / right twin: every bone's change goes to its twin bone, the other way round */
export function mirrorBodyPoint(s: Scene, id: Id, key: string): Scene {
  const r = rigOf(s.nodes[id]); if (!r) return s; const [x] = key.split(":").map(Number), t = padTurn(x), mt = mirrorTurn(t), k = `${t}:0`, mk = `${mt}:0`; if (mt === t) return s; const f = r.bfix ?? {}, vt = { ...(f.vt ?? {}) }, hide = { ...(f.hide ?? {}) }, dst: Record<string, VOff> = {};
  for (const [b, o0] of Object.entries(f.vt?.[k] ?? {})) { const o = full(o0); dst[twinBone(r.bones, b)] = { x: R2(-o.x), y: R2(o.y), r: R2(-o.r), s: R2(o.s, 1000), sy: R2(o.sy, 1000) }; }
  if (Object.keys(dst).length) vt[mk] = dst; else delete vt[mk]; if (hide[k]) hide[mk] = hide[k].map(twinName); else delete hide[mk];
  return setBodyFix(s, id, { ...f, vt, hide });
}
/** this point made from the two angles beside it (half way between them) */
export function averageBodyPoint(s: Scene, id: Id, key: string): Scene {
  const f = bodyFixOf(s, id), [x] = key.split(":").map(Number), t = padTurn(x), k = `${t}:0`, a = f.vt?.[`${normView(t - 45)}:0`] ?? {}, b = f.vt?.[`${normView(t + 45)}:0`] ?? {}, row: Record<string, VOff> = {};
  for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) { const A = a[q] ? full(a[q]) : ZERO, B = b[q] ? full(b[q]) : ZERO, v: VOff = { x: R2((A.x + B.x) / 2), y: R2((A.y + B.y) / 2), r: R2((A.r + B.r) / 2), s: R2((A.s + B.s) / 2, 1000), sy: R2((A.sy + B.sy) / 2, 1000) }; if (isSet(v)) row[q] = v; }
  const vt = { ...(f.vt ?? {}) }; if (Object.keys(row).length) vt[k] = row; else delete vt[k]; return setBodyFix(s, id, { ...f, vt });
}
/** the points that hold a change of yours (the pad's pink dots, the cards' pencil) */
export function bodyEdited(f: BodyFix | undefined): Record<string, string[]> {
  const out: Record<string, string[]> = {}; for (const [x, y] of bodyPoints()) { const k = bodyKey(x), names = [...Object.keys(f?.vt?.[k] ?? {}), ...(f?.hide?.[k]?.length ? ["hide"] : [])]; if (f?.order?.[slotOf(x)]) names.push("order"); if (names.length) out[`${+x.toFixed(2)}:${+y.toFixed(2)}`] = names; }
  return out;
}
function clean(f: BodyFix): BodyFix { const out: BodyFix = {}; if (f.vt && Object.keys(f.vt).length) out.vt = f.vt; if (f.hide && Object.keys(f.hide).length) out.hide = f.hide; if (f.order && Object.keys(f.order).length) out.order = f.order; if (f.take) out.take = f.take; return out; }
export const bodyFixOf = (s: Scene, id: Id): BodyFix => rigOf(s.nodes[id])?.bfix ?? {};
export const setBodyFix = (s: Scene, id: Id, f0: BodyFix): Scene => { const f = clean(f0); return setRig(s, id, (r): Rig => { const { bfix: _b, ...rest } = r; void _b; return Object.keys(f).length ? { ...rest, bfix: f } : (rest as Rig); }); };
