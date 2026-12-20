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
import { geomToPaths, mapPaths, toD } from "./paths";
import { expDisp, type ExprOut } from "./faceSetup";
import { h360Hook, sameWarp, type Warp } from "./warp";
import type { Geom } from "./types";

export type HLayout = "quick" | "9" | "25" | "full";
export interface HXf { x?: number; y?: number; r?: number; sx?: number; sy?: number; h?: number; u?: number }      // move (head units), turn (deg), width / height (1 = as drawn), hide (1); u = upright (360 Angle Creator, a Weight point: r / x / y on the screen, whatever way the bone turns)
// F2b: dv = a layer's lattice moves at the point (box units, per handle: dx, dy); spr = which element (child) the layer shows there;
// w = the point's Weight (its zone for the order / sprite switch: 1 = half way to the next point, 2 = twice as far...)
export interface HPoint { xf?: Record<Id, HXf>; order?: Record<Id, Id[]>; dv?: Record<Id, number[]>; spr?: Record<Id, number>; w?: number }      // order: container (a head part, or the character) -> its children, back to front
export type HGrid = 2 | 3 | 4 | "p";      // the lattice: Control Points 2×2 / 3×3 / 4×4, or Perspective (8 handles: 4 corners + 4 edge middles)
export interface QuickSet { r: number; u: number; l: number; d: number; mask: boolean; layer: boolean; hair?: boolean }      // hair: Wrap hair (on when not set)
// wrap = the front hair layers that bend round the head (Quick setup's Wrap hair; the angles = the quick maxima), face = the ball's size
export interface Head360 { layout: HLayout; frame: Id; pts: Record<string, HPoint>; quick?: QuickSet; grid?: Record<Id, HGrid>; wrap?: { face: Id; layers: Id[] } }      // frame = the head part holding the Face (the moves are in its space); grid = each layer's lattice (4×4 when not set)
export const QUICK_DEFAULT: QuickSet = { r: 40, u: 30, l: 40, d: 15, mask: true, layer: true, hair: true };
// the ball model: a cartoon face is flatter than a ball - the slide round it is 0.8 of a ball's (up / down 0.5: with 0.8 the eyes went
// under the bangs at Up 30 on the owner's base character)
export const DEPTH = 0.8, DEPTH_V = 0.5;
// Wrap hair: a point (u, v in face radii from the face's centre) after the head turns yaw / pitch degrees. A true ball turn (the part
// that goes round the back presses against the outline at its height, never past it), flattened like the features (DEPTH). Points
// off the ball (the hair above / beside the face) are on the outline: they stay on the far side and come round on the near side.
export function wrapPoint(u: number, v: number, yaw: number, pitch: number): [number, number] {
  const turn = (p: number, o: number, deg: number, D: number) => {
    if (Math.abs(deg) < 1e-6) return p;
    const th = (deg * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), z = Math.sqrt(Math.max(0, 1 - p * p - o * o)), rim = Math.max(Math.sqrt(Math.max(0, 1 - o * o)), Math.abs(p));
    const p2 = -p * sn + z * c < 0 ? Math.sign(p * c + z * sn || p) * rim : p * c + z * sn;
    return p + D * (p2 - p);
  };
  const u2 = turn(u, v, yaw, DEPTH);
  return [u2, -turn(-v, u2, pitch, DEPTH_V)];
}      // Cartoon Animator's defaults

export const padXs = (l: HLayout): number[] => (l === "25" ? [-1, -0.5, 0, 0.5, 1] : l === "full" ? [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2] : [-1, 0, 1]);
export const padYs = (l: HLayout): number[] => (l === "25" || l === "full" ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1]);
export const padPoints = (l: HLayout): [number, number][] => l === "quick" ? [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] : padYs(l).flatMap((y) => padXs(l).map((x) => [x, y] as [number, number]));
export const pkey = (x: number, y: number) => `${+x.toFixed(2)}:${+y.toFixed(2)}`;
export const pparse = (k: string): [number, number] => { const [a, b] = k.split(":").map(Number); return [a, b]; };
export const padRange = (l: HLayout) => (l === "full" ? 2 : 1);
export const FRONT_KEY = "0:0";

