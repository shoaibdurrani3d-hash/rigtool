// Mesh warps (A1, the Cartoon Animator way of bending): a shape that bends (bones, later FFD cages and springs) keeps its drawn outline and
// its cached bitmap; it carries a small WARP description instead, and the renderer draws the bitmap on a grid of triangles whose corners
// are moved by warpPoint. Nothing is re-rasterised when the pose changes - only the grid corners move. Plain data (rebuilt every time the
// rig is evaluated), so it clones / serialises like the rest of the node.
import { affApply, type Aff } from "./geom";
import { bendPoint } from "./bend";
import { cageField, type FfdPart } from "./ffd";
import { skinBlend } from "./skinFast";
import { skinAt } from "./skinMesh";
import type { SubMesh } from "./subdiv";

// kind "skin": the shape follows several bones. L = shape-local -> character REST space; Li = character POSED space -> shape-local (the
// inverse of the shape's posed matrix); b = 10 numbers per bone: D (6) = posed * rest^-1, then the rest segment head (2) and tip (2);
// k = weight falloff power (smooth = low), eps = distance softening
export interface SkinWarp { kind: "skin"; L: Aff; Li: Aff; b: number[]; k: number; eps: number }
// kind "bend" (V3, core/bend.ts): the shape follows a bone CHAIN along a curved centre line. c / z / r / keep = the packed chain;
// g = the mesh rows: ax = the axis the limb runs along in the shape's units (0 = x, 1 = y), zs = the bend zones on it (pairs), bend /
// rest = cells inside / outside a zone, across = cells across
export interface BendWarp { kind: "bend"; L: Aff; Li: Aff; c: number[]; z: number[]; r: number; keep: number; g?: { ax: 0 | 1; zs: number[]; bend: number; rest: number; across: number } }
// kind "cage" (V6 FFD): the shape (after its own warp, if any - the bones') is bent by the FFD layers of a target (an object, a group or
// a character). M = shape-local -> the target's space, Mi = its inverse, B = the lattice box in the target's space (x0, y0, x1, y1),
// ls = the layers' point moves now (box units, intensity applied); they add up
// fb (V6b Free Bones): the target's bones first (10 numbers per bone: rest -> posed, rest head, rest tip; pins = identity), then the lattice
export interface CageWarp { kind: "cage"; base?: Warp; M: Aff; Mi: Aff; B: number[]; ls: FfdPart[]; fb?: { b: number[]; k: number; eps: number; q?: number; ids?: string[]; pars?: string[]; mesh?: SubMesh } }
// kind "h360" (360 Head Creator Deform on a PICTURE layer - CTA's cat is a PSD): the head turn's bends (lattice / wrap / expression) moved
// onto the picture's mesh instead of rewriting a path. M = shape-local -> the head's space, Mi = its inverse, bs = plain bend data that
// head360 evaluates (a hook: no import cycle)
export interface H360Warp { kind: "h360"; base?: Warp; M: Aff; Mi: Aff; bs: unknown[] }
export const h360Hook: { f?: (bs: unknown[], X: number, Y: number) => [number, number] } = {};
export type Warp = SkinWarp | BendWarp | CageWarp | H360Warp;

// a point of the shape (its own local units, as drawn) -> where the warp puts it (same local units)
export function warpPoint(w: Warp, x: number, y: number): [number, number] {
  if (w.kind === "h360") {
    const [bx, by] = w.base ? warpPoint(w.base, x, y) : [x, y], M = w.M, X = M[0] * bx + M[2] * by + M[4], Y = M[1] * bx + M[3] * by + M[5];
    const r = h360Hook.f ? h360Hook.f(w.bs, X, Y) : [X, Y]; return affApply(w.Mi, r[0], r[1]);
  }
  if (w.kind === "cage") {
    const [bx, by] = w.base ? warpPoint(w.base, x, y) : [x, y], M = w.M; let tx = M[0] * bx + M[2] * by + M[4], ty = M[1] * bx + M[3] * by + M[5];
    if (w.fb) { const r = skinAt(w.fb, tx, ty); tx = r[0]; ty = r[1]; }      // owner 2026-12-11: the fast blend (same result)
    const B = w.B, bw = B[2] - B[0] || 1, bh = B[3] - B[1] || 1, u = (tx - B[0]) / bw, v = (ty - B[1]) / bh; let dx = 0, dy = 0;
    for (const l of w.ls) { const d = cageField(l.pts, l.nx, l.ny, l.m, u, v, l.s ?? 0); dx += d[0]; dy += d[1]; }
    return affApply(w.Mi, tx + dx * bw, ty + dy * bh);
  }
  if (w.kind === "bend") { const L = w.L, [px, py] = bendPoint(w, L[0] * x + L[2] * y + L[4], L[1] * x + L[3] * y + L[5]); return affApply(w.Li, px, py); }
  const L = w.L, rx = L[0] * x + L[2] * y + L[4], ry = L[1] * x + L[3] * y + L[5];
  if (!w.b.length) return [x, y];
  const r = skinBlend(w.b, w.k, w.eps, rx, ry, w.b);
  return affApply(w.Li, r[0], r[1]);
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
  if (a.kind === "h360" || b.kind === "h360") return a.kind === b.kind && JSON.stringify(a) === JSON.stringify(b);
  if (a.kind === "cage" || b.kind === "cage") return a.kind === "cage" && b.kind === "cage" && sameWarp(a.base, b.base) && JSON.stringify([a.M, a.Mi, a.B, a.ls, a.fb]) === JSON.stringify([b.M, b.Mi, b.B, b.ls, b.fb]);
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
  if (w.kind === "cage" && w.base) return gridLines(w.base, X0, X1, Y0, Y1, gx, gy);      // on top of a bend: its rows (dense in its zones)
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
