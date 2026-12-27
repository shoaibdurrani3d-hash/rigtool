// Rasterising shapes at a given pixel scale, in BATCHES: one canvas + one ImageBitmap + one GPU upload per batch (not per shape).
// Runs inside the raster workers (OffscreenCanvas); the same code runs on the main thread for small urgent jobs (an edited shape: no flicker).
import { geomBox, paintGlow, paintShape, strokePad } from "../core/geom";
import type { Geom, Paint, Stroke } from "../core/types";
import type { Aff } from "../core/geom";
import { paintBrushStroke } from "../core/brushEngine";

// glow: a blurred silhouette sprite (size in the shape's local units)
// mask (phase 4): other shapes (in this shape's local space via rel) cut it - alpha or brightness, or inverted; bump: a height map (noise,
// a texture fill or other shapes' brightness) shades its surface from a light angle
export interface MaskItem { geom: Geom; fill: Paint | null; rel: Aff; blur?: number; clip?: { x: number; y: number; r: number; soft?: number }; alpha?: number; grow?: number; shrink?: number }      // blur = feather (local units): soft inner shade; clip = only inside this circle (item units: merged outlines at joints; soft = where the fade to the rim starts, 0..1 of r); alpha = how strongly the items count; shrink = this much smaller (a part hidden inside another stays solid over that one's smoothed edge: no background seam); grow = the items made this much bigger (a layer under another one is cut a little wider, so the smoothed edge of the cut never shows it through the layer above)
export interface RasterMask { items: MaskItem[]; mode: "alpha" | "luma"; invert: boolean; also?: MaskItem[] }      // also = kept only inside these too (a shape with a mask of its own in a masked group)
export interface RasterBump { src: "noise" | "texture" | "shapes"; scale: number; strength: number; angle: number; tex?: Paint; items?: MaskItem[] }
export interface RasterJob { key: string; geom: Geom; fill: Paint | null; stroke: Stroke | null; k: number; glow?: { color: string; size: number }; blur?: number; mask?: RasterMask; bump?: RasterBump; crop?: { x0: number; y0: number; x1: number; y1: number } }      // crop = only this part (local units): a huge shape, mostly off screen      // surf = draw the shape's surface map instead (round 9a)
export interface RasterItem { key: string; x0: number; y0: number; w: number; h: number; px: number; py: number; pw: number; ph: number }      // local box (units) + its place in the batch bitmap (px)
export interface BatchResult { bmp: ImageBitmap | null; W: number; H: number; items: RasterItem[]; empty: string[] }
export const MAX_PX = 2040, SHEET = 2048, GAP = 2;

export function measure(job: RasterJob) {
  const g = geomBox(job.geom), cr = job.crop, b = cr ? { x0: Math.max(g.x0, cr.x0), y0: Math.max(g.y0, cr.y0), x1: Math.min(g.x1, cr.x1), y1: Math.min(g.y1, cr.y1) } : g, pad = (job.glow ? job.glow.size * 2.2 : 0) + (job.blur ? job.blur * 2.2 : 0) + strokePad(job.stroke) + 1 / job.k;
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
    const br = !it.job.glow && it.job.stroke?.brush ? it.job.stroke : null;
    if (it.job.glow) paintGlow(ctx, it.job.geom, it.job.glow.color, it.job.glow.size * it.k);
    else paintShape(ctx, it.job.geom, it.job.fill, br ? null : it.job.stroke, (it.job.blur ?? 0) * it.k);
    ctx.restore();
    if (br) {      // BR1: a brush stroke - its dabs stamped into their own layer (flow builds up inside it), then onto the sheet
      const L = new OffscreenCanvas(it.pw, it.ph), lx = L.getContext("2d")!;
      lx.setTransform(it.k, 0, 0, it.k, -it.x0 * it.k, -it.y0 * it.k); paintBrushStroke(lx, it.job.geom, br, it.k);
      ctx.drawImage(L, it.px, it.py);
    }
    if (it.job.bump && !it.job.glow) applyBump(ctx, it, it.job.bump);
    if (it.job.mask && !it.job.glow) applyMask(ctx, it, it.job.mask);
  }
  return { res: { bmp: cv.transferToImageBitmap(), W, H, items: items.map(({ job: _j, k: _k, ...r }) => r), empty }, used };
}