export interface Full { x: number; y: number; r: number; sx: number; sy: number; h: number }
export const ZERO: Full = { x: 0, y: 0, r: 0, sx: 1, sy: 1, h: 0 };
export const full = (o: HXf | undefined): Full => ({ x: o?.x ?? 0, y: o?.y ?? 0, r: o?.r ?? 0, sx: o?.sx ?? 1, sy: o?.sy ?? 1, h: o?.h ?? 0 });
export const isZero = (o: Full) => Math.abs(o.x) < 1e-6 && Math.abs(o.y) < 1e-6 && Math.abs(o.r) < 1e-6 && Math.abs(o.sx - 1) < 1e-6 && Math.abs(o.sy - 1) < 1e-6 && o.h < 1e-6;
export const lerpF = (a: Full, b: Full, u: number): Full => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, r: a.r + (b.r - a.r) * u, sx: a.sx + (b.sx - a.sx) * u, sy: a.sy + (b.sy - a.sy) * u, h: a.h + (b.h - a.h) * u });
const sumF = (a: Full, b: Full): Full => ({ x: a.x + b.x, y: a.y + b.y, r: a.r + b.r, sx: a.sx * b.sx, sy: a.sy * b.sy, h: Math.min(1, a.h + b.h) });      // a corner = its row's move + its column's move

