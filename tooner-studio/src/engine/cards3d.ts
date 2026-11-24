// 14P: "3D cards". Every art part of a flat-art skeleton character is a real flat CARD in the 3D scene: its art plane is placed with the part's bone 3D frame,
// the layer's yaw and the character placement, and projected vertex by vertex through the real perspective camera.
// A card is drawn from a texture (the part's vector art rasterised at a resolution that follows its size on screen, or the part's picture) through an ADAPTIVE grid of
// affine triangles: one plain drawImage when the projected card is (nearly) affine, 2x2 ... 12x12 cells when perspective bends it, so the picture is a true projective map.
// The same code runs in the viewport, the preview and the HQ export (renderFrame).
import { appearanceAt } from "../vector/animate";
import { drawAppearance } from "../vector/stroke";
import { itemPoints } from "../rig/bones";
import { mapPathFn } from "../rig/rigpose";
import type { PartItem } from "../rig/svg";
import type { Appearance } from "../vector/stroke";

export type P3 = (x: number, y: number) => [number, number, number] | null;      // art (x, y) -> comp px x, y + camera depth
export interface CardInfo { P3: P3; back: boolean; depth: number; box: [number, number, number, number] | null; n: number; V?: (x: number, y: number, z: number) => [number, number, number] | null; bend?: boolean; thick?: number; zi?: number; flip?: number }      // 14Q: V = the skinned 3D vertex (art x, y, local z -> comp px + depth)

// ---- part boxes -----------------------------------------------------------
const BOX = new WeakMap<object, { x0: number; y0: number; x1: number; y1: number; pad: number } | null>();
export function itemBox(item: PartItem) {
  const items = [item];
  let b = BOX.get(item);
  if (b !== undefined) return b;
  const pts = itemPoints(items);
  if (!pts.length) { BOX.set(item, null); return null; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, w = 0;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  for (const it of items) if (it.kind === "vector") for (const a of it.appearance.items) if (a.kind === "stroke") w = Math.max(w, a.width * (a.widths.length ? Math.max(1, ...a.widths.map((q) => Math.max(q.l, q.r))) : 1));
  b = { x0, y0, x1, y1, pad: w * 0.75 + 4 };
  BOX.set(item, b);
  return b;
}

// ---- textures ------------------------------------------------------------
// A texture = a RUN of consecutive vector items of one part (drawn in order into one canvas) so a part is one card draw, not one per path.
export interface Tex { cv: HTMLCanvasElement; x0: number; y0: number; k: number; occ?: Uint8Array }
export const OCC = 32;
const TEX = new WeakMap<object, Map<string, Tex>>();
let SCRATCH: HTMLCanvasElement | null = null;
const animated = new WeakMap<object, boolean>();
export const bucketK = (k: number) => Math.pow(2, Math.round(Math.log2(Math.max(0.2, k)) * 2) / 2);      // half-octave steps: no re-raster while it zooms a little
export const C3S = ((globalThis as unknown as { __C3S?: { t: number; n: number; cells: number; px: number; tex: number; tt: number } }).__C3S ||= { t: 0, n: 0, cells: 0, px: 0, tex: 0, tt: 0 });
type VecItem = PartItem & { kind: "vector" };
export function runBox(run: VecItem[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, pad = 0;
  for (const it of run) { const b = itemBox(it); if (b) { x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); pad = Math.max(pad, b.pad); } }
  return x1 >= x0 ? { x0, y0, x1, y1, pad } : null;
}
export function runTexture(run: VecItem[], kWant: number, t: number, volatile: boolean, mapRest?: (x: number, y: number) => [number, number], apOver?: (Appearance | undefined)[]): Tex | null {
  const T1 = performance.now();
  try { return runTexture0(run, kWant, t, volatile, mapRest, apOver); } finally { C3S.tt += performance.now() - T1; }
}
function runTexture0(run: VecItem[], kWant: number, t: number, volatile: boolean, mapRest?: (x: number, y: number) => [number, number], apOver?: (Appearance | undefined)[]): Tex | null {
  const b = runBox(run);
  if (!b || typeof document === "undefined") return null;      // (no canvas in a plain node test: nothing to draw)
  let k = bucketK(kWant);
  const w0 = b.x1 - b.x0 + 2 * b.pad, h0 = b.y1 - b.y0 + 2 * b.pad;
  k = Math.min(k, 1536 / Math.max(1, w0), 1536 / Math.max(1, h0));
  if (!(k > 0)) return null;
  let anim = false;
  for (const it of run) { let a = animated.get(it); if (a === undefined) { const s = JSON.stringify(it.appearance); a = /"(paintKeys|widthKeys)":\[\s*\{/.test(s); animated.set(it, a); } anim = anim || a; }
  const vol = volatile || anim || !!apOver?.some((q) => q);
  const key = k.toFixed(3) + "#" + run.length + (anim ? "@" + t : "");
  let cache: Map<string, Tex> | undefined;
  if (!vol) { cache = TEX.get(run[0]); if (!cache) { cache = new Map(); TEX.set(run[0], cache); } const hit = cache.get(key); if (hit) return hit; }
  const W = Math.max(2, Math.ceil(w0 * k)), H = Math.max(2, Math.ceil(h0 * k)), x0 = b.x0 - b.pad, y0 = b.y0 - b.pad;
  let cv: HTMLCanvasElement;
  if (vol) { cv = SCRATCH || (SCRATCH = document.createElement("canvas")); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } else cv.getContext("2d")!.clearRect(0, 0, W, H); }
  else { cv = document.createElement("canvas"); cv.width = W; cv.height = H; }
  C3S.tex++;
  const c = cv.getContext("2d", vol ? undefined : { willReadFrequently: true })!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  const f = (x: number, y: number): [number, number] => { const q = mapRest ? mapRest(x, y) : [x, y]; return [(q[0] - x0) * k, (q[1] - y0) * k]; };
  run.forEach((it, i) => drawAppearance(c, it.paths.map((p) => mapPathFn(p, f)), apOver?.[i] || appearanceAt(it.appearance, t), { scale: k }));
  const tex: Tex = { cv, x0, y0, k };
  if (!vol) {                                   // which 1/32 blocks of the texture have any paint: empty cells of the grid are skipped
    const d = c.getImageData(0, 0, W, H).data, occ = new Uint8Array(OCC * OCC);
    for (let y = 0; y < H; y++) { const gy = Math.min(OCC - 1, ((y * OCC) / H) | 0) * OCC; for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3]) occ[gy + Math.min(OCC - 1, ((x * OCC) / W) | 0)] = 1; }
    tex.occ = occ;
    cache!.set(key, tex);
  }
  return tex;
}