// ---- masks + bump (phase 4) ----
type It = RasterItem & { k: number };
// the mask / height shapes drawn into a canvas the size of the item, in the item's local units
function itemsCanvas(it: It, items: MaskItem[], white: boolean): OffscreenCanvas {
  const c = new OffscreenCanvas(it.pw, it.ph), x = c.getContext("2d")!;
  const paint = (q: OffscreenCanvasRenderingContext2D, m: MaskItem) => {
    q.setTransform(it.k, 0, 0, it.k, -it.x0 * it.k, -it.y0 * it.k); q.transform(m.rel[0], m.rel[1], m.rel[2], m.rel[3], m.rel[4], m.rel[5]);
    q.filter = m.blur ? `blur(${(m.blur * it.k).toFixed(2)}px)` : "none";
    paintShape(q, m.geom, white && m.fill?.type !== "texture" ? { type: "solid", color: "#ffffff" } : m.fill ?? { type: "solid", color: "#ffffff" }, m.grow && m.grow > 0 ? { color: "#ffffff", width: m.grow * 2 } : null);      // a picture cuts by its own alpha (CTA: a PSD face masks the features), not its box
    if (m.shrink && m.shrink > 0) { q.save(); q.globalCompositeOperation = "destination-out"; q.filter = "none"; paintShape(q, m.geom, null, { color: "#000000", width: m.shrink * 2 }); q.restore(); }
    q.filter = "none";
  };
  const groups = new Map<string, MaskItem[]>();
  const faded = new Map<number, MaskItem[]>();
  for (const m of items) { if (m.clip && m.grow) m.clip = { ...m.clip, r: m.clip.r + m.grow }; if (!m.clip && m.alpha !== undefined && m.alpha < 1) { const g = faded.get(m.alpha) ?? []; g.push(m); faded.set(m.alpha, g); continue; } if (!m.clip) { paint(x, m); continue; } const k = `${m.clip.x},${m.clip.y},${m.clip.r},${m.clip.soft ?? 1}`; const g = groups.get(k) ?? []; g.push(m); groups.set(k, g); }
  // items limited to a circle (merged outlines at joints): drawn together, then kept only inside the circle - full near the middle and
  // fading out towards the rim when soft < 1, so a line comes back gradually away from the joint (no hard cut that jumps as it moves)
  for (const g of groups.values()) {
    const cl = g[0].clip!, t = new OffscreenCanvas(it.pw, it.ph), q = t.getContext("2d")!; for (const m of g) paint(q, m);
    q.setTransform(it.k, 0, 0, it.k, -it.x0 * it.k, -it.y0 * it.k); q.globalCompositeOperation = "destination-in";
    const r = Math.max(1e-3, cl.r), soft = Math.max(0, Math.min(1, cl.soft ?? 1));
    if (soft < 1) { const gr = q.createRadialGradient(cl.x, cl.y, r * soft, cl.x, cl.y, r); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); q.fillStyle = gr; }
    else q.fillStyle = "#ffffff";
    q.beginPath(); q.arc(cl.x, cl.y, r, 0, Math.PI * 2); q.fill();
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(t, 0, 0);
  }
  // items that count only partly (an arm fading behind the body): drawn together at full, then laid on at that strength (overlaps stay even)
  for (const [al, g] of faded) { const t = new OffscreenCanvas(it.pw, it.ph), q = t.getContext("2d")!; for (const m of g) paint(q, m); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = Math.max(0, al); x.drawImage(t, 0, 0); x.globalAlpha = 1; }
  return c;
}
function applyMask(ctx: OffscreenCanvasRenderingContext2D, it: It, M: RasterMask) {
  const c = itemsCanvas(it, M.items, M.mode === "alpha");
  if (M.mode === "luma") {      // brightness -> coverage
    const x = c.getContext("2d")!, d = x.getImageData(0, 0, it.pw, it.ph), a = d.data;
    for (let i = 0; i < a.length; i += 4) { const l = (0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]) / 255; a[i + 3] = Math.round(a[i + 3] * l); }
    x.putImageData(d, 0, 0);
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); ctx.rect(it.px, it.py, it.pw, it.ph); ctx.clip();
  ctx.globalCompositeOperation = M.invert ? "destination-out" : "destination-in"; ctx.drawImage(c, it.px, it.py);
  if (M.also?.length) { ctx.globalCompositeOperation = "destination-in"; ctx.drawImage(itemsCanvas(it, M.also, true), it.px, it.py); }
  ctx.restore();
}
const hash2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash2(i, j) * (1 - u) + hash2(i + 1, j) * u) * (1 - v) + (hash2(i, j + 1) * (1 - u) + hash2(i + 1, j + 1) * u) * v; };
function applyBump(ctx: OffscreenCanvasRenderingContext2D, it: It, B: RasterBump) {
  const W = it.pw, H = it.ph; if (W < 3 || H < 3 || W * H > 1_600_000) return;
  const h = new Float32Array(W * H);
  if (B.src === "noise") {
    const sc = Math.max(0.5, B.scale);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const lx = (it.x0 + x / it.k) / sc, ly = (it.y0 + y / it.k) / sc; h[y * W + x] = vnoise(lx, ly) * 0.6 + vnoise(lx * 2.3 + 5, ly * 2.3 + 9) * 0.3 + vnoise(lx * 5.1, ly * 5.1) * 0.1; }
  } else {
    let c: OffscreenCanvas;
    if (B.src === "texture" && B.tex) { c = new OffscreenCanvas(W, H); const x = c.getContext("2d")!; x.setTransform(it.k, 0, 0, it.k, -it.x0 * it.k, -it.y0 * it.k); paintShape(x, { type: "rect", w: it.w * 2, h: it.h * 2 }, B.tex, null); }
    else c = itemsCanvas(it, B.items ?? [], false);
    const a = c.getContext("2d")!.getImageData(0, 0, W, H).data;
    for (let i = 0, p = 0; i < a.length; i += 4, p++) h[p] = ((0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]) / 255) * (a[i + 3] / 255);
  }
  const img = ctx.getImageData(it.px, it.py, W, H), d = img.data, an = (B.angle * Math.PI) / 180, lx = Math.cos(an), ly = Math.sin(an), k = B.strength * (B.src === "noise" ? Math.max(1, B.scale * it.k) * 0.35 : 2.2);      // noise: slopes per pixel are tiny at big scales
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x, o = p * 4; if (!d[o + 3]) continue;
    const nx = h[p - 1] - h[p + 1], ny = h[p - W] - h[p + W], sh = (nx * lx + ny * ly) * k * 255;      // light comes FROM the angle: slopes facing it brighten
    d[o] = Math.max(0, Math.min(255, d[o] + sh)); d[o + 1] = Math.max(0, Math.min(255, d[o + 1] + sh)); d[o + 2] = Math.max(0, Math.min(255, d[o + 2] + sh));
  }
  ctx.putImageData(img, it.px, it.py);
}
