// F2 (owner 2026-12-12, face mockup sheet F2 = Cartoon Animator's 360 Head Creator): the head turns on its own (rig.hx left / right,
// rig.hy up / down, both keyable) and every head layer (F1: the head's parts and their own layers) gets its own Transform (move, turn,
// size, width / height, hide) and the layer order at ANGLE POINTS on a pad. Between points it blends by itself (bilinear in the pad cell).
// Pad: x -1 (left) .. 1 (right), y -1 (down) .. 1 (up); Full 360 adds x up to ±2 (±1 = the profile, ±2 = the back; +2 and -2 are the
// same back view). Layouts: Quick (4 directions), 9 points, 25 points, Full 360.
// A point not set: on the middle row / column it is the in-between of the set points beside it (the front is the drawing as it is);
// a corner is the sum of its row's and column's moves (what Quick setup fills in). Layer order: the nearest point with an order (else the
// drawing's own order). Pure maths + the pass applyRigs runs (no UI).
import type { Id, Paint, SceneNode, Transform } from "./types";
import { mixHex } from "./gradients";
import { affApply, affInv, affMul, affOf, geomBox, type Aff } from "./geom";
import { geomToPaths, mapPaths, toD } from "./paths";
import { expDisp, type ExprOut } from "./faceSetup";
import { h360Hook, sameWarp, type Warp } from "./warp";
import { sst, volAt, volCut, volFade, volOrder, volOwn, volPoint, type HeadVol, type VolAt, type VolEl } from "./headVol";
import type { Geom } from "./types";

export type HLayout = "quick" | "9" | "25" | "full";
export interface HXf { x?: number; y?: number; r?: number; sx?: number; sy?: number; h?: number; u?: number }      // move (head units), turn (deg), width / height (1 = as drawn), hide (1); u = upright (360 Angle Creator, a Weight point: r / x / y on the screen, whatever way the bone turns)
// F2b: dv = a layer's lattice moves at the point (box units, per handle: dx, dy); spr = which element (child) the layer shows there;
// w = the point's Weight (its zone for the order / sprite switch: 1 = half way to the next point, 2 = twice as far...)
export interface HPoint { xf?: Record<Id, HXf>; order?: Record<Id, Id[]>; dv?: Record<Id, number[]>; spr?: Record<Id, number>; w?: number }      // order: container (a head part, or the character) -> its children, back to front
export type HGrid = 2 | 3 | 4 | 8 | "p";      // the lattice: Control Points 2×2 / 3×3 / 4×4, or Perspective (8 handles: 4 corners + 4 edge middles)
export interface QuickSet { r: number; u: number; l: number; d: number; mask: boolean; layer: boolean; hair?: boolean }      // hair: Wrap hair (on when not set)
// wrap = the front hair layers that bend round the head (Quick setup's Wrap hair; the angles = the quick maxima), face = the ball's size
// Phase 0.8 (owner 2026-12-20 "face model first"): THE FACE MODEL - every face in Tooner 2 is this one record. el = each element's place
// on the head's ball (r = its role, d = its depth: 1 = on the face, above 1 = sticks out (nose), below 0 = behind it; t = how it turns:
// "ball" = turns on the ball by itself, "sprite" = only the drawings / points you set, "fixed" = it stays (the head outline, the neck));
// auto = Auto turn on a ball for the elements you have not set (Max / Mia: their drawn views turn on the ball between the angles);
// smooth = Smooth Mode: the degrees over which two drawings of an element blend where one changes into the next (0 = a hard swap)
export type FaceTurn = "ball" | "sprite" | "fixed";
export interface FaceEl { r?: string; d?: number; t?: FaceTurn }
/** Your own changes at the points of the 360 Turn window (ui/turnWindow.tsx), on top of the drawn or generated turn: by layer NAME, moves in
 *  head widths, on the grid of its own layout (Quick / 9 / 25 = up to the biggest angles, Full 360 = all the way round). */
export interface TurnFix { layout: HLayout; quick: QuickSet; pts: Record<string, HPoint>; grid?: Record<string, HGrid>; mask?: Record<string, boolean>; ed?: Record<string, string[]>; take?: { fps: number; hx: number[]; hy: number[] }; ball?: boolean }
/** a place on the head turn (90 deg = 1) on the grid of the changes */
export function fixPlace(f: TurnFix, hx: number, hy: number): [number, number] {
  const x = ((((hx + 2) % 4) + 4) % 4) - 2, y = Math.max(-1, Math.min(1, hy)); if (f.layout === "full") return [Math.abs(hx) === 2 ? hx : x, y];
  return [Math.max(-1, Math.min(1, (x * 90) / Math.max(1, x >= 0 ? f.quick.r : f.quick.l))), y];
}
/** ... and back: a place on the pad -> the head turn */
export const padToTurn = (f: TurnFix, x: number): number => (f.layout === "full" ? x : (x * Math.max(1, x >= 0 ? f.quick.r : f.quick.l)) / 90);
export interface Head360 { vol?: HeadVol;      /* the head as a volume: every angle worked out from one drawing (core/headVol.ts) */ two?: boolean;      /* its own drawings for both sides: never mirrored, also not in a body turned left */ pit?: [number, number];      /* how far it looks up / down (degrees) */ fix?: TurnFix; sets?: Record<string, Id[]>; fw?: number;      /* sets = the layers a name stands for (an eye = its white, lids and iris), fw = the head's width */ over?: number;      /* how far past the last pad column the turn goes on (a head with a drawn back keeps turning until the back takes over) */ layout: HLayout; frame: Id; pts: Record<string, HPoint>; quick?: QuickSet; grid?: Record<Id, HGrid>; wrap?: { face: Id; layers: Id[] }; el?: Record<Id, FaceEl>; auto?: boolean; smooth?: number }      // frame = the head part holding the Face (the moves are in its space); grid = each layer's lattice (4×4 when not set)      // frame = the head part holding the Face (the moves are in its space); grid = each layer's lattice (4×4 when not set)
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