// ---- blending over the pad (the same rules for Transform and Deform) ----
interface Ops<T> { zero: T; lerp: (a: T, b: T, u: number) => T; corner: (row: T, col: T, front: T) => T }      // corner = row + column (the front counted once)
const XF_OPS: Ops<Full> = { zero: ZERO, lerp: lerpF, corner: (a, b) => sumF(a, b) };      // (a Transform is never set at the front: the front is the drawing)
// the set value at a grid point (Full 360: the back at +2 and -2 is one view)
function ownAt<T>(h: Head360, get: (p: HPoint) => T | undefined, x: number, y: number): T | null {
  const o = h.pts[pkey(x, y)]; const v = o ? get(o) : undefined; if (v !== undefined) return v;
  if (h.layout === "full" && Math.abs(x) === 2) { const q = h.pts[pkey(-x, y)]; const w = q ? get(q) : undefined; if (w !== undefined) return w; }
  return null;
}
// along a line of grid values (some set): between the set ones beside v; past the last one = hold it
function alongLine<T>(vals: [number, T][], v: number, ops: Ops<T>): T {
  const lo = [...vals].filter(([t]) => t <= v + 1e-9).pop(), hi = vals.find(([t]) => t >= v - 1e-9);
  if (lo && hi) return lo[0] === hi[0] ? lo[1] : ops.lerp(lo[1], hi[1], (v - lo[0]) / (hi[0] - lo[0]));
  return (lo ?? hi)![1];
}
// a value at a GRID point: set, or on the middle row / column the in-between of the set points beside it (the front = its own, else as
// drawn); off the middle lines: along its row to a set point further out, else the sum of its row's and column's values
function blendGrid<T>(h: Head360, get: (p: HPoint) => T | undefined, x: number, y: number, ops: Ops<T>): T {
  const o = ownAt(h, get, x, y); if (o !== null) return o;
  const front = ownAt(h, get, 0, 0) ?? ops.zero; if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return front;
  const xs = padXs(h.layout), ys = padYs(h.layout);
  const axisX = (xv: number) => alongLine(xs.map((t) => [t, Math.abs(t) < 1e-9 ? front : ownAt(h, get, t, 0)] as [number, T | null]).filter((q): q is [number, T] => q[1] !== null), xv, ops);
  const axisY = (yv: number) => alongLine(ys.map((t) => [t, Math.abs(t) < 1e-9 ? front : ownAt(h, get, 0, t)] as [number, T | null]).filter((q): q is [number, T] => q[1] !== null), yv, ops);
  if (Math.abs(y) < 1e-9) return axisX(x);
  if (Math.abs(x) < 1e-9) return axisY(y);
  const row = xs.map((t) => [t, Math.abs(t) < 1e-9 ? axisY(y) : ownAt(h, get, t, y)] as [number, T | null]).filter((q): q is [number, T] => q[1] !== null);
  const inner = x > 0 ? row.filter(([t]) => t >= 0 && t <= x).pop()! : row.find(([t]) => t <= 0 && t >= x)!, outer = x > 0 ? row.find(([t]) => t >= x) : row.filter(([t]) => t <= x).pop();
  if (outer && inner && outer[0] !== inner[0]) return ops.lerp(inner[1], outer[1], (x - inner[0]) / (outer[0] - inner[0]));
  return ops.corner(axisX(x), axisY(y), front);
}
function blendAt<T>(h: Head360, get: (p: HPoint) => T | undefined, hx: number, hy: number, ops: Ops<T>): T {
  const xs = padXs(h.layout), ys = padYs(h.layout), R = padRange(h.layout);
  const x = Math.max(-R, Math.min(R, hx)), y = Math.max(-1, Math.min(1, hy));
  const cell = (v: number[], q: number) => { let i = 0; while (i < v.length - 2 && q > v[i + 1]) i++; return [v[i], v[i + 1], (q - v[i]) / (v[i + 1] - v[i])] as const; };
  const [x0, x1, u] = cell(xs, x), [y0, y1, w] = cell(ys, y), g = (a: number, b: number) => blendGrid(h, get, a, b, ops);
  return ops.lerp(ops.lerp(g(x0, y0), g(x1, y0), u), ops.lerp(g(x0, y1), g(x1, y1), u), w);
}
// Transform: a layer's value at a GRID point / at any pad position
const xfGet = (id: Id) => (p: HPoint) => { const o = p.xf?.[id]; return o ? full(o) : undefined; };
export const gridValue = (h: Head360, id: Id, x: number, y: number): Full => blendGrid(h, xfGet(id), x, y, XF_OPS);
export const xfAt = (h: Head360, id: Id, hx: number, hy: number): Full => blendAt(h, xfGet(id), hx, hy, XF_OPS);
// Deform: the lattice moves (box units) of a layer
export const gridOf = (h: Head360, id: Id): HGrid => h.grid?.[id] ?? 4;
export const dvLen = (g: HGrid) => (g === "p" ? 16 : 2 * g * g);
const dvOps = (n: number): Ops<number[]> => ({ zero: new Array(n).fill(0), lerp: (a, b, u) => a.map((q, i) => q + ((b[i] ?? 0) - q) * u), corner: (a, b, f) => a.map((q, i) => q + (b[i] ?? 0) - (f[i] ?? 0)) });
const dvGet = (id: Id, n: number) => (p: HPoint) => { const v = p.dv?.[id]; return v && v.length === n ? v : undefined; };
export const dvGrid = (h: Head360, id: Id, x: number, y: number): number[] => { const n = dvLen(gridOf(h, id)); return blendGrid(h, dvGet(id, n), x, y, dvOps(n)); };
export const dvAt = (h: Head360, id: Id, hx: number, hy: number): number[] => { const n = dvLen(gridOf(h, id)); return blendAt(h, dvGet(id, n), hx, hy, dvOps(n)); };
// the handles' rest places in the layer's box (0..1): a grid row by row from the top left; Perspective = TL TR BR BL, then T R B L middles
export function restHandles(g: HGrid): [number, number][] {
  if (g === "p") return [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
  const out: [number, number][] = []; for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) out.push([i / (g - 1), j / (g - 1)]); return out;
}
const cr = (p0: number, p1: number, p2: number, p3: number, t: number) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);      // Catmull-Rom: through every handle
// the lattice's move at (u, v) in box units (the handles are passed through exactly)
export function latticeAt(g: HGrid, dv: number[], u: number, v: number): [number, number] {
  if (g === "p") {      // Perspective: the 4 corners make a true perspective plane; the middles bow its edges
    const C = [0, 1, 2, 3].map((k) => [restHandles("p")[k][0] + dv[2 * k], restHandles("p")[k][1] + dv[2 * k + 1]]);
    const H = (a: number, b: number) => persp(C, a, b), P = H(u, v);
    const bow = (k: number, a: number, b: number) => { const m = restHandles("p")[k], want = [m[0] + dv[2 * k], m[1] + dv[2 * k + 1]], at = H(m[0], m[1]); return [want[0] - at[0], want[1] - at[1]].map((q) => q * a * b); };
    const t = bow(4, 4 * u * (1 - u), 1 - v), r = bow(5, 4 * v * (1 - v), u), bt = bow(6, 4 * u * (1 - u), v), l = bow(7, 4 * v * (1 - v), 1 - u);
    return [P[0] + t[0] + r[0] + bt[0] + l[0] - u, P[1] + t[1] + r[1] + bt[1] + l[1] - v];
  }
  const N = g, at = (i: number, j: number, c: 0 | 1) => dv[2 * (Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))) + c];
  const fu = Math.max(0, Math.min(1, u)) * (N - 1), fv = Math.max(0, Math.min(1, v)) * (N - 1), i = Math.min(N - 2, Math.floor(fu)), j = Math.min(N - 2, Math.floor(fv)), tu = fu - i, tv = fv - j;
  if (N === 2) return [0, 1].map((c) => { const q = (a: number, b: number) => at(a, b, c as 0 | 1); return (q(0, 0) * (1 - tu) + q(1, 0) * tu) * (1 - tv) + (q(0, 1) * (1 - tu) + q(1, 1) * tu) * tv; }) as [number, number];
  return [0, 1].map((c) => { const rowAt = (jj: number) => cr(at(i - 1, jj, c as 0 | 1), at(i, jj, c as 0 | 1), at(i + 1, jj, c as 0 | 1), at(i + 2, jj, c as 0 | 1), tu); return cr(rowAt(j - 1), rowAt(j), rowAt(j + 1), rowAt(j + 2), tv); }) as [number, number];
}
// the unit square onto a 4-corner quad (TL TR BR BL) as a perspective plane
function persp(C: number[][], u: number, v: number): [number, number] {
  const [x0, y0] = C[0], [x1, y1] = C[1], [x2, y2] = C[2], [x3, y3] = C[3];
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
  let g = 0, hh = 0; if (Math.abs(den) > 1e-12 && (Math.abs(sx) > 1e-12 || Math.abs(sy) > 1e-12)) { g = (sx * dy2 - dx2 * sy) / den; hh = (dx1 * sy - sx * dy1) / den; }
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, w = g * u + hh * v + 1;
  return [(a * u + b * v + x0) / w, (d * u + e * v + y0) / w];
}
// a lattice of one kind sampled into another (changing 2×2 / 3×3 / 4×4 / Perspective keeps the shape)
export function resampleDv(from: HGrid, dv: number[], to: HGrid): number[] { return restHandles(to).flatMap(([u, v]) => latticeAt(from, dv, u, v)); }

