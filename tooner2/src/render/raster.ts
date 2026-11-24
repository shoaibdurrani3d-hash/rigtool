// Rasterising shapes at a given pixel scale, in BATCHES: one canvas + one ImageBitmap + one GPU upload per batch (not per shape).
// Runs inside the raster workers (OffscreenCanvas); the same code runs on the main thread for small urgent jobs (an edited shape: no flicker).
import { geomBox, paintGlow, paintShape, strokePad } from "../core/geom";
import type { Geom, Paint, Stroke } from "../core/types";

// glow: a blurred silhouette sprite (size in the shape's local units)
export interface RasterJob { key: string; geom: Geom; fill: Paint | null; stroke: Stroke | null; k: number; glow?: { color: string; size: number }; blur?: number }
export interface RasterItem { key: string; x0: number; y0: number; w: number; h: number; px: number; py: number; pw: number; ph: number }      // local box (units) + its place in the batch bitmap (px)
export interface BatchResult { bmp: ImageBitmap | null; W: number; H: number; items: RasterItem[]; empty: string[] }
export const MAX_PX = 2040, SHEET = 2048, GAP = 2;

export function measure(job: RasterJob) {
  const b = geomBox(job.geom), pad = (job.glow ? job.glow.size * 2.2 : 0) + (job.blur ? job.blur * 2.2 : 0) + strokePad(job.stroke) + 1 / job.k;
  const x0 = b.x0 - pad, y0 = b.y0 - pad, w = b.x1 - b.x0 + 2 * pad, h = b.y1 - b.y0 + 2 * pad;
  const k = Math.min(job.k, MAX_PX / Math.max(1e-6, w), MAX_PX / Math.max(1e-6, h));
  return { x0, y0, w, h, k, pw: Math.max(1, Math.ceil(w * k)), ph: Math.max(1, Math.ceil(h * k)), ok: w > 0 && h > 0 && Number.isFinite(w + h) };
}

// rasterise as many jobs as fit on one sheet (shelf packing); returns the result and how many jobs were used
export function rasterBatch(jobs: RasterJob[]): { res: BatchResult; used: number } {
  const items: (RasterItem & { job: RasterJob; k: number })[] = [], empty: string[] = [];
  let x = 0, y = 0, rowH = 0, W = 0, used = 0;
  for (const job of jobs) {
    const m = measure(job);
    if (!m.ok) { empty.push(job.key); used++; continue; }
    if (x + m.pw > SHEET - 4) { x = 0; y += rowH + GAP; rowH = 0; }      // - 4: the atlas adds a gutter around a batch, it must still fit one page
    if (y + m.ph > SHEET - 4) break;
    items.push({ key: job.key, x0: m.x0, y0: m.y0, w: m.pw / m.k, h: m.ph / m.k, px: x, py: y, pw: m.pw, ph: m.ph, job, k: m.k });
    x += m.pw + GAP; rowH = Math.max(rowH, m.ph); W = Math.max(W, x); used++;
  }
  const H = y + rowH;
  if (!items.length) return { res: { bmp: null, W: 0, H: 0, items: [], empty }, used };
  const cv = new OffscreenCanvas(Math.max(1, W), Math.max(1, H)), ctx = cv.getContext("2d")!;
  for (const it of items) {
    ctx.save();
    ctx.beginPath(); ctx.rect(it.px, it.py, it.pw, it.ph); ctx.clip();      // nothing (blur, strokes) spills into a neighbour
    // the bitmap covers exactly pw/k x ph/k local units (ceil rounding): w / h report that so texels map 1:1
    ctx.setTransform(it.k, 0, 0, it.k, it.px - it.x0 * it.k, it.py - it.y0 * it.k);
    if (it.job.glow) paintGlow(ctx, it.job.geom, it.job.glow.color, it.job.glow.size * it.k);
    else paintShape(ctx, it.job.geom, it.job.fill, it.job.stroke, (it.job.blur ?? 0) * it.k);
    ctx.restore();
  }
  return { res: { bmp: cv.transferToImageBitmap(), W, H, items: items.map(({ job: _j, k: _k, ...r }) => r), empty }, used };
}
