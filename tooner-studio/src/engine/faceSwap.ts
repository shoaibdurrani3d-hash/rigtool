// A shape / path drawn with the Shape or Pen tool used as a face part (8.1): it replaces both eyes,
// both brows, one side, the mouth or the nose of a face (legacy face or face kit). It follows the part
// it replaces: size, spacing, turn and expressions (it is fitted into the part's current outline, so
// a blink squashes it, an open mouth stretches it). Optional keyed swaps switch between the original
// part and your shape over time with an effect. Removing the shape brings the original back.
import type { Project, ShapeLayer } from "./types";
import { appearanceAt } from "../vector/animate";
import { drawAppearance } from "../vector/stroke";
import { liveCorners, type VPath } from "../vector/geom";

export type SwapTarget = "eyes" | "eyeL" | "eyeR" | "brows" | "browL" | "browR" | "mouth" | "nose";
export type SwapFx = "cut" | "fade" | "pop" | "spin" | "squash" | "flip";
export interface SwapKey { t: number; on: boolean; fx: SwapFx }
export interface ShapeFeature { layer: string; part: SwapTarget; size?: number; mirror?: boolean; keyed?: boolean; swaps?: SwapKey[]; dur?: number }
export const SWAP_TARGETS: { v: SwapTarget; label: string }[] = [
  { v: "eyes", label: "Both eyes" }, { v: "brows", label: "Both eyebrows" }, { v: "mouth", label: "Mouth" }, { v: "nose", label: "Nose (face kit)" },
  { v: "eyeL", label: "Left eye only" }, { v: "eyeR", label: "Right eye only" }, { v: "browL", label: "Left brow only" }, { v: "browR", label: "Right brow only" }
];
export const SWAP_FX: { v: SwapFx; label: string }[] = [{ v: "cut", label: "Cut" }, { v: "fade", label: "Fade" }, { v: "pop", label: "Pop" }, { v: "spin", label: "Spin" }, { v: "squash", label: "Squash" }, { v: "flip", label: "Flip" }];
export const slotsOf = (p: SwapTarget): string[] => (p === "eyes" ? ["eyeL", "eyeR"] : p === "brows" ? ["browL", "browR"] : [p]);

