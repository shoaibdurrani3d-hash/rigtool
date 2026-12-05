// Mesh warps (A1, the Cartoon Animator way of bending): a shape that bends (bones, later FFD cages and springs) keeps its drawn outline and
// its cached bitmap; it carries a small WARP description instead, and the renderer draws the bitmap on a grid of triangles whose corners
// are moved by warpPoint. Nothing is re-rasterised when the pose changes - only the grid corners move. Plain data (rebuilt every time the
// rig is evaluated), so it clones / serialises like the rest of the node.
import { affApply, type Aff } from "./geom";

// kind "skin": the shape follows several bones. L = shape-local -> character REST space; Li = character POSED space -> shape-local (the
// inverse of the shape's posed matrix); b = 10 numbers per bone: D (6) = posed * rest^-1, then the rest segment head (2) and tip (2);
// k = weight falloff power (smooth = low), eps = distance softening
export interface SkinWarp { kind: "skin"; L: Aff; Li: Aff; b: number[]; k: number; eps: number }
export type Warp = SkinWarp;

function segDist(px: number, py: number, hx: number, hy: number, tx: number, ty: number) {
  const vx = tx - hx, vy = ty - hy, L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((px - hx) * vx + (py - hy) * vy) / L2));
  return Math.hypot(px - hx - vx * u, py - hy - vy * u);
}
// a point of the shape (its own local units, as drawn) -> where the warp puts it (same local units)
export function warpPoint(w: Warp, x: number, y: number): [number, number] {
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
  if (a.kind !== b.kind || a.k !== b.k || a.eps !== b.eps || a.b.length !== b.b.length) return false;
  const near = (p: ArrayLike<number>, q: ArrayLike<number>) => { for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - q[i]) > 1e-7) return false; return true; };
  return near(a.L, b.L) && near(a.Li, b.Li) && near(a.b, b.b);
}
