// F2 (owner 2026-12-12, face mockup sheet F2 = Cartoon Animator's 360 Head Creator): the head turns on its own (rig.hx left / right,
// rig.hy up / down, both keyable) and every head layer (F1: the head's parts and their own layers) gets its own Transform (move, turn,
// size, width / height, hide) and the layer order at ANGLE POINTS on a pad. Between points it blends by itself (bilinear in the pad cell).
// Pad: x -1 (left) .. 1 (right), y -1 (down) .. 1 (up); Full 360 adds x up to ±2 (±1 = the profile, ±2 = the back; +2 and -2 are the
// same back view). Layouts: Quick (4 directions), 9 points, 25 points, Full 360.
// A point not set: on the middle row / column it is the in-between of the set points beside it (the front is the drawing as it is);
// a corner is the sum of its row's and column's moves (what Quick setup fills in). Layer order: the nearest point with an order (else the
// drawing's own order). Pure maths + the pass applyRigs runs (no UI).
import type { Id, SceneNode, Transform } from "./types";
import { affApply, affInv, affMul, affOf, geomBox, type Aff } from "./geom";

export type HLayout = "quick" | "9" | "25" | "full";
export interface HXf { x?: number; y?: number; r?: number; sx?: number; sy?: number; h?: number }      // move (head units), turn (deg), width / height (1 = as drawn), hide (1)
export interface HPoint { xf?: Record<Id, HXf>; order?: Record<Id, Id[]> }      // order: container (a head part, or the character) -> its children, back to front
export interface QuickSet { r: number; u: number; l: number; d: number; mask: boolean; layer: boolean }
export interface Head360 { layout: HLayout; frame: Id; pts: Record<string, HPoint>; quick?: QuickSet }      // frame = the head part holding the Face (the moves are in its space)
export const QUICK_DEFAULT: QuickSet = { r: 40, u: 30, l: 40, d: 15, mask: true, layer: true };      // Cartoon Animator's defaults

export const padXs = (l: HLayout): number[] => (l === "25" ? [-1, -0.5, 0, 0.5, 1] : l === "full" ? [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2] : [-1, 0, 1]);
export const padYs = (l: HLayout): number[] => (l === "25" || l === "full" ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1]);
export const padPoints = (l: HLayout): [number, number][] => l === "quick" ? [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] : padYs(l).flatMap((y) => padXs(l).map((x) => [x, y] as [number, number]));
export const pkey = (x: number, y: number) => `${+x.toFixed(2)}:${+y.toFixed(2)}`;
export const pparse = (k: string): [number, number] => { const [a, b] = k.split(":").map(Number); return [a, b]; };
export const padRange = (l: HLayout) => (l === "full" ? 2 : 1);

export interface Full { x: number; y: number; r: number; sx: number; sy: number; h: number }
export const ZERO: Full = { x: 0, y: 0, r: 0, sx: 1, sy: 1, h: 0 };
export const full = (o: HXf | undefined): Full => ({ x: o?.x ?? 0, y: o?.y ?? 0, r: o?.r ?? 0, sx: o?.sx ?? 1, sy: o?.sy ?? 1, h: o?.h ?? 0 });
export const isZero = (o: Full) => Math.abs(o.x) < 1e-6 && Math.abs(o.y) < 1e-6 && Math.abs(o.r) < 1e-6 && Math.abs(o.sx - 1) < 1e-6 && Math.abs(o.sy - 1) < 1e-6 && o.h < 1e-6;
export const lerpF = (a: Full, b: Full, u: number): Full => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, r: a.r + (b.r - a.r) * u, sx: a.sx + (b.sx - a.sx) * u, sy: a.sy + (b.sy - a.sy) * u, h: a.h + (b.h - a.h) * u });
const sumF = (a: Full, b: Full): Full => ({ x: a.x + b.x, y: a.y + b.y, r: a.r + b.r, sx: a.sx * b.sx, sy: a.sy * b.sy, h: Math.min(1, a.h + b.h) });      // a corner = its row's move + its column's move

