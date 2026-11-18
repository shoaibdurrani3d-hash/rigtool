// High-quality frames for export, like Blender's render settings:
//  - anti-aliasing (supersampling): draw the frame S times larger, then shrink it with a good filter: smooth edges, no shimmer on thin lines;
//  - motion blur: draw k moments spread across the shutter and average them: fast things smear the way a camera sees them.
import { renderFrame } from "./render";
import type { Project } from "./types";

export interface HQ { width: number; height: number; fps: number; transparent: boolean; aa?: number; motionBlur?: number; shutter?: number }

// the k moments inside one frame's shutter, centred on t (shutter 0.5 = a 180 degree shutter, Blender's default)
export function shutterTimes(t: number, fps: number, k: number, shutter = 0.5): number[] {
  if (k <= 1) return [t];
  const out: number[] = [];
  for (let i = 0; i < k; i++) out.push(t + ((i + 0.5) / k - 0.5) * (shutter / fps));
  return out;
}

// running sum of premultiplied RGBA (so transparent edges average correctly), and the average back to straight RGBA
export function accumulate(acc: Float32Array, data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) { const a = data[i + 3] / 255; acc[i] += data[i] * a; acc[i + 1] += data[i + 1] * a; acc[i + 2] += data[i + 2] * a; acc[i + 3] += a; }
}
export function resolve(acc: Float32Array, k: number, out: Uint8ClampedArray) {
  for (let i = 0; i < acc.length; i += 4) {
    const a = acc[i + 3];
    if (a <= 1e-6) { out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0; continue; }
    out[i] = acc[i] / a; out[i + 1] = acc[i + 1] / a; out[i + 2] = acc[i + 2] / a; out[i + 3] = (a / k) * 255;
  }
}

let bigCv: HTMLCanvasElement | null = null, smallCv: HTMLCanvasElement | null = null;
const canvas = (w: number, h: number, cache: HTMLCanvasElement | null) => { const c = cache || document.createElement("canvas"); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c; };

// one finished frame of `p` at time t, drawn into `out` (already width x height)
export function renderHQFrame(out: HTMLCanvasElement, p: Project, t: number, o: HQ) {
  const W = o.width, H = o.height, S = Math.max(1, Math.min(4, Math.round(o.aa || 1))), k = Math.max(1, Math.round(o.motionBlur || 1));
  const octx = out.getContext("2d")!;
  if (S === 1 && k === 1) { octx.setTransform(W / p.width, 0, 0, H / p.height, 0, 0); renderFrame(octx, p, t, { transparent: o.transparent }); return; }
  bigCv = canvas(W * S, H * S, bigCv);
  const big = bigCv.getContext("2d")!;
  const draw = (tt: number) => { big.setTransform(1, 0, 0, 1, 0, 0); big.clearRect(0, 0, bigCv!.width, bigCv!.height); big.setTransform((W * S) / p.width, 0, 0, (H * S) / p.height, 0, 0); renderFrame(big, p, tt, { transparent: o.transparent }); };
  const shrinkInto = (dst: CanvasRenderingContext2D) => { dst.setTransform(1, 0, 0, 1, 0, 0); dst.clearRect(0, 0, W, H); dst.imageSmoothingEnabled = true; dst.imageSmoothingQuality = "high"; dst.drawImage(bigCv!, 0, 0, W, H); };
  if (k === 1) { draw(t); shrinkInto(octx); return; }
  smallCv = canvas(W, H, smallCv);
  const sctx = smallCv.getContext("2d", { willReadFrequently: true })!, acc = new Float32Array(W * H * 4);
  for (const tt of shutterTimes(t, o.fps, k, o.shutter ?? 0.5)) { draw(tt); shrinkInto(sctx); accumulate(acc, sctx.getImageData(0, 0, W, H).data); }
  const img = octx.createImageData(W, H); resolve(acc, k, img.data);
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.putImageData(img, 0, 0);
}