export interface SwapLook { a: number; k: number; sy: number; sx: number; rot: number }
const SHOW: SwapLook = { a: 1, k: 1, sy: 1, sx: 1, rot: 0 }, HIDE: SwapLook = { a: 0, k: 1, sy: 1, sx: 1, rot: 0 };
const back = (u: number) => { const s = 1.9; return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2); };
// the look of the part coming in / going out, u = 0..1 through the change
function fxLook(fx: SwapFx, u: number, incoming: boolean): SwapLook {
  const v = Math.max(0, Math.min(1, u));
  if (fx === "cut") return incoming ? SHOW : HIDE;
  if (fx === "fade") return { ...SHOW, a: incoming ? v : 1 - v };
  const half = incoming ? (v < 0.5 ? 0 : (v - 0.5) * 2) : (v < 0.5 ? 1 - v * 2 : 0);   // out first, then in
  if (incoming && v < 0.5) return HIDE;
  if (!incoming && v >= 0.5) return HIDE;
  const g = incoming ? back(half) : half;
  if (fx === "pop") return { ...SHOW, k: Math.max(0, g) };
  if (fx === "spin") return { ...SHOW, k: Math.max(0, g), rot: (1 - half) * (incoming ? -180 : 180) };
  if (fx === "squash") return { ...SHOW, sy: Math.max(0, g), sx: 1 + (1 - Math.max(0, Math.min(1, g))) * 0.6 };
  return { ...SHOW, sx: Math.max(0, g) };                                      // flip: turns edge-on and back
}
// original part and shape looks at t
export function swapState(f: ShapeFeature, t: number): { orig: SwapLook; shape: SwapLook } {
  if (!f.keyed) return { orig: HIDE, shape: SHOW };
  if (!f.swaps?.length) return { orig: SHOW, shape: HIDE };
  const ks = f.swaps.slice().sort((a, b) => a.t - b.t), dur = Math.max(0.02, f.dur ?? 0.3);
  let i = -1;
  for (let j = 0; j < ks.length; j++) if (ks[j].t <= t + 1e-6) i = j;
  if (i < 0) { const on0 = !ks[0].on; return on0 ? { orig: HIDE, shape: SHOW } : { orig: SHOW, shape: HIDE }; }
  const k = ks[i], prevOn = i > 0 ? ks[i - 1].on : !k.on, u = (t - k.t) / dur;
  if (k.on === prevOn || u >= 1) return k.on ? { orig: HIDE, shape: SHOW } : { orig: SHOW, shape: HIDE };
  return k.on ? { orig: fxLook(k.fx, u, false), shape: fxLook(k.fx, u, true) } : { orig: fxLook(k.fx, u, true), shape: fxLook(k.fx, u, false) };
}
export interface FaceSwap { S: ShapeLayer; f: ShapeFeature; orig: SwapLook; shape: SwapLook }
// slot (eyeL, eyeR, browL, browR, mouth, nose) -> the shape replacing it on this face at t
export function swapsFor(p: Project, faceId: string, t: number): Record<string, FaceSwap> | null {
  let out: Record<string, FaceSwap> | null = null;
  for (const l of p.layers) {
    if (l.kind !== "shape" || !l.feature || l.feature.layer !== faceId) continue;
    const st = swapState(l.feature, t);
    for (const s of slotsOf(l.feature.part)) (out = out || {})[s] = { S: l, f: l.feature, ...st };
  }
  return out;
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
export const boxOfPaths = (ps: VPath[]): Box | null => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of ps) for (const n of q.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  return x1 >= x0 ? { x0, y0, x1, y1 } : null;
};
// apply a look around a box centre (the original part while it swaps)
export function applyLook(ctx: CanvasRenderingContext2D, b: Box, L: SwapLook) {
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  ctx.globalAlpha *= L.a;
  ctx.translate(cx, cy); ctx.rotate((L.rot * Math.PI) / 180); ctx.scale(L.k * L.sx, L.k * L.sy); ctx.translate(-cx, -cy);
}
// draw the shape where the part is: fitted to the part's rest outline, then stretched as the part
// changes (rest -> current outline). squeeze: extra vertical close (blinks on lid-style eyes)
export function drawSwapShape(ctx: CanvasRenderingContext2D, W: FaceSwap, rest: Box, cur: Box, mirror: boolean, t: number, squeeze = 0) {
  const sb = boxOfPaths(W.S.paths);
  if (!sb || W.shape.a <= 0.001) return;
  const sw = Math.max(1, sb.x1 - sb.x0), sh = Math.max(1, sb.y1 - sb.y0);
  const rw = Math.max(2, rest.x1 - rest.x0), rh = Math.max(2, rest.y1 - rest.y0);
  const k = (rh < rw * 0.3 ? rw / sw : Math.min(rw / sw, rh / sh)) * (W.f.size ?? 1);
  const ex = Math.max(0, Math.min(3, (cur.x1 - cur.x0) / rw)), ey = rh < 4 ? 1 : Math.max(0, Math.min(3, (cur.y1 - cur.y0) / rh)) * (1 - Math.max(0, Math.min(1, squeeze)));
  const cx = (cur.x0 + cur.x1) / 2, cy = (cur.y0 + cur.y1) / 2;
  ctx.save();
  applyLook(ctx, cur, W.shape);
  ctx.translate(cx, cy); ctx.scale(k * ex * (mirror ? -1 : 1), k * Math.max(0.02, ey)); ctx.translate(-(sb.x0 + sb.x1) / 2, -(sb.y0 + sb.y1) / 2);
  drawAppearance(ctx, W.S.paths.map(liveCorners), appearanceAt(W.S.appearance, t), { scale: 1 });
  ctx.restore();
}