// the set value of a layer at a grid point (Full 360: the back at +2 and -2 is one view)
function own(h: Head360, id: Id, x: number, y: number): Full | null {
  const o = h.pts[pkey(x, y)]?.xf?.[id]; if (o) return full(o);
  if (h.layout === "full" && Math.abs(x) === 2) { const q = h.pts[pkey(-x, y)]?.xf?.[id]; if (q) return full(q); }
  return null;
}
// along a line of grid values (some set): between the set ones beside v; past the last one = hold it
function alongLine(vals: [number, Full][], v: number): Full {
  const lo = [...vals].filter(([t]) => t <= v + 1e-9).pop(), hi = vals.find(([t]) => t >= v - 1e-9);
  if (lo && hi) return lo[0] === hi[0] ? lo[1] : lerpF(lo[1], hi[1], (v - lo[0]) / (hi[0] - lo[0]));
  return (lo ?? hi)![1];
}
// a layer's value at a GRID point (set, or derived as above)
export function gridValue(h: Head360, id: Id, x: number, y: number): Full {
  const o = own(h, id, x, y); if (o) return o;
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return ZERO;
  const xs = padXs(h.layout), ys = padYs(h.layout);
  const axisX = (xv: number) => { const set = xs.map((t) => [t, Math.abs(t) < 1e-9 ? ZERO : own(h, id, t, 0)] as [number, Full | null]).filter((q): q is [number, Full] => !!q[1]); return alongLine(set, xv); };
  const axisY = (yv: number) => { const set = ys.map((t) => [t, Math.abs(t) < 1e-9 ? ZERO : own(h, id, 0, t)] as [number, Full | null]).filter((q): q is [number, Full] => !!q[1]); return alongLine(set, yv); };
  if (Math.abs(y) < 1e-9) return axisX(x);
  if (Math.abs(x) < 1e-9) return axisY(y);
  // a point off the middle lines: along its own row, between its middle point (the column's value) and a set point further out; with
  // no set point further out it is the sum of its row's and column's moves (what Quick setup fills in)
  const row = xs.map((t) => [t, Math.abs(t) < 1e-9 ? axisY(y) : own(h, id, t, y)] as [number, Full | null]).filter((q): q is [number, Full] => !!q[1]);
  const inner = x > 0 ? row.filter(([t]) => t >= 0 && t <= x).pop()! : row.find(([t]) => t <= 0 && t >= x)!, outer = x > 0 ? row.find(([t]) => t >= x) : row.filter(([t]) => t <= x).pop();
  if (outer && inner && outer[0] !== inner[0]) return lerpF(inner[1], outer[1], (x - inner[0]) / (outer[0] - inner[0]));
  return sumF(axisX(x), axisY(y));
}
// the value at any pad position (bilinear in its cell)
export function xfAt(h: Head360, id: Id, hx: number, hy: number): Full {
  const xs = padXs(h.layout), ys = padYs(h.layout), R = padRange(h.layout);
  const x = Math.max(-R, Math.min(R, hx)), y = Math.max(-1, Math.min(1, hy));
  const cell = (v: number[], q: number) => { let i = 0; while (i < v.length - 2 && q > v[i + 1]) i++; return [v[i], v[i + 1], (q - v[i]) / (v[i + 1] - v[i])] as const; };
  const [x0, x1, u] = cell(xs, x), [y0, y1, w] = cell(ys, y);
  const a = lerpF(gridValue(h, id, x0, y0), gridValue(h, id, x1, y0), u), b = lerpF(gridValue(h, id, x0, y1), gridValue(h, id, x1, y1), u);
  return lerpF(a, b, w);
}
// the layer order of a container at a pad position: the nearest point that has one (else null = the drawing's own order)
export function orderAt(h: Head360, container: Id, hx: number, hy: number): Id[] | null {
  let best: Id[] | null = null, bd = Math.hypot(hx, hy) - 1e-6;      // the front (the drawing) wins a tie
  for (const [k, p] of Object.entries(h.pts)) { const o = p.order?.[container]; if (!o) continue; const [x, y] = pparse(k); for (const xx of h.layout === "full" && Math.abs(x) === 2 ? [x, -x] : [x]) { const d = Math.hypot(hx - xx, hy - y); if (d < bd) { bd = d; best = o; } } }
  return best;
}
// every layer that has a Transform somewhere, and every container with an order somewhere
export const xfLayers = (h: Head360): Id[] => [...new Set(Object.values(h.pts).flatMap((p) => Object.keys(p.xf ?? {})))];
export const orderContainers = (h: Head360): Id[] => [...new Set(Object.values(h.pts).flatMap((p) => Object.keys(p.order ?? {})))];