// ---- Phase 0.8: turn on a ball (the face model's turn engine) ----
// the depth a role has when nobody set it, and how it turns (the head outline and the neck stay; the back hair is the head's outline)
export const ROLE_DEPTH: Record<string, number> = { face: 0, neck: 0, eye: 1, iris: 1.02, brow: 1.04, nose: 1.3, mouth: 1, ear: -0.25, hairF: 1.05, hairB: -0.6, blush: 1, extra: 1 };
export const roleTurn = (r: string | undefined): FaceTurn => (r === "face" || r === "neck" ? "fixed" : "ball");      // (the back hair turns the other way, behind the face: the back of the head grows out behind it at the profile)
export const elDepth = (h: Head360 | undefined, id: Id, role?: string): number => h?.el?.[id]?.d ?? ROLE_DEPTH[h?.el?.[id]?.r ?? role ?? ""] ?? 1;
export const elTurn = (h: Head360 | undefined, id: Id, role?: string): FaceTurn => h?.el?.[id]?.t ?? roleTurn(h?.el?.[id]?.r ?? role);
export const smoothDeg = (h: Head360 | undefined): number => Math.max(0, Math.min(30, h?.smooth ?? 12));      // 12 deg: two different drawings (Max's 3/4 and side hair) change over 8 steps of 1.5 deg, none more than 2.5 % of the head (turn08)
// a small element (eye, ear, nose) on the ball: the move of its middle (u, v in face radii), its width / height factor and whether it
// went round the back (front elements), after the head turns yaw (right +) and pitch (up +) degrees; d = its depth. The same ball as
// Quick setup (DEPTH flattening), but for any angle (Full 360: round the back too)
export function ballXf(u: number, v: number, d: number, yaw: number, pitch: number, narrow = true): { dx: number; dy: number; sx: number; sy: number; hide: boolean } {
  const zf = Math.sqrt(Math.max(0, 1 - u * u - v * v)), z = d >= 0 ? d * Math.max(0.15, zf) : d;
  const th = (yaw * Math.PI) / 180, ph = (pitch * Math.PI) / 180;
  const u2 = u * Math.cos(th) + DEPTH * z * Math.sin(th), z1 = -u * Math.sin(th) + z * Math.cos(th);
  const v2 = v * Math.cos(ph) - DEPTH_V * z1 * Math.sin(ph), z2 = v * Math.sin(ph) + z1 * Math.cos(ph);
  const front = z > 0.05, k = (a: number, b: number) => Math.max(0.05, Math.min(1.25, Math.max(a, 0.01) / Math.max(b, 0.12)));      // (narrows to almost nothing at the rim, then hides: no pop)
  return { dx: u2 - u, dy: v2 - v, sx: front && narrow ? k(z1, z) : 1, sy: front && narrow ? k(z2, z1) : 1, hide: front && z2 < -0.02 };
}
// a drawn view's element turned on the ball by d degrees (Max / Mia: the drawing of the angle beside the one shown, turned toward it).
// cx / R = the part's box at that angle (its middle and half width); a small piece (ear, eye) moves as a whole and narrows, a big one
// (hair, skull) bends point by point; z = its depth; the far side never folds (a floor on the depth)
export const BALL_SMALL = 0.45, BALL_ZF = 0.3;
export function ballYaw(cx: number, R: number, dDeg: number, z: number, s: [number, number] | undefined, X: number, Y: number): [number, number] {
  if (Math.abs(dDeg) < 1e-6) return [X, Y];
  const th = (dDeg * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), zs = (u: number) => Math.sqrt(Math.max(BALL_ZF * BALL_ZF, 1 - u * u));
  if (s) { const mid = (s[0] + s[1]) / 2, uc = Math.max(-1, Math.min(1, (mid - cx) / R)), zc = zs(uc), kx = Math.max(0.25, Math.min(1.2, c - ((z * uc) / zc) * sn)); return [cx + R * (uc * c + z * zc * sn) + (X - mid) * kx, Y]; }
  const u = Math.max(-1.2, Math.min(1.2, (X - cx) / R)); return [cx + R * (u * c + z * zs(Math.min(1, Math.abs(u))) * sn), Y];
}