// ---- the switches: layer order + sprite, by the nearest point (Weight = how far a point's zone reaches) ----
// the key of the point whose zone (pad distance / its Weight) holds (hx, hy), among the front and the points `has` accepts
export function zoneAt(h: Head360, has: (p: HPoint) => boolean, hx: number, hy: number): string {
  let best = FRONT_KEY, bd = Math.hypot(hx, hy) / (h.pts[FRONT_KEY]?.w ?? 1) - 1e-6;      // the front (the drawing) wins a tie
  for (const [k, p] of Object.entries(h.pts)) { if (k === FRONT_KEY || !has(p)) continue; const [x, y] = pparse(k); for (const xx of h.layout === "full" && Math.abs(x) === 2 ? [x, -x] : [x]) { const d = Math.hypot(hx - xx, hy - y) / (p.w ?? 1); if (d < bd) { bd = d; best = k; } } }
  return best;
}
// the layer order of a container at a pad position (null = the drawing's own order)
export function orderAt(h: Head360, container: Id, hx: number, hy: number): Id[] | null { const k = zoneAt(h, (p) => !!p.order?.[container], hx, hy); return h.pts[k]?.order?.[container] ?? null; }
// the element a sprite layer shows (null = not a sprite layer: no point picks an element for it)
export function sprAt(h: Head360, id: Id, hx: number, hy: number): number | null {
  if (!Object.values(h.pts).some((p) => p.spr?.[id] !== undefined)) return null;
  const k = zoneAt(h, (p) => p.spr?.[id] !== undefined, hx, hy); return h.pts[k]?.spr?.[id] ?? 0;      // the front not set = the first element
}
// every layer that has a Transform / Deform / sprite somewhere, and every container with an order somewhere
export const xfLayers = (h: Head360): Id[] => [...new Set(Object.values(h.pts).flatMap((p) => Object.keys(p.xf ?? {})))];
export const dvLayers = (h: Head360): Id[] => [...new Set(Object.values(h.pts).flatMap((p) => Object.keys(p.dv ?? {})))];
export const sprLayers = (h: Head360): Id[] => [...new Set(Object.values(h.pts).flatMap((p) => Object.keys(p.spr ?? {})))];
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
interface H3G { geom: Geom; d: string }      // a shape's own drawing under a Deform (extra.h3g; d = the bent outline put on it)
// a shape's own drawing (not the bent one a Deform put on it)
export const baseGeom = (n: SceneNode & { kind: "shape" }): Geom => { const g = (n.extra as { h3g?: H3G } | undefined)?.h3g; return g && n.geom.type === "path" && n.geom.d === g.d ? g.geom : n.geom; };
const SUBDIV = 8;
// a head-turn bend as plain data (so a picture can carry it in its mesh warp): lattice (Deform tab), wrap (Quick setup's hair), expression
export type BendD = { t: "lat"; x0: number; y0: number; bw: number; bh: number; g: HGrid; D: number[] } | { t: "wrap"; cx: number; cy: number; R: number; Ry: number; yaw: number; pitch: number } | { t: "exp"; cx: number; cy: number; bw: number; bh: number; eb: { w: number; area: number; dv32: number[] }[] };
export function bendD(b: BendD, X: number, Y: number): [number, number] {
  if (b.t === "lat") { const d = latticeAt(b.g, b.D, (X - b.x0) / b.bw, (Y - b.y0) / b.bh); return [X + d[0] * b.bw, Y + d[1] * b.bh]; }
  if (b.t === "wrap") { const [u, v] = wrapPoint((X - b.cx) / b.R, (Y - b.cy) / b.Ry, b.yaw, b.pitch); return [b.cx + u * b.R, b.cy + v * b.Ry]; }
  let dx = 0, dy = 0; for (const q of b.eb) { const w = b.bw * q.area, hh = b.bh * q.area, d = expDisp(q.dv32, (X - (b.cx - w / 2)) / w, (Y - (b.cy - hh / 2)) / hh); dx += d[0] * w * q.w; dy += d[1] * hh * q.w; } return [X + dx, Y + dy];
}
h360Hook.f = (bs, X, Y) => { let p: [number, number] = [X, Y]; for (const b of bs as BendD[]) p = bendD(b, p[0], p[1]); return p; };
const isPicture = (s: SceneNode & { kind: "shape" }) => s.fill?.type === "texture" && baseGeom(s).type === "rect";
function unWarp(s: SceneNode & { kind: "shape" }, put: (n: SceneNode) => void) { const hw = (s.extra as { h3w?: { w: Warp | null } } | undefined)?.h3w; if (hw) put({ ...s, warp: hw.w ?? undefined, extra: dropKey(s.extra as Record<string, unknown>, "h3w") as never }); }
const shapesUnder = (get: (id: Id) => SceneNode | undefined, id: Id): (SceneNode & { kind: "shape" })[] => { const out: (SceneNode & { kind: "shape" })[] = []; const walk = (q: Id, d: number) => { const n = get(q); if (!n || d > 12) return; if (n.kind === "shape") out.push(n); else if (n.kind === "group") n.children.forEach((c) => walk(c, d + 1)); }; walk(id, 0); return out; };
const dropKey = (ex: Record<string, unknown> | undefined, k: string) => { if (!ex) return undefined; const { [k]: _x, ...rest } = ex; void _x; return Object.keys(rest).length ? rest : undefined; };
// the drawing as it is without the head turn (Discard 360 / a layer whose settings were removed): every node of the character back to its own
export function restoreHead(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, rootId: Id, keep?: { xf: Set<Id>; dv: Set<Id>; spr: Set<Id>; ord: Set<Id> }) {
  const walk = (id: Id, d: number) => {
    const n = get(id); if (!n || d > 14) return; let ex = n.extra as Record<string, unknown> | undefined, m: SceneNode = n, hit = false;
    const h3 = ex?.h3 as H3 | undefined; if (h3 && !keep?.xf.has(id)) { m = { ...m, t: sameT(n.t, h3.at) ? h3.t : n.t, opacity: h3.o }; ex = dropKey(ex, "h3"); hit = true; }
    const g = ex?.h3g as H3G | undefined; if (g && n.kind === "shape" && !keep?.dv.has(id)) { m = { ...m, geom: baseGeom(n) } as SceneNode; ex = dropKey(ex, "h3g"); hit = true; }
    const hw = ex?.h3w as { w: Warp | null } | undefined; if (hw && n.kind === "shape" && !keep?.dv.has(id)) { m = { ...m, warp: hw.w ?? undefined } as SceneNode; ex = dropKey(ex, "h3w"); hit = true; }
    const o = ex?.h3o as { base: Id[]; at: Id[] } | undefined; if (o && n.kind === "group" && !keep?.ord.has(id)) { const same = o.at.length === n.children.length && o.at.every((q, i) => q === n.children[i]); m = { ...m, children: same ? o.base : n.children } as SceneNode; ex = dropKey(ex, "h3o"); hit = true; }
    const sv = ex?.h3s as { base: Record<Id, boolean> } | undefined; if (sv && n.kind === "group" && !keep?.spr.has(id)) { for (const [c, v] of Object.entries(sv.base)) { const k = get(c); if (k && k.visible !== v) put({ ...k, visible: v }); } ex = dropKey(ex, "h3s"); hit = true; }
    if (hit) put({ ...m, extra: ex as never });
    const cur = get(id); if (cur?.kind === "group") cur.children.forEach((c) => walk(c, d + 1));
  };
  walk(rootId, 0);
}
const boxCache = new WeakMap<object, { x0: number; y0: number; x1: number; y1: number }>();
// the box of a node's drawing in its PARENT's space (its own transform as drawn = `base`)
export function boxInParent(get: (id: Id) => SceneNode | undefined, n: SceneNode, base: Transform = n.t): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (q: SceneNode, M: Aff, d: number) => {
    if (d > 12) return;
    if (q.kind === "shape") { const gq = baseGeom(q); let b = boxCache.get(gq); if (!b) { b = geomBox(gq); boxCache.set(gq, b); } for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(M, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } return; }
    if (q.kind === "group") for (const c of q.children) { const k = get(c); if (k) walk(k, affMul(M, affOf((k.extra as { h3?: H3 } | undefined)?.h3?.t ?? k.t)), d + 1); }
  };
  walk(n, affOf(base), 0);
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
// apply the head turn of one character: get / put = applyRigs' node access; charId = the character
export function applyHead360(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, charId: Id, h: Head360, hx: number, hy: number, ex: ExprOut | null = null) {
  const ch = get(charId), H = get(h.frame); if (!ch || !H || ch.kind !== "group") return;
  const A = affOf(H.t), Ai = affInv(A);      // the head part in the character's space
  // a node's own transform as drawn (a part: as the bones placed it just now; a layer: kept under extra.h3 while turned)
  const baseT = (n: SceneNode): Transform => { if (n.parent === charId) return n.t; const e = (n.extra as { h3?: H3 } | undefined)?.h3; return e && sameT(n.t, e.at) ? e.t : n.t; };
  // a node's space -> the head frame (as drawn); null = not in the head
  const toHead = (id: Id | null | undefined, d = 0): Aff | null => { if (!id || d > 12) return null; if (id === h.frame) return [1, 0, 0, 1, 0, 0]; if (id === charId) return Ai; const n = get(id); if (!n) return null; const up = toHead(n.parent, d + 1); return up ? affMul(up, affOf(baseT(n))) : null; };
  const frameOf = (n: SceneNode): Aff | null => toHead(n.parent);
  const xfs = new Set([...xfLayers(h), ...(ex ? ex.xf.keys() : [])]), dvs = new Set([...dvLayers(h), ...(ex ? ex.bends.keys() : [])]), sprs = new Set([...sprLayers(h), ...(ex ? ex.spr.keys() : [])]), ords = orderContainers(h), hDv = new Set(dvLayers(h));
  // Wrap hair: the head turn's angles (the quick maxima; past the profile it holds) and the face's ball in the head's space
  const q = h.quick, wrapIds = new Set((h.wrap?.layers ?? []).filter((id) => get(id)));
  const yaw = q ? Math.max(-1, Math.min(1, hx)) * (hx > 0 ? q.r : q.l) : 0, pitch = q ? Math.max(-1, Math.min(1, hy)) * (hy > 0 ? q.u : q.d) : 0;
  let ball: { cx: number; cy: number; R: number; Ry: number } | null = null;
  if (wrapIds.size && (Math.abs(yaw) > 1e-6 || Math.abs(pitch) > 1e-6)) { const f = get(h.wrap!.face), F = f && toHead(f.parent), b = f && F ? boxInParent(get, f, baseT(f)) : null; if (b && F) { const P = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => affApply(F, x, y)), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); ball = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, R: (x1 - x0) / 2 || 1, Ry: (y1 - y0) / 2 || 1 }; } }
  if (!ball) wrapIds.clear();
  for (const id of wrapIds) dvs.add(id);
  // layers whose settings were removed: back to their own (only nodes that still carry a head-turn mark are touched)
  const keepDv = new Set<Id>(); for (const id of dvs) for (const s of shapesUnder(get, id)) keepDv.add(s.id);
  restoreHead(get, put, charId, { xf: xfs, dv: keepDv, spr: sprs, ord: new Set(ords) });
  // Deform: every bend of a layer, in the head's space on its box as drawn: the expressions' (F3) first, then the head turn's (F2b);
  // a shape takes the bends of its own layer and of the layers above it (an eyelid inside the eye), deepest first
  type Bend = BendD;
  const exB = new Map<Id, Bend>(), hB = new Map<Id, Bend>(), wB = new Map<Id, Bend>();
  for (const id of wrapIds) { const B = ball!; wB.set(id, { t: "wrap", cx: B.cx, cy: B.cy, R: B.R, Ry: B.Ry, yaw, pitch }); }
  for (const id of dvs) {
    const L = get(id); if (!L || id === h.frame) continue; const F = frameOf(L); if (!F) continue;
    const b = boxInParent(get, L, baseT(L)); if (!b) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(F, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
    const bw = x1 - x0 || 1, bh = y1 - y0 || 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (hDv.has(id)) { const D = dvAt(h, id, hx, hy), g = gridOf(h, id); if (D.some((q) => Math.abs(q) > 1e-9)) hB.set(id, { t: "lat", x0, y0, bw, bh, g, D: [...D] }); }
    const eb = ex?.bends.get(id); if (eb?.length) exB.set(id, { t: "exp", cx, cy, bw, bh, eb: eb.map((q) => ({ w: q.w, area: q.area, dv32: Array.from(q.dv32) })) });
  }
  const bentShapes = new Set<Id>(); for (const id of [...exB.keys(), ...wB.keys(), ...hB.keys()]) for (const s of shapesUnder(get, id)) bentShapes.add(s.id);
  for (const id of keepDv) { if (bentShapes.has(id)) continue; const s = get(id); if (s?.kind === "shape" && (s.extra as { h3g?: H3G } | undefined)?.h3g) put({ ...s, geom: baseGeom(s), extra: dropKey(s.extra as Record<string, unknown>, "h3g") as never }); }      // nothing bends it now
  for (const id of keepDv) { if (bentShapes.has(id)) continue; const s = get(id); if (s?.kind === "shape") unWarp(s, put); }
  for (const sid of bentShapes) {
    const s = get(sid); if (!s || s.kind !== "shape") continue; const M = toHead(sid); if (!M) continue; const Mi = affInv(M);
    const chain: Id[] = []; for (let q: SceneNode | undefined = s, d = 0; q && q.id !== h.frame && q.id !== charId && d < 14; q = q.parent ? get(q.parent) : undefined, d++) chain.push(q.id);      // the shape, then up
    const fns = [...chain.map((q) => exB.get(q)), ...chain.map((q) => wB.get(q)), ...chain.map((q) => hB.get(q))].filter((q): q is Bend => !!q);
    if (isPicture(s)) {      // a picture (CTA: PSD layers): its bitmap bends on a mesh, the rect stays
      const e3 = s.extra as { h3w?: { w: Warp | null } } | undefined, w0 = e3?.h3w ? e3.h3w.w ?? undefined : s.warp, w: Warp = { kind: "h360", ...(w0 ? { base: w0 } : {}), M, Mi, bs: fns };
      if (!sameWarp(s.warp, w)) put({ ...s, warp: w, extra: { ...((s.extra as object) ?? {}), h3w: { w: w0 ?? null } } as never }); continue;
    }
    const base = baseGeom(s), d = toD(mapPaths(geomToPaths(base), (x, y) => { let [X, Y] = affApply(M, x, y); for (const f of fns) [X, Y] = bendD(f, X, Y); return affApply(Mi, X, Y); }, SUBDIV));
    if (s.geom.type === "path" && s.geom.d === d) continue;
    put({ ...s, geom: { type: "path", d, ...(base.type === "path" && base.evenodd ? { evenodd: true } : {}) }, extra: { ...((s.extra as object) ?? {}), h3g: { geom: base, d } } as never });
  }
  // Sprite: a sprite layer shows the element its zone picks (its children = its elements); an expression's element wins while it is on
  for (const id of sprs) {
    const L = get(id); if (!L || L.kind !== "group" || L.children.length < 2) continue;
    const k = Math.max(0, Math.min(L.children.length - 1, ex?.spr.get(id) ?? sprAt(h, id, hx, hy) ?? 0)), e3 = L.extra as { h3s?: { base: Record<Id, boolean> } } | undefined;
    if (!e3?.h3s) put({ ...L, extra: { ...(e3 ?? {}), h3s: { base: Object.fromEntries(L.children.map((c) => [c, get(c)?.visible !== false])) } } as never });
    L.children.forEach((c, i) => { const n = get(c); if (n && n.visible !== (i === k)) put({ ...n, visible: i === k }); });
  }
  // Transform: the expression's move (F3) first, then the head turn's, round the layer's centre in the head's space
  for (const id of xfs) {
    const n = get(id); if (!n || id === h.frame) continue;
    const e3 = n.extra as { h3?: H3 } | undefined, o = xfAt(h, id, hx, hy), eo = ex?.xf.get(id), oe: Full = eo ? { ...eo, h: 0 } : ZERO;
    const base = baseT(n), baseO = e3?.h3 ? e3.h3.o : n.opacity;
    if (isZero(o) && isZero(oe)) { if (e3?.h3) { const { h3: _h, ...rest } = e3; void _h; put({ ...n, t: base, opacity: baseO, extra: (Object.keys(rest).length ? rest : undefined) as never }); } continue; }
    const F = frameOf(n); if (!F) continue;
    const b = boxInParent(get, n, base); if (!b) continue;
    const [px, py] = affApply(F, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);      // the pivot: the layer's centre (in the head's space)
    const O = affMul(xfAff(o, px, py), xfAff(oe, px, py));
    const t = decomposeT(affMul(affMul(affMul(affInv(F), O), F), affOf(base))), op = o.h >= 0.5 ? 0 : baseO;      // hide switches (half way between the points), never a see-through fade (Ben's fringe was half transparent at 3/4)
    if (sameT(t, n.t) && near(op, n.opacity) && e3?.h3) continue;
    put({ ...n, t, opacity: op, extra: { ...(e3 ?? {}), h3: { t: base, at: t, o: baseO } } as never });
  }
  // layer order inside head parts (the character's own children: applyRigs orders them with headPartOrder)
  for (const c of ords) {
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
// F2b (the 🔄 tool's lattice handles): a layer's box in the head part's space (as drawn) and the Transform it has at (hx, hy) in that
// space, so a handle's place in the head part = T · (box corner + move · box size)
export function latticeFrame(get: (id: Id) => SceneNode | undefined, charId: Id, h: Head360, id: Id, hx: number, hy: number): { x0: number; y0: number; w: number; h: number; T: Aff } | null {
  const H = get(h.frame), L = get(id); if (!H || !L) return null;
  const Ai = affInv(affOf(H.t)), P = L.parent ? get(L.parent) : undefined;
  // the layer's parent space -> the head frame's: up through any groups (a lid / white inside the eye group had no box: Smooth Mode could not deform it)
  let F: Aff = [1, 0, 0, 1, 0, 0], q = P, d = 0; void P;
  while (q && q.id !== h.frame && q.id !== charId && d++ < 50) { F = affMul(affOf(q.t), F); q = q.parent ? get(q.parent) : undefined; }
  if (!q || d >= 50) return null; if (q.id === charId) F = affMul(Ai, F);
  const ex = L.extra as { h3?: H3 } | undefined, lt = L.parent === charId ? L.t : ex?.h3 && sameT(L.t, ex.h3.at) ? ex.h3.t : L.t;
  const b = boxInParent(get, L, lt); if (!b) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(F, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
  const o = xfAt(h, id, hx, hy);
  return { x0, y0, w: x1 - x0 || 1, h: y1 - y0 || 1, T: isZero(o) ? [1, 0, 0, 1, 0, 0] : xfAff(o, (x0 + x1) / 2, (y0 + y1) / 2) };
}
// a head with no 360 settings (the facial expressions alone use the same pass)
export const emptyHead = (frame: Id): Head360 => ({ layout: "9", frame, pts: {} });