// ---- the pass applyRigs runs (after the bones placed the parts) ----
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const sameT = (a: Transform, b: Transform | undefined) => !!b && near(a.x, b.x) && near(a.y, b.y) && near(a.rot, b.rot) && near(a.sx, b.sx) && near(a.sy, b.sy) && near(a.k ?? 0, b.k ?? 0);
export const decomposeT = (m: Aff): Transform => { const sx = Math.hypot(m[0], m[1]), rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI, sy = sx > 1e-9 ? (m[0] * m[3] - m[1] * m[2]) / sx : 1, k = sx > 1e-9 ? (m[0] * m[2] + m[1] * m[3]) / sx : 0; return Math.abs(k) > 1e-6 ? { x: m[4], y: m[5], rot, sx, sy, k } : { x: m[4], y: m[5], rot, sx, sy }; };
// the move / turn / size round a pivot, in the frame's space
export function xfAff(o: Full, px: number, py: number): Aff {
  const a = (o.r * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const L: Aff = [c * o.sx, s * o.sx, -s * o.sy, c * o.sy, 0, 0], q = affApply(L, px, py);
  return [L[0], L[1], L[2], L[3], px + o.x - q[0], py + o.y - q[1]];
}
interface H3 { t: Transform; at: Transform; o: number }      // a head layer's own transform / opacity under the head turn (kept on the node: extra.h3)
const boxCache = new WeakMap<object, { x0: number; y0: number; x1: number; y1: number }>();
// the box of a node's drawing in its PARENT's space (its own transform as drawn = `base`)
export function boxInParent(get: (id: Id) => SceneNode | undefined, n: SceneNode, base: Transform = n.t): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (q: SceneNode, M: Aff, d: number) => {
    if (d > 12) return;
    if (q.kind === "shape") { let b = boxCache.get(q.geom); if (!b) { b = geomBox(q.geom); boxCache.set(q.geom, b); } for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(M, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } return; }
    if (q.kind === "group") for (const c of q.children) { const k = get(c); if (k) walk(k, affMul(M, affOf((k.extra as { h3?: H3 } | undefined)?.h3?.t ?? k.t)), d + 1); }
  };
  walk(n, affOf(base), 0);
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
// apply the head turn of one character: get / put = applyRigs' node access; charId = the character
export function applyHead360(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, charId: Id, h: Head360, hx: number, hy: number) {
  const ch = get(charId), H = get(h.frame); if (!ch || !H || ch.kind !== "group") return;
  const A = affOf(H.t), Ai = affInv(A);      // the head part in the character's space
  // F = the layer's parent frame -> the head frame
  const frameOf = (n: SceneNode): Aff | null => (n.parent === h.frame ? [1, 0, 0, 1, 0, 0] : n.parent === charId ? Ai : (() => { const P = n.parent ? get(n.parent) : undefined; return P && P.parent === charId ? affMul(Ai, affOf(P.t)) : null; })());
  for (const id of xfLayers(h)) {
    const n = get(id); if (!n || id === h.frame) continue;
    const ex = n.extra as { h3?: H3 } | undefined, isPart = n.parent === charId, o = xfAt(h, id, hx, hy);
    const base = isPart ? n.t : ex?.h3 && sameT(n.t, ex.h3.at) ? ex.h3.t : n.t;      // a part: the bones placed it just now; a layer: its own (moved by hand since = the new own)
    const baseO = ex?.h3 ? ex.h3.o : n.opacity;
    if (isZero(o)) { if (ex?.h3) { const { h3: _h, ...rest } = ex; void _h; put({ ...n, t: base, opacity: baseO, extra: (Object.keys(rest).length ? rest : undefined) as never }); } continue; }
    const F = frameOf(n); if (!F) continue;
    const b = boxInParent(get, n, base); if (!b) continue;
    const [px, py] = affApply(F, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);      // the pivot: the layer's centre (in the head's space)
    const t = decomposeT(affMul(affMul(affMul(affInv(F), xfAff(o, px, py)), F), affOf(base))), op = baseO * (1 - Math.max(0, Math.min(1, o.h)));
    if (sameT(t, n.t) && near(op, n.opacity) && ex?.h3) continue;
    put({ ...n, t, opacity: op, extra: { ...(ex ?? {}), h3: { t: base, at: t, o: baseO } } as never });
  }
  // layer order inside head parts (the character's own children: applyRigs orders them with headPartOrder)
  for (const c of orderContainers(h)) {
    if (c === charId) continue;
    const g = get(c); if (!g || g.kind !== "group") continue;
    const ex = g.extra as { h3o?: { base: Id[]; at: Id[] } } | undefined, same = (a: Id[], b: Id[] | undefined) => !!b && a.length === b.length && a.every((q, i) => q === b[i]);
    const base = ex?.h3o && same(g.children, ex.h3o.at) ? ex.h3o.base : g.children, want = orderAt(h, c, hx, hy);
    if (!want) { if (ex?.h3o) { const { h3o: _o, ...rest } = ex; void _o; put({ ...g, children: base, extra: (Object.keys(rest).length ? rest : undefined) as never }); } continue; }
    const next = refillOrder(base, want); if (same(next, g.children) && ex?.h3o) continue;
    put({ ...g, children: next, extra: { ...(ex ?? {}), h3o: { base, at: next } } as never });
  }
}
// the head parts' order among the character's children at this head turn (the others keep their places)
export function headPartOrder(h: Head360, charId: Id, kids: Id[], hx: number, hy: number): Id[] { const want = orderAt(h, charId, hx, hy); return want ? refillOrder(kids, want) : kids; }
// `list` with the positions held by the ids in `want` filled in `want`'s order (ids not in list are skipped; list ids not in want stay)
export function refillOrder(list: Id[], want: Id[]): Id[] { const set = new Set(want.filter((q) => list.includes(q))), seq = want.filter((q) => set.has(q)); let i = 0; return list.map((q) => (set.has(q) ? seq[i++] : q)); }