// the Auto turn's angles (degrees) at a pad place: Full 360 ±1 = the profile (90), ±2 = the back; other layouts ±1 = the Quick setup's
// maxima (40 / 30 / 15 when not set)
export function autoAngles(h: Head360, hx: number, hy: number): [number, number] {
  const q = h.quick, R = padRange(h.layout), ax = Math.max(-R, Math.min(R, hx)), ay = Math.max(-1, Math.min(1, hy));
  return [ax * (h.layout === "full" ? 90 : (hx >= 0 ? q?.r : q?.l) ?? 40), ay * ((hy >= 0 ? q?.u : q?.d) ?? (hy >= 0 ? 30 : 15))];
}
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
  const Rx = R + (h.over ?? 0), x = Math.max(-Rx, Math.min(Rx, hx)), y = Math.max(-1, Math.min(1, hy));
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
const sprLayers = (h: Head360): Id[] => [...new Set(Object.values(h.pts).flatMap((p) => Object.keys(p.spr ?? {})))];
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
export type BendD = { t: "vol"; q: VolAt; e: VolEl } | { t: "ball"; cx: number; R: number; d: number; z: number; s?: [number, number] } | { t: "lat"; x0: number; y0: number; bw: number; bh: number; g: HGrid; D: number[] } | { t: "wrap"; cx: number; cy: number; R: number; Ry: number; yaw: number; pitch: number } | { t: "exp"; cx: number; cy: number; bw: number; bh: number; eb: { w: number; area: number; dv32: number[] }[] };
export function bendD(b: BendD, X: number, Y: number): [number, number] {
  if (b.t === "vol") { const p = volPoint(b.q, b.e, X, Y); return [p[0], p[1]]; }
  if (b.t === "ball") return ballYaw(b.cx, b.R, b.d, b.z, b.s, X, Y);
  if (b.t === "lat") { const d = latticeAt(b.g, b.D, (X - b.x0) / b.bw, (Y - b.y0) / b.bh); return [X + d[0] * b.bw, Y + d[1] * b.bh]; }
  if (b.t === "wrap") { const [u, v] = wrapPoint((X - b.cx) / b.R, (Y - b.cy) / b.Ry, b.yaw, b.pitch); return [b.cx + u * b.R, b.cy + v * b.Ry]; }
  let dx = 0, dy = 0; for (const q of b.eb) { const w = b.bw * q.area, hh = b.bh * q.area, d = expDisp(q.dv32, (X - (b.cx - w / 2)) / w, (Y - (b.cy - hh / 2)) / hh); dx += d[0] * w * q.w; dy += d[1] * hh * q.w; } return [X + dx, Y + dy];
}
h360Hook.f = (bs, X, Y) => { let p: [number, number] = [X, Y]; for (const b of bs as BendD[]) p = bendD(b, p[0], p[1]); return p; };
// an outline as points (6 to a curve) in the head's space, kept while the drawing and its place stay the same
const flatCache = new WeakMap<object, { k: string; v: { pts: [number, number][]; closed: boolean }[] }>();
function flatPts(g: Geom, M: Aff): { pts: [number, number][]; closed: boolean }[] {
  const k = M.join(), c = flatCache.get(g); if (c?.k === k) return c.v;
  const v = geomToPaths(g).map((sp) => { const o: [number, number][] = [], ns = sp.nodes, n = ns.length, m = sp.closed ? n : n - 1; for (let i = 0; i < m; i++) { const a = ns[i], b = ns[(i + 1) % n], line = !a.ox && !a.oy && !b.ix && !b.iy && Math.hypot(b.x - a.x, b.y - a.y) < 3, N = line ? 1 : 6; for (let j = 0; j < N; j++) { const t = j / N, u = 1 - t, q = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; o.push(affApply(M, a.x * q[0] + (a.x + a.ox) * q[1] + (b.x + b.ix) * q[2] + b.x * q[3], a.y * q[0] + (a.y + a.oy) * q[1] + (b.y + b.iy) * q[2] + b.y * q[3])); } } if (!sp.closed && n) o.push(affApply(M, ns[n - 1].x, ns[n - 1].y)); return { pts: o, closed: sp.closed }; });
  flatCache.set(g, { k, v }); return v;
}
const isPicture = (s: SceneNode & { kind: "shape" }) => s.fill?.type === "texture" && baseGeom(s).type === "rect";
function unWarp(s: SceneNode & { kind: "shape" }, put: (n: SceneNode) => void) { const hw = (s.extra as { h3w?: { w: Warp | null } } | undefined)?.h3w; if (hw) put({ ...s, warp: hw.w ?? undefined, extra: dropKey(s.extra as Record<string, unknown>, "h3w") as never }); }
const shapesUnder = (get: (id: Id) => SceneNode | undefined, id: Id): (SceneNode & { kind: "shape" })[] => { const out: (SceneNode & { kind: "shape" })[] = []; const walk = (q: Id, d: number) => { const n = get(q); if (!n || d > 12) return; if (n.kind === "shape") out.push(n); else if (n.kind === "group") n.children.forEach((c) => walk(c, d + 1)); }; walk(id, 0); return out; };
const dropKey = (ex: Record<string, unknown> | undefined, k: string) => { if (!ex) return undefined; const { [k]: _x, ...rest } = ex; void _x; return Object.keys(rest).length ? rest : undefined; };
// the drawing as it is without the head turn (Discard 360 / a layer whose settings were removed): every node of the character back to its own
export function restoreHead(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, rootId: Id, keep?: { xf: Set<Id>; dv: Set<Id>; spr: Set<Id>; ord: Set<Id> }) {
  const walk = (id: Id, d: number) => {
    const n = get(id); if (!n || d > 14) return; let ex = n.extra as Record<string, unknown> | undefined, m: SceneNode = n, hit = false;
    const h3 = ex?.h3 as H3 | undefined; if (h3 && !keep?.xf.has(id)) { m = { ...m, t: sameT(n.t, h3.at) ? h3.t : n.t, opacity: h3.o }; ex = dropKey(ex, "h3"); hit = true; }
    const hv = ex?.h3v as { o: number } | undefined; if (hv && !keep) { m = { ...m, opacity: hv.o }; ex = dropKey(ex, "h3v"); hit = true; }
    const hf = ex?.h3f as { fill: Paint | null } | undefined; if (hf && n.kind === "shape" && !keep) { m = { ...m, fill: hf.fill } as SceneNode; ex = dropKey(ex, "h3f"); hit = true; }
    const g = ex?.h3g as H3G | undefined; if (g && n.kind === "shape" && !keep?.dv.has(id)) { m = { ...m, geom: baseGeom(n) } as SceneNode; ex = dropKey(ex, "h3g"); hit = true; }
    const hw = ex?.h3w as { w: Warp | null } | undefined; if (hw && n.kind === "shape" && !keep?.dv.has(id)) { m = { ...m, warp: hw.w ?? undefined } as SceneNode; ex = dropKey(ex, "h3w"); hit = true; }
    const o = ex?.h3o as { base: Id[]; at: Id[] } | undefined; if (o && n.kind === "group" && !keep?.ord.has(id)) { const same = o.at.length === n.children.length && o.at.every((q, i) => q === n.children[i]); m = { ...m, children: same ? o.base : n.children } as SceneNode; ex = dropKey(ex, "h3o"); hit = true; }
    const sv = ex?.h3s as { base: Record<Id, boolean>; op?: Record<Id, number> } | undefined; if (sv && n.kind === "group" && !keep?.spr.has(id)) { for (const [c, v] of Object.entries(sv.base)) { const k = get(c), o = sv.op?.[c]; if (k && (k.visible !== v || (o !== undefined && k.opacity !== o))) put({ ...k, visible: v, ...(o !== undefined ? { opacity: o } : {}) }); } ex = dropKey(ex, "h3s"); hit = true; }
    if (hit) put({ ...m, extra: ex as never });
    const cur = get(id); if (cur?.kind === "group") cur.children.forEach((c) => walk(c, d + 1));
  };
  walk(rootId, 0);
}
const boxCache = new WeakMap<object, { x0: number; y0: number; x1: number; y1: number }>();
// the box of a node's drawing in its PARENT's space (its own transform as drawn = `base`)
export function boxInParent(get: (id: Id) => SceneNode | undefined, n: SceneNode, base: Transform = n.t, seen = false): { x0: number; y0: number; x1: number; y1: number } | null {      // seen: the shapes as the turn has bent them now (a head that is a volume)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (q: SceneNode, M: Aff, d: number) => {
    if (d > 12) return;
    if (q.kind === "shape" && !q.visible && (q.extra as { views?: unknown } | undefined)?.views) return;      // a piece this angle does not show (it still holds the drawing of another angle)
    if (q.kind === "shape") { const gq = seen ? q.geom : baseGeom(q); let b = boxCache.get(gq); if (!b) { b = geomBox(gq); boxCache.set(gq, b); } for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(M, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } return; }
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
  const fix = h.fix && h.sets ? fixOf(get, charId, h, hx, hy, frameOf, baseT) : null, xfs = new Set([...xfLayers(h), ...(ex ? ex.xf.keys() : []), ...(fix ? fix.M.keys() : [])]), dvs = new Set([...dvLayers(h), ...(ex ? ex.bends.keys() : []), ...(fix ? fix.B.keys() : [])]), sprs = new Set([...sprLayers(h), ...(ex ? ex.spr.keys() : [])]), ords = orderContainers(h), hDv = new Set(dvLayers(h));
  // Wrap hair: the head turn's angles (the quick maxima; past the profile it holds) and the face's ball in the head's space
  const q = h.quick, wrapIds = new Set((h.wrap?.layers ?? []).filter((id) => get(id)));
  // Phase 0.8 Auto turn on a ball: the turn's angles at any pad place (Full 360: ±1 = the profile, ±2 = the back; else ±1 = the Quick
  // setup's maxima), and the elements it turns (set to "ball", with no Transform of yours anywhere: a layer you set follows your points)
  const [yawA, pitchA] = autoAngles(h, hx, hy);
  const autoSmall = new Set<Id>(), mine = new Set(xfLayers(h)), myDv = new Set(dvLayers(h));
  if (h.auto && h.el && h.wrap?.face && get(h.wrap.face)) for (const [id, e] of Object.entries(h.el)) {
    if (!get(id) || id === h.frame || id === h.wrap.face || elTurn(h, id) !== "ball") continue;
    if (e.r === "hairF") { if (!myDv.has(id)) wrapIds.add(id); } else if (!mine.has(id)) autoSmall.add(id);
  }
  const V = h.vol ? volAt(h.vol, hx * 90, Math.max(-1, Math.min(1, hy)) * (hy > 0 ? h.pit?.[0] ?? 28 : h.pit?.[1] ?? 24)) : null, flat = !V || (Math.abs(V.a) < 0.05 && !V.sp), vS = new Map<Id, BendD>(), vHide = new Set<Id>();      // a volume head: every shape's own bend (nothing to do while it looks straight at us)
  const yaw = h.auto ? yawA : q ? Math.max(-1, Math.min(1, hx)) * (hx > 0 ? q.r : q.l) : 0, pitch = h.auto ? pitchA : q ? Math.max(-1, Math.min(1, hy)) * (hy > 0 ? q.u : q.d) : 0;
  let ball: { cx: number; cy: number; R: number; Ry: number } | null = null;
  if ((wrapIds.size || autoSmall.size) && h.wrap?.face && (Math.abs(yaw) > 1e-6 || Math.abs(pitch) > 1e-6)) { const f = get(h.wrap!.face), F = f && toHead(f.parent), b = f && F ? boxInParent(get, f, baseT(f)) : null; if (b && F) { const P = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => affApply(F, x, y)), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); ball = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, R: (x1 - x0) / 2 || 1, Ry: (y1 - y0) / 2 || 1 }; } }
  // seen from behind (past 100 deg) the back hair comes over the face and the front hair goes (it would be pressed into a strip); past
  // the profile a one-drawing head needs your back / side sprites for a true back view (as Cartoon Animator's)
  // (smoothly: from 95 to 115 deg the face takes the back hair's colour (the back of the head) and the front hair fades out over it, then
  // the back hair comes to the front;
  // the front hair's wrap holds at 88 deg - further round the ball its points would jump from one side to the other)
  const bt = h.auto ? Math.max(0, Math.min(1, (Math.abs(yaw) - 95) / 20)) : 0, fadeB = bt * bt * (3 - 2 * bt), behind = fadeB >= 1 - 1e-6;
  const backHair = fadeB > 0 ? Object.entries(h.el ?? {}).filter(([id, e]) => e.r === "hairB" && get(id)?.parent === h.frame).map(([id]) => id) : [];
  const FADES = new Set(["hairF", "eye", "iris", "brow", "nose", "mouth", "blush", "extra"]);      // (the features left on the face's far edge go with it)
  const fading = fadeB > 0 ? Object.entries(h.el ?? {}).filter(([, e]) => FADES.has(e.r ?? "")).map(([id]) => id).filter((q) => !!get(q)) : [];
  { // the face's colour: skin -> the back hair's colour (extra.h3f keeps its own fill)
    const hairC = (() => { for (const id of Object.entries(h.el ?? {}).filter(([, e]) => e.r === "hairB").map(([q]) => q)) for (const sh of shapesUnder(get, id)) if (sh.fill?.type === "solid") return sh.fill.color; return null; })();
    for (const sh of h.wrap?.face ? shapesUnder(get, h.wrap.face) : []) {
      const e = sh.extra as { h3f?: { fill: Paint | null } } | undefined, own = e?.h3f ? e.h3f.fill : sh.fill;
      if (fadeB > 0 && hairC && own?.type === "solid") { const want: Paint = { ...own, color: mixHex(own.color, hairC, Math.round(fadeB * 40) / 40) }; if (JSON.stringify(sh.fill) !== JSON.stringify(want)) put({ ...sh, fill: want, extra: { ...(e ?? {}), h3f: { fill: own } } as never }); }
      else if (e?.h3f) put({ ...sh, fill: e.h3f.fill, extra: dropKey(e as Record<string, unknown>, "h3f") as never });
    }
  }
  for (const id of fading) xfs.add(id);
  if (behind) for (const id of [...wrapIds]) { wrapIds.delete(id); xfs.add(id); }
  if (!ball) { wrapIds.clear(); autoSmall.clear(); }
  for (const id of wrapIds) dvs.add(id);
  for (const id of autoSmall) xfs.add(id);
  // layers whose settings were removed: back to their own (only nodes that still carry a head-turn mark are touched)
  if (V) for (const [id, e] of Object.entries(h.vol!.el)) { const n = get(id); if (!n || n.kind !== "shape") continue; if (!flat || h.vol!.under?.[id] !== undefined || e.k === "b") { dvs.add(id); vS.set(id, { t: "vol", q: V, e }); } }
  if (V) for (const id of Object.keys(h.vol!.own)) if (get(id)) dvs.add(id);
  const keepDv = new Set<Id>(); for (const id of dvs) for (const s of shapesUnder(get, id)) keepDv.add(s.id);
  restoreHead(get, put, charId, { xf: xfs, dv: keepDv, spr: sprs, ord: new Set(ords) });
  // Deform: every bend of a layer, in the head's space on its box as drawn: the expressions' (F3) first, then the head turn's (F2b);
  // a shape takes the bends of its own layer and of the layers above it (an eyelid inside the eye), deepest first
  type Bend = BendD;
  const exB = new Map<Id, Bend>(), hB = new Map<Id, Bend>(), wB = new Map<Id, Bend>();
  for (const id of wrapIds) { const B = ball!; wB.set(id, { t: "wrap", cx: B.cx, cy: B.cy, R: B.R, Ry: B.Ry, yaw: h.auto ? Math.max(-88, Math.min(88, yaw)) : yaw, pitch }); }
  for (const id of dvs) {
    if (vS.has(id) || h.vol?.own[id]) continue;
    const L = get(id); if (!L || id === h.frame) continue; const F = frameOf(L); if (!F) continue;
    const b = boxInParent(get, L, baseT(L)); if (!b) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(F, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
    const bw = x1 - x0 || 1, bh = y1 - y0 || 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (hDv.has(id)) { const D = dvAt(h, id, hx, hy), g = gridOf(h, id); if (D.some((q) => Math.abs(q) > 1e-9)) hB.set(id, { t: "lat", x0, y0, bw, bh, g, D: [...D] }); }
    const fb = fix?.B.get(id); if (fb) hB.set(id, fb);
    const eb = ex?.bends.get(id); if (eb?.length) exB.set(id, { t: "exp", cx, cy, bw, bh, eb: eb.map((q) => ({ w: q.w, area: q.area, dv32: Array.from(q.dv32) })) });
  }
  const bentShapes = new Set<Id>(); for (const id of [...exB.keys(), ...wB.keys(), ...hB.keys()]) for (const s of shapesUnder(get, id)) bentShapes.add(s.id);
  for (const id of vS.keys()) bentShapes.add(id); if (V) for (const id of Object.keys(h.vol!.own)) if (get(id)) bentShapes.add(id);
  for (const id of keepDv) { if (bentShapes.has(id)) continue; const s = get(id); if (s?.kind === "shape" && (s.extra as { h3g?: H3G } | undefined)?.h3g) put({ ...s, geom: baseGeom(s), extra: dropKey(s.extra as Record<string, unknown>, "h3g") as never }); }      // nothing bends it now
  for (const id of keepDv) { if (bentShapes.has(id)) continue; const s = get(id); if (s?.kind === "shape") unWarp(s, put); }
  for (const sid of bentShapes) {
    const s = get(sid); if (!s || s.kind !== "shape") continue; const M = toHead(sid); if (!M) continue; const Mi = affInv(M);
    const chain: Id[] = []; for (let q: SceneNode | undefined = s, d = 0; q && q.id !== h.frame && q.id !== charId && d < 14; q = q.parent ? get(q.parent) : undefined, d++) chain.push(q.id);      // the shape, then up
    const fns = [...chain.map((q) => exB.get(q)), ...chain.map((q) => wB.get(q)), ...chain.map((q) => hB.get(q)), vS.get(sid)].filter((q): q is Bend => !!q);
    if (isPicture(s)) {      // a picture (CTA: PSD layers): its bitmap bends on a mesh, the rect stays
      const e3 = s.extra as { h3w?: { w: Warp | null } } | undefined, w0 = e3?.h3w ? e3.h3w.w ?? undefined : s.warp, w: Warp = { kind: "h360", ...(w0 ? { base: w0 } : {}), M, Mi, bs: fns };
      if (!sameWarp(s.warp, w)) put({ ...s, warp: w, extra: { ...((s.extra as object) ?? {}), h3w: { w: w0 ?? null } } as never }); continue;
    }
    const own = V ? h.vol!.own[sid] : undefined;
    if (own) { const o = own === "skin" || own === "line" ? (flat ? "" : volOwn(V!, own)) : volOwn(V!, own), b0 = baseGeom(s), g: Geom = o ? { type: "path", d: Mi[0] === 1 && !Mi[1] && !Mi[2] && Mi[3] === 1 && !Mi[4] && !Mi[5] ? o : toD(mapPaths(geomToPaths({ type: "path", d: o }), (x, y) => affApply(Mi, x, y))) } : b0; if (o === null) vHide.add(sid); if (o === "" || o === null) { if ((s.extra as { h3g?: H3G } | undefined)?.h3g) put({ ...s, geom: b0, extra: dropKey(s.extra as Record<string, unknown>, "h3g") as never }); continue; } if (g.type === "path" && s.geom.type === "path" && s.geom.d === g.d) continue; put({ ...s, geom: g, extra: { ...((s.extra as object) ?? {}), h3g: { geom: b0, d: (g as { d: string }).d } } as never }); continue; }
    const ve = h.vol?.el[sid]; if (V && ve && (ve.k === "h" || ve.k === "b") && vS.has(sid)) {      // hair: cut where it goes round the edge
      const b0 = baseGeom(s), id = Mi[0] === 1 && !Mi[1] && !Mi[2] && Mi[3] === 1 && !Mi[4] && !Mi[5], cut = volCut(V, ve, flatPts(b0, M)), P = (p: [number, number]) => { const [x, y] = id ? p : affApply(Mi, p[0], p[1]); return `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`; };
      if (!cut.length) { vHide.add(sid); if ((s.extra as { h3g?: H3G } | undefined)?.h3g) put({ ...s, geom: b0, extra: dropKey(s.extra as Record<string, unknown>, "h3g") as never }); continue; } const d = cut.map((q) => `M ${q.pts.map(P).join(" L ")}${q.closed ? " Z" : ""}`).join(" "); if (s.geom.type === "path" && s.geom.d === d) continue; put({ ...s, geom: { type: "path", d, ...(b0.type === "path" && b0.evenodd ? { evenodd: true } : {}) }, extra: { ...((s.extra as object) ?? {}), h3g: { geom: b0, d } } as never }); continue;
    }
    const base = baseGeom(s), d = toD(mapPaths(geomToPaths(base), (x, y) => { let [X, Y] = affApply(M, x, y); for (const f of fns) [X, Y] = bendD(f, X, Y); return affApply(Mi, X, Y); }, SUBDIV));
    if (s.geom.type === "path" && s.geom.d === d) continue;
    put({ ...s, geom: { type: "path", d, ...(base.type === "path" && base.evenodd ? { evenodd: true } : {}) }, extra: { ...((s.extra as object) ?? {}), h3g: { geom: base, d } } as never });
  }
  // Sprite: a sprite layer shows the element its zone picks (its children = its elements); an expression's element wins while it is on
  for (const id of sprs) {
    const L = get(id); if (!L || L.kind !== "group" || L.children.length < 2) continue;
    const N = L.children.length, clampK = (q: number) => Math.max(0, Math.min(N - 1, q)), k = clampK(ex?.spr.get(id) ?? sprAt(h, id, hx, hy) ?? 0), e3 = L.extra as { h3s?: { base: Record<Id, boolean>; op?: Record<Id, number> } } | undefined;
    const op0: Record<Id, number> = e3?.h3s?.op ?? Object.fromEntries(L.children.map((c) => [c, get(c)?.opacity ?? 1]));
    if (!e3?.h3s?.op) put({ ...L, extra: { ...(e3 ?? {}), h3s: { base: e3?.h3s?.base ?? Object.fromEntries(L.children.map((c) => [c, get(c)?.visible !== false])), op: op0 } } as never });
    // Phase 0.8 Smooth Mode: near the place where the element changes (along the turn), the next one fades in over the old over smooth deg
    const op = new Map<number, number>([[k, 1]]), sm = smoothDeg(h), span = h.layout === "full" ? 90 : (hx >= 0 ? h.quick?.r : h.quick?.l) ?? 40, dl = sm / 2 / span;
    if (dl > 1e-6 && ex?.spr.get(id) === undefined) {
      const at = (x: number) => clampK(sprAt(h, id, x, hy) ?? 0), k0 = at(hx - dl), k1 = at(hx + dl);
      if (k0 !== k1) { let a = hx - dl, b = hx + dl; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (at(m) === k0) a = m; else b = m; }
        const t0 = Math.max(0, Math.min(1, (hx - (a - dl)) / (2 * dl))), t = t0 * t0 * (3 - 2 * t0); op.clear();
        if (k1 > k0) { op.set(k0, 1); op.set(k1, t); } else { op.set(k1, 1); op.set(k0, 1 - t); }      // the one drawn on top fades; the one under it stays solid (no see-through head)
        for (const [q, v] of [...op]) if (v < 1e-3) op.delete(q); }
    }
    L.children.forEach((c, i) => { const n = get(c); if (!n) return; const vis = op.has(i), o = (op0[c] ?? 1) * (op.get(i) ?? 1); if (n.visible !== vis || (vis && Math.abs(n.opacity - o) > 1e-4)) put({ ...n, visible: vis, ...(vis ? { opacity: o } : {}) }); });
  }
  // Transform: the expression's move (F3) first, then the head turn's, round the layer's centre in the head's space
  for (const id of xfs) {
    const n = get(id); if (!n || id === h.frame) continue;
    const e3 = n.extra as { h3?: H3 } | undefined, eo = ex?.xf.get(id), oe: Full = eo ? { ...eo, h: 0 } : ZERO;
    const base = baseT(n), baseO = e3?.h3 ? e3.h3.o : n.opacity;
    let o = xfAt(h, id, hx, hy);
    if (behind && h.el?.[id]?.r === "hairF") o = { ...o, h: 1 };
    if (autoSmall.has(id) && ball) {      // Phase 0.8: turned on the ball from its place at the front
      const F0 = frameOf(n), b0 = F0 && boxInParent(get, n, base);
      if (F0 && b0) { const [qx, qy] = affApply(F0, (b0.x0 + b0.x1) / 2, (b0.y0 + b0.y1) / 2), B = ball, r = h.el?.[id]?.r, k = ballXf((qx - B.cx) / B.R, (qy - B.cy) / B.Ry, elDepth(h, id), yaw, pitch, r !== "nose" && r !== "ear"); o = sumF(o, { x: k.dx * B.R, y: k.dy * B.Ry, r: 0, sx: k.sx, sy: k.sy, h: k.hide ? 1 : 0 }); }
    }
    const fade = fading.includes(id) ? 1 - fadeB : 1, fm = fix?.M.get(id);
    if (isZero(o) && isZero(oe) && fade >= 1 && !fm) { if (e3?.h3) { const { h3: _h, ...rest } = e3; void _h; put({ ...n, t: base, opacity: baseO, extra: (Object.keys(rest).length ? rest : undefined) as never }); } continue; }
    const F = frameOf(n); if (!F) continue;
    const b = boxInParent(get, n, base); if (!b) continue;
    let [px, py] = affApply(F, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); if (V && !flat) { const p = volPoint(V, { k: "f" }, px, py); px = p[0]; py = p[1]; }      // the pivot: the layer's centre (in the head's space), where the turn has put it
    const O0 = affMul(xfAff(o, px, py), xfAff(oe, px, py)), O = fm ? affMul(fm.M, O0) : O0;
    const t = decomposeT(affMul(affMul(affMul(affInv(F), O), F), affOf(base))), op = o.h >= 0.5 || fm?.hide ? 0 : baseO * fade;      // hide switches (half way between the points), never a see-through fade (Ben's fringe was half transparent at 3/4)
    if (sameT(t, n.t) && near(op, n.opacity) && e3?.h3) continue;      // (fade: the back hair coming over the face, Phase 0.8)
    put({ ...n, t, opacity: op, extra: { ...(e3 ?? {}), h3: { t: base, at: t, o: baseO } } as never });
  }
  if (V) volShow(get, put, h.vol!, V, vS, vHide, toHead);
  // layer order inside head parts (the character's own children: applyRigs orders them with headPartOrder)
  for (const c of new Set([...ords, ...(h.auto || h.vol || fix?.order ? [h.frame] : [])])) {
    if (c === charId) continue;
    const g = get(c); if (!g || g.kind !== "group") continue;
    const ex = g.extra as { h3o?: { base: Id[]; at: Id[] } } | undefined, same = (a: Id[], b: Id[] | undefined) => !!b && a.length === b.length && a.every((q, i) => q === b[i]);
    const base = ex?.h3o && same(g.children, ex.h3o.at) ? ex.h3o.base : g.children, volO = V && c === h.frame && !flat ? volOrder(V, base) : null, want0 = volO && !same(volO, base) ? volO : orderAt(h, c, hx, hy) ?? (c === h.frame && backHair.length && behind ? [...base.filter((q) => !backHair.includes(q)), ...backHair] : null), want = c === h.frame && fix?.order ? fixOrder(get, h, refillOrder(base, want0 ?? base), fix.order, fix.was ?? fix.order) : want0;
    if (!want) { if (ex?.h3o) { const { h3o: _o, ...rest } = ex; void _o; put({ ...g, children: base, extra: (Object.keys(rest).length ? rest : undefined) as never }); } continue; }
    const next = refillOrder(base, want); if (same(next, g.children) && ex?.h3o) continue;
    put({ ...g, children: next, extra: { ...(ex ?? {}), h3o: { base, at: next } } as never });
  }
}
/** a volume head: what has gone behind the edge is not drawn (its lines would lie on the outline), the back hair's outline grows in */
function volShow(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, v: HeadVol, V: VolAt, vS: Map<Id, BendD>, hide: Set<Id>, toHead: (id: Id) => Aff | null) {
  for (const id of [...Object.keys(v.el), ...Object.keys(v.own)]) {
    const n = get(id); if (!n || n.kind !== "shape") continue; const e = v.el[id], x = n.extra as { h3v?: { o: number } } | undefined, o0 = x?.h3v ? x.h3v.o : n.opacity; let k = hide.has(id) ? 0 : 1;
    if (e && k) { if (e.k === "s") k = volFade(V, "wing"); else if (e.k === "o" && e.ln) k = Math.abs(V.a) > 100 ? 0 : 1; else if (e.k === "h" && !e.hat) k = volFade(V, e.ln ? "line" : "front"); else if (e.k === "b") k = v.under?.[id] !== undefined || n.stroke ? volFade(V, "back") : Math.abs(V.a) < 0.05 ? 0 : 1;
      if (k && (e.k === "f" || e.k === "n" || e.k === "m") && vS.has(id)) { const b = geomBox(baseGeom(n)), M = toHead(id); if (M) { const w = b.x1 - b.x0, h = b.y1 - b.y0, seen = [0.1, 0.5, 0.9].some((ux) => [0.25, 0.5, 0.75].some((uy) => { const [X, Y] = affApply(M, b.x0 + w * ux, b.y0 + h * uy); return !volPoint(V, e, X, Y)[2]; })); if (!seen) k = 0; else if (e.k === "f" && Math.abs(V.a) > 30) { const [X, Y] = affApply(M, b.x0 + w / 2, b.y0 + h / 2), wide = Math.abs(volPoint(V, e, X + 0.7, Y)[0] - volPoint(V, e, X - 0.7, Y)[0]) / 1.4; k *= sst(0.26, 0.4, wide); } } } }      // (the far eye and brow close to the edge: slivers a hair wide read as marks on the face)
    const o = o0 * k; if (Math.abs(n.opacity - o) < 1e-4 && (k === 1) === !x?.h3v) continue;
    if (k === 1) put({ ...n, opacity: o0, extra: dropKey(n.extra as Record<string, unknown>, "h3v") as never }); else put({ ...n, opacity: o, extra: { ...((n.extra as object) ?? {}), h3v: { o: o0 } } as never });
  }
}
/** the head's layers in the order you set at a point */
function fixOrder(get: (id: Id) => SceneNode | undefined, h: Head360, now: Id[], names: string[], was: string[]): Id[] {
  // only the names you moved change their place (`was` = the order at that point before): a name's shown layer goes, with its line, right in
  // front of the layer it was put on; layers of the same name that lie elsewhere on purpose (a far ear's line, a nose's line) stay there
  const own = new Map<Id, string>(); for (const [n, ids] of Object.entries(h.sets ?? {})) for (const id of ids) own.set(id, n);
  const at = new Map(was.map((n, i) => [n, i])), seq = names.filter((n) => at.has(n)), best: number[] = [], prev: number[] = [];
  seq.forEach((n, i) => { best[i] = 1; prev[i] = -1; for (let j = 0; j < i; j++) if (at.get(seq[j])! < at.get(n)! && best[j] + 1 > best[i]) { best[i] = best[j] + 1; prev[i] = j; } });
  let e = best.reduce((a, b, i) => (b > (best[a] ?? 0) ? i : a), 0); const stay = new Set<string>(); while (e >= 0 && seq.length) { stay.add(seq[e]); e = prev[e]; }
  let out = [...now]; const top = (n: string) => topLayer(get, out, own, n), moved = seq.filter((n) => !stay.has(n));
  for (let i = 0; i < seq.length; i++) { const n = seq[i]; if (stay.has(n)) continue; const t = top(n); if (!t) continue; const nm = (get(t)?.name ?? "") + "_line", mine = out.filter((q) => q === t || (own.get(q) === n && get(q)?.name === nm)); if (mine[mine.length - 1] !== t) mine.push(...mine.splice(mine.indexOf(t), 1));
    const rest = out.filter((q) => !mine.includes(q)); let p = i - 1; while (p >= 0 && !top(seq[p])) p--;
    const under = p >= 0 ? topLayer(get, rest, own, seq[p]) : null, over = seq.slice(i + 1).map((q) => rest.find((c) => own.get(c) === q)).find((q) => !!q);
    const k = under ? rest.indexOf(under) + 1 : over ? rest.indexOf(over) : 0; out = [...rest.slice(0, k), ...mine, ...rest.slice(k)]; stay.add(n); }
  // an order saved before the iris had its own name (it was part of "Eye L / R"): a moved eye takes its iris along, right in front of it
  for (const [n, ids] of Object.entries(h.sets ?? {})) { const p = withName(n); if (!p || at.has(n) || !moved.includes(p)) continue; const eye = top(p), mine = out.filter((q) => ids.includes(q)); if (!eye || !mine.length) continue;
    const rest = out.filter((q) => !mine.includes(q)), k = rest.indexOf(eye) + 1; out = [...rest.slice(0, k), ...mine, ...rest.slice(k)]; }
  return out;
}
/** the frontmost shown layer of a name in this list (else its frontmost one): what "Nose" or "Ear L" is at this angle */
function topLayer(get: (id: Id) => SceneNode | undefined, list: Id[], own: Map<Id, string>, n: string): Id | null {
  const shown = (q: SceneNode | undefined, d = 0): boolean => !!q && q.visible && d < 12 && (q.kind !== "group" || q.children.some((c) => shown(get(c), d + 1))); let any: Id | null = null;
  for (let i = list.length - 1; i >= 0; i--) { if (own.get(list[i]) !== n || /_line$/.test(get(list[i])?.name ?? "")) continue; if (shown(get(list[i]))) return list[i]; any ??= list[i]; } return any;
}
/** the names in the order they lie now, back to front */
export function nameOrder(get: (id: Id) => SceneNode | undefined, h: Head360, list: Id[]): string[] {
  const own = new Map<Id, string>(); for (const [n, ids] of Object.entries(h.sets ?? {})) for (const id of ids) own.set(id, n);
  const inList = (id: Id): number => { for (let q = get(id), d = 0; q && d < 8; q = q.parent ? get(q.parent) : undefined, d++) { const i = list.indexOf(q.id); if (i >= 0) return i; } return -1; };      // (an iris inside its eye's layer lies right in front of that eye)
  return Object.keys(h.sets ?? {}).map((n) => { const t = topLayer(get, list, own, n), i = t ? list.indexOf(t) : -1, j = i < 0 ? Math.max(-1, ...(h.sets![n] ?? []).map(inList)) : -1; return [n, i >= 0 ? i : j >= 0 ? j + 0.5 : -1] as const; }).sort((a, b) => a[1] - b[1]).map((q) => q[0]);
}
/** the box a name's layers fill at this turn, in the head's space (as drawn: without your changes) */
export function setBox(get: (id: Id) => SceneNode | undefined, ids: Id[], frameOf: (n: SceneNode) => Aff | null, baseT: (n: SceneNode) => Transform, bent = false): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const seen = (n: SceneNode | undefined, d = 0): boolean => !!n && n.visible && d < 12 && (n.kind !== "group" || n.children.some((c) => seen(get(c), d + 1))), two = ids.some((q) => { const n = get(q); return !!n && !/_(line|side)$/.test(n.name) && seen(n); });      // (a nose from the side waits behind the face while the front nose shows: not part of what you see)
  for (const id of ids) { const n = get(id); if (!n || !n.visible || /_line$/.test(n.name) || (two && /_side$/.test(n.name))) continue; const rest = n.kind === "group" ? n.children.map((c) => get(c)).find((c) => c?.name === "Neutral") : undefined;      // (a mouth: its shape at rest, so the box stays the same while it speaks)
    const F0 = frameOf(n), F = F0 && rest ? affMul(F0, affOf(baseT(n))) : F0, b = F && boxInParent(get, rest ?? n, rest ? rest.t : baseT(n), bent); if (!F || !b) continue; for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(F, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
/** every name's box at this turn (the head's space, as drawn), and that space on the character */
export function headBoxes(s: { nodes: Record<Id, SceneNode> }, charId: Id, h: Head360, seen = false): Record<string, { x0: number; y0: number; x1: number; y1: number }> {      // seen: where the turn shows them now (a volume head bends its shapes), still without your changes
  const get = (q: Id) => s.nodes[q], H = get(h.frame); if (!H) return {}; const Ai = affInv(affOf(H.t)), bt = (n: SceneNode): Transform => { if (n.parent === charId) return n.t; const e = (n.extra as { h3?: H3 } | undefined)?.h3; return e && sameT(n.t, e.at) ? e.t : n.t; };
  const up = (id: Id | null | undefined, d = 0): Aff | null => { if (!id || d > 12) return null; if (id === h.frame) return [1, 0, 0, 1, 0, 0]; if (id === charId) return Ai; const n = get(id); if (!n) return null; const u = up(n.parent, d + 1); return u ? affMul(u, affOf(bt(n))) : null; };
  const out: ReturnType<typeof headBoxes> = {}; for (const [n, ids] of Object.entries(h.sets ?? {})) { const b = setBox(get, ids, (q) => up(q.parent), bt, seen); if (b) out[n] = b; } return out;
}
headBoxes.space = (s: { nodes: Record<Id, SceneNode> }, h: Head360): Aff => affOf(s.nodes[h.frame]!.t);
/** the name whose changes a name also takes: an iris goes with its eye (Iris L -> Eye L); null = it stands alone */
export const withName = (n: string): string | null => (/^Iris( [LR])?$/.test(n) ? "Eye" + n.slice(4) : null);
/** is this node inside one of these nodes */
const under = (get: (id: Id) => SceneNode | undefined, id: Id, ids: Id[]): boolean => { for (let q = get(id)?.parent, d = 0; q && d < 12; q = get(q)?.parent, d++) if (ids.includes(q)) return true; return false; };
export interface FixAt { M: Map<Id, { M: Aff; hide: boolean }>; B: Map<Id, BendD>; order: string[] | null; was?: string[] }
function fixOf(get: (id: Id) => SceneNode | undefined, _charId: Id, h: Head360, hx: number, hy: number, frameOf: (n: SceneNode) => Aff | null, baseT: (n: SceneNode) => Transform): FixAt {
  const f = h.fix!, H: Head360 = { layout: f.layout, frame: h.frame, pts: f.pts, grid: f.grid }, [x, y] = fixPlace(f, hx, hy), W = h.fw ?? 1, out: FixAt = { M: new Map(), B: new Map(), order: null };
  const xf = new Set(xfLayers(H)), dv = new Set(dvLayers(H));
  // one name's own change at this turn (null = it has none here)
  type One = { ids: Id[]; M: Aff | null; hide: boolean; B: BendD | null };
  const memo = new Map<string, One | null>(), one = (n: string): One | null => { if (memo.has(n)) return memo.get(n)!;
    const ids = (h.sets?.[n] ?? []).filter((q) => get(q)); let r: One | null = null;
    if (ids.length) { const o0 = xf.has(n) ? xfAt(H, n, x, y) : ZERO, o = { ...o0, x: o0.x * W, y: o0.y * W }, D = dv.has(n) ? dvAt(H, n, x, y) : [], bent = D.some((q) => Math.abs(q) > 1e-9), b = !isZero(o) || bent ? setBox(get, ids, frameOf, baseT) : null;
      r = { ids, M: b && !isZero(o) ? xfAff(o, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) : null, hide: !!b && !isZero(o) && o.h >= 0.5, B: b && bent ? { t: "lat", x0: b.x0, y0: b.y0, bw: b.x1 - b.x0 || 1, bh: b.y1 - b.y0 || 1, g: gridOf(H, n), D: [...D] } : null }; }
    memo.set(n, r); return r; };
  // an iris goes with its eye (the eye's move / turn / size / bend / hide), its own change on top
  const names = new Set([...xf, ...dv]); for (const n of Object.keys(h.sets ?? {})) { const p = withName(n); if (p && (xf.has(p) || dv.has(p))) names.add(n); }
  for (const n of names) {
    const a = one(n); if (!a) continue; const p = withName(n), e0 = p ? one(p) : null, e = e0 && a.ids.some((q) => under(get, q, e0.ids)) ? null : e0;      // (an iris INSIDE its eye's layer moves with that layer anyway)
    const M = a.M && e?.M ? affMul(e.M, a.M) : a.M ?? e?.M ?? null, hide = a.hide || !!e?.hide, B = a.B ?? e?.B ?? null;
    if (M) for (const id of a.ids) out.M.set(id, { M, hide });
    if (B) for (const id of a.ids) out.B.set(id, B);
  }
  // the order: the nearest point of the grid, if you changed it there
  if (Object.values(f.pts).some((p) => p.order?.head)) { let k = "", d = Infinity; for (const [a, b] of padPoints(f.layout)) { const q = Math.hypot(a - x, b - y); if (q < d - 1e-6) { d = q; k = pkey(a, b); } } out.order = f.pts[k]?.order?.head ?? null; out.was = f.pts[k]?.order?.was; }
  return out;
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