// ---- the grid ----------------------------------------------------------
type S2 = (u: number, v: number) => [number, number] | null;         // source px -> comp px
const LEVELS = [1, 2, 4, 8];
function tri(ctx: CanvasRenderingContext2D, base: DOMMatrix, src: CanvasImageSource, s0: number[], s1: number[], s2: number[], d0: number[], d1: number[], d2: number[], grow: number) {
  const det = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
  if (Math.abs(det) < 1e-9) return;
  const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / det, c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / det;
  const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / det, d = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / det;
  const e = d0[0] - a * s0[0] - c * s0[1], f = d0[1] - b * s0[0] - d * s0[1];
  const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3;
  const ex = (p: number[]) => { const dx = p[0] - cx, dy = p[1] - cy, L = Math.hypot(dx, dy) || 1; return [p[0] + (dx / L) * grow, p[1] + (dy / L) * grow]; };
  const p0 = ex(d0), p1 = ex(d1), p2 = ex(d2);
  ctx.save(); ctx.setTransform(base);
  ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.closePath(); ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(src, 0, 0);
  ctx.restore();
}
const occupied = (occ: Uint8Array, a0: number, b0: number, a1: number, b1: number) => {
  const i0 = Math.max(0, Math.floor(a0 * OCC - 1e-6)), i1 = Math.min(OCC - 1, Math.ceil(a1 * OCC) - 1), j0 = Math.max(0, Math.floor(b0 * OCC - 1e-6)), j1 = Math.min(OCC - 1, Math.ceil(b1 * OCC) - 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (occ[j * OCC + i]) return true;
  return false;
};
// draw `src` (sw x sh px) through the source-px -> comp-px map S; returns the screen box and the number of cells used (0 = not drawn)
export function drawProjected(ctx: CanvasRenderingContext2D, base: DOMMatrix, src: CanvasImageSource, sw: number, sh: number, S: S2, occ?: Uint8Array): { box: [number, number, number, number] | null; n: number } {
  const T0 = performance.now(); C3S.n++; C3S.px += sw * sh;
  const bs = Math.hypot(base.a, base.b) || 1, tol = 0.3 / bs;
  let pts: ([number, number] | null)[][] | null = null, n = 1;
  for (const lv of LEVELS) {
    n = lv;
    const g: ([number, number] | null)[][] = [];
    let bad = false;
    for (let j = 0; j <= n && !bad; j++) { const row: ([number, number] | null)[] = []; for (let i = 0; i <= n; i++) { const q = S((sw * i) / n, (sh * j) / n); if (!q) { bad = true; break; } row.push(q); } g.push(row); }
    if (bad) return { box: null, n: 0 };
    pts = g;
    if (lv === LEVELS[LEVELS.length - 1]) break;
    // does one affine per cell reproduce the corner and the centre of every cell?
    let err = 0;
    for (let j = 0; j < n && err <= tol; j++) for (let i = 0; i < n && err <= tol; i++) {
      const p00 = g[j][i]!, p10 = g[j][i + 1]!, p01 = g[j + 1][i]!, p11 = g[j + 1][i + 1]!;
      err = Math.max(err, Math.hypot(p10![0] + p01![0] - p00![0] - p11![0], p10![1] + p01![1] - p00![1] - p11![1]));
      const m = S((sw * (i + 0.5)) / n, (sh * (j + 0.5)) / n);
      if (!m) return { box: null, n: 0 };
      err = Math.max(err, Math.hypot(m[0] - (p10![0] + p01![0]) / 2, m[1] - (p10![1] + p01![1]) / 2));
    }
    if (err <= tol) break;
  }
  const g = pts!;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const row of g) for (const q of row) { x0 = Math.min(x0, q![0]); y0 = Math.min(y0, q![1]); x1 = Math.max(x1, q![0]); y1 = Math.max(y1, q![1]); }
  if (n === 1) {
    const p00 = g[0][0]!, p10 = g[0][1]!, p01 = g[1][0]!;
    ctx.save(); ctx.setTransform(base); ctx.transform((p10[0] - p00[0]) / sw, (p10[1] - p00[1]) / sw, (p01[0] - p00[0]) / sh, (p01[1] - p00[1]) / sh, p00[0], p00[1]);
    ctx.drawImage(src, 0, 0); ctx.restore();
  } else {
    const grow = 0.6 / bs;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u0 = (sw * i) / n, u1 = (sw * (i + 1)) / n, v0 = (sh * j) / n, v1 = (sh * (j + 1)) / n;
      if (occ && !occupied(occ, u0 / sw, v0 / sh, u1 / sw, v1 / sh)) continue;
      const a = g[j][i]!, b = g[j][i + 1]!, c = g[j + 1][i]!, d = g[j + 1][i + 1]!;
      tri(ctx, base, src, [u0, v0], [u1, v0], [u0, v1], a, b, c, grow);
      tri(ctx, base, src, [u1, v0], [u1, v1], [u0, v1], b, d, c, grow);
    }
  }
  C3S.t += performance.now() - T0; C3S.cells += n * n;
  return { box: [x0, y0, x1, y1], n };
}

// ---- depth order -----------------------------------------------------
// far parts first. key = camera depth, biased by the list order (the old 2D order: 14N far-limb rules, drawing order) so coplanar cards keep exactly that order from the
// front and flip it from behind, and cards only change order where their depth really differs by more than `q` (a fraction of the character's height).
export function depthOrder<T>(list: T[], depth: (q: T) => number, back: (q: T) => boolean, q: number): T[] {
  const n = Math.max(1, list.length), bias = q / n;
  return list.map((v, i) => ({ v, i, key: depth(v) - (back(v) ? -1 : 1) * i * bias })).sort((a, b) => b.key - a.key || a.i - b.i).map((x) => x.v);
}
