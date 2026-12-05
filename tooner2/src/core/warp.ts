// Mesh warps (A1, the Cartoon Animator way of bending): a shape that bends (bones, later FFD cages and springs) keeps its drawn outline and
// its cached bitmap; it carries a small WARP description instead, and the renderer draws the bitmap on a grid of triangles whose corners
// are moved by warpPoint. Nothing is re-rasterised when the pose changes - only the grid corners move. Plain data (rebuilt every time the
// rig is evaluated), so it clones / serialises like the rest of the node.
import { affApply, type Aff } from "./geom";
import { bendPoint } from "./bend";

// kind "skin": the shape follows several bones. L = shape-local -> character REST space; Li = character POSED space -> shape-local (the
// inverse of the shape's posed matrix); b = 10 numbers per bone: D (6) = posed * rest^-1, then the rest segment head (2) and tip (2);
// k = weight falloff power (smooth = low), eps = distance softening
export interface SkinWarp { kind: "skin"; L: Aff; Li: Aff; b: number[]; k: number; eps: number }
// kind "bend" (V3, core/bend.ts): the shape follows a bone CHAIN along a curved centre line. c / z / r / keep = the packed chain;
// g = the mesh rows: ax = the axis the limb runs along in the shape's units (0 = x, 1 = y), zs = the bend zones on it (pairs), bend /
// rest = cells inside / outside a zone, across = cells across
export interface BendWarp { kind: "bend"; L: Aff; Li: Aff; c: number[]; z: number[]; r: number; keep: number; g?: { ax: 0 | 1; zs: number[]; bend: number; rest: number; across: number } }
export type Warp = SkinWarp | BendWarp;

function segDist(px: number, py: number, hx: number, hy: number, tx: number, ty: number) {
  const vx = tx - hx, vy = ty - hy, L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((px - hx) * vx + (py - hy) * vy) / L2));
  return Math.hypot(px - hx - vx * u, py - hy - vy * u);
}
// a point of the shape (its own local units, as drawn) -> where the warp puts it (same local units)
export function warpPoint(w: Warp, x: number, y: number): [number, number] {
  if (w.kind === "bend") { const L = w.L, [px, py] = bendPoint(w, L[0] * x + L[2] * y + L[4], L[1] * x + L[3] * y + L[5]); return affApply(w.Li, px, py); }
  const L = w.L, b = w.b, rx = L[0] * x + L[2] * y + L[4], ry = L[1] * x + L[3] * y + L[5];
  let ox = 0, oy = 0, s = 0;
  for (let i = 0; i + 9 < b.length; i += 10) {
    const wt = 1 / Math.pow(segDist(rx, ry, b[i + 6], b[i + 7], b[i + 8], b[i + 9]) + w.eps, w.k);
    s += wt; ox += wt * (b[i] * rx + b[i + 2] * ry + b[i + 4]); oy += wt * (b[i + 1] * rx + b[i + 3] * ry + b[i + 5]);
  }
  if (s <= 0) return [x, y];
  return affApply(w.Li, ox / s, oy / s);
}
// the box a warped rectangle can reach (sampled on a 5 x 5 grid; enough for culling and selection boxes)
export function warpBox(w: Warp, x0: number, y0: number, x1: number, y1: number): { x0: number; y0: number; x1: number; y1: number } {
  let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) {
    const [x, y] = warpPoint(w, x0 + ((x1 - x0) * i) / 4, y0 + ((y1 - y0) * j) / 4);
    a0 = Math.min(a0, x); b0 = Math.min(b0, y); a1 = Math.max(a1, x); b1 = Math.max(b1, y);
  }
  return { x0: a0, y0: b0, x1: a1, y1: b1 };
}
// two warps that would draw the same (so applyRigs can keep the node object and the renderer its caches)
export function sameWarp(a: Warp | undefined, b: Warp | undefined): boolean {
  if (!a || !b) return a === b;
  const near = (p: ArrayLike<number>, q: ArrayLike<number>) => { if (p.length !== q.length) return false; for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - q[i]) > 1e-7) return false; return true; };
  if (a.kind === "bend" || b.kind === "bend") {
    if (a.kind !== "bend" || b.kind !== "bend" || a.r !== b.r || a.keep !== b.keep || JSON.stringify(a.g) !== JSON.stringify(b.g)) return false;
    return near(a.L, b.L) && near(a.Li, b.Li) && near(a.c, b.c) && near(a.z, b.z);
  }
  if (a.k !== b.k || a.eps !== b.eps || a.b.length !== b.b.length) return false;
  return near(a.L, b.L) && near(a.Li, b.Li) && near(a.b, b.b);
}
// the grid a warped shape is drawn on (renderer) and shown with (▦ Mesh): its lines in the shape's units. A bend warp: few rows outside
// the bend zones, dense ones inside (zx / zy = which cells lie in a zone); anything else: an even grid of gx x gy (max 24 x 24)
export function gridLines(w: Warp, X0: number, X1: number, Y0: number, Y1: number, gx: number, gy: number): { xs: number[]; ys: number[]; zx: boolean[]; zy: boolean[] } {
  const even = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  if (w.kind !== "bend" || !w.g) { const xs = even(X0, X1, gx), ys = even(Y0, Y1, gy); return { xs, ys, zx: xs.slice(1).map(() => false), zy: ys.slice(1).map(() => false) }; }
  const g = w.g, lo = g.ax === 0 ? X0 : Y0, hi = g.ax === 0 ? X1 : Y1, cuts: [number, number, boolean][] = [];
  let at = lo;
  for (let i = 0; i + 1 < g.zs.length; i += 2) { const a = Math.max(lo, Math.min(hi, g.zs[i])), b = Math.max(lo, Math.min(hi, g.zs[i + 1])); if (b <= at) continue; if (a > at) cuts.push([at, a, false]); cuts.push([Math.max(a, at), b, true]); at = b; }
  if (at < hi) cuts.push([at, hi, false]);
  let nb = Math.max(1, Math.round(g.bend)), nr = Math.max(1, Math.round(g.rest));
  const total = () => cuts.reduce((s, c) => s + (c[2] ? nb : nr), 0); while (total() > 24 && (nb > 1 || nr > 1)) { if (nb >= nr && nb > 1) nb--; else nr--; }
  const along = [lo], za: boolean[] = [];
  for (const [a, b, z] of cuts) { const n = z ? nb : nr; for (let i = 1; i <= n; i++) { along.push(a + ((b - a) * i) / n); za.push(z); } }
  const nc = Math.max(1, Math.min(24, Math.round(g.across))), cross = g.ax === 0 ? even(Y0, Y1, nc) : even(X0, X1, nc), zc = cross.slice(1).map(() => false);
  return g.ax === 0 ? { xs: along, ys: cross, zx: za, zy: zc } : { xs: cross, ys: along, zx: zc, zy: za };
}
