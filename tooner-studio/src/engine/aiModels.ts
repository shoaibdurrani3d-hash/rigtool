// 14C stage 2: talking to the offline models (via the desktop bridge), and the two model steps built on it.
import type { AiBridge, AiModelName, AiTensor } from "../ui/bridge";
import type { Pix } from "./cutout";
import { cropPix, resizeChannels, resizePix, toCHW } from "./imageops";

export type Runner = (name: AiModelName, feeds: Record<string, AiTensor>) => Promise<{ outputs: Record<string, { type: string; dims: number[]; data: ArrayBuffer }>; provider: string }>;
export interface ModelIO { inputNames: string[]; outputNames: string[] }

// the bridge answers { ok, value | error }; models want plain promises
export function runnerFrom(ai: AiBridge): { run: Runner; info: (n: AiModelName) => Promise<ModelIO> } {
  return {
    run: async (name, feeds) => { const r = await ai.run(name, feeds); if (!r.ok) throw new Error(r.error); return r.value; },
    info: async (name) => { const r = await ai.info(name); if (!r.ok) throw new Error(r.error); return r.value; }
  };
}

// ---- depth (Depth Anything V2): near = 1, far = 0, same size as the picture
const IMAGENET_MEAN: [number, number, number] = [0.485, 0.456, 0.406], IMAGENET_STD: [number, number, number] = [0.229, 0.224, 0.225];
export function depthInputSize(w: number, h: number, longSide = 770): [number, number] {
  const k = longSide / Math.max(w, h), m = (v: number) => Math.max(14, Math.round((v * k) / 14) * 14);        // the model wants multiples of 14
  return [m(w), m(h)];
}
export function normalizeDepth(d: Float32Array): Float32Array {
  const s = Float32Array.from(d).sort(), lo = s[Math.floor(s.length * 0.02)], hi = s[Math.min(s.length - 1, Math.floor(s.length * 0.98))], span = hi - lo || 1;
  const out = new Float32Array(d.length);
  for (let i = 0; i < d.length; i++) out[i] = Math.max(0, Math.min(1, (d[i] - lo) / span));
  return out;
}
export async function estimateDepth(src: Pix, run: Runner, io: ModelIO, longSide = 770): Promise<Float32Array> {
  const [tw, th] = depthInputSize(src.width, src.height, longSide), small = resizePix(src, tw, th);
  const r = await run("depth", { [io.inputNames[0] || "pixel_values"]: { type: "float32", dims: [1, 3, th, tw], data: toCHW(small, IMAGENET_MEAN, IMAGENET_STD) } });
  const o = r.outputs[io.outputNames[0]] || Object.values(r.outputs)[0];
  if (!o) throw new Error("the depth model returned nothing");
  const dh = o.dims[o.dims.length - 2], dw = o.dims[o.dims.length - 1], f = new Float32Array(o.data);
  if (f.length !== dh * dw) throw new Error("unexpected depth output shape " + o.dims.join("x"));
  return normalizeDepth(resizeChannels(f, dw, dh, 1, src.width, src.height));
}

// ---- inpainting (LaMa): fills holes using a square window around each hole, run at 512 x 512
export const LAMA = 512;
export function holeComponents(hole: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h), comps: { x0: number; y0: number; x1: number; y1: number; area: number; pix: number[] }[] = [];
  for (let s = 0; s < hole.length; s++) {
    if (!hole[s] || seen[s]) continue;
    const q = [s]; seen[s] = 1; const c = { x0: w, y0: h, x1: 0, y1: 0, area: 0, pix: [] as number[] };
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi], x = i % w, y = (i - x) / w;
      c.pix.push(i); c.area++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (hole[j] && !seen[j]) { seen[j] = 1; q.push(j); } }
    }
    comps.push(c);
  }
  return comps.sort((a, b) => b.area - a.area);
}
// the square window to show the model for a hole: the hole plus context around it, kept inside the picture
export function inpaintWindow(c: { x0: number; y0: number; x1: number; y1: number }, w: number, h: number) {
  const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, margin = Math.max(48, Math.round(Math.max(bw, bh) * 0.4));
  const side = Math.max(bw, bh) + margin * 2;
  if (side > Math.min(w, h)) return Math.max(bw, bh) > Math.min(w, h) ? null : { x: Math.max(0, Math.min(w - Math.min(w, h), Math.round((c.x0 + c.x1) / 2 - Math.min(w, h) / 2))), y: Math.max(0, Math.min(h - Math.min(w, h), Math.round((c.y0 + c.y1) / 2 - Math.min(w, h) / 2))), side: Math.min(w, h) };
  return { x: Math.max(0, Math.min(w - side, Math.round((c.x0 + c.x1) / 2 - side / 2))), y: Math.max(0, Math.min(h - side, Math.round((c.y0 + c.y1) / 2 - side / 2))), side };
}
export async function inpaintAi(src: Pix, hole: Uint8Array, run: Runner, io: ModelIO, opts: { maxHoles?: number; onProgress?: (done: number, total: number) => void } = {}): Promise<{ pix: Pix; missed: Uint8Array }> {
  const { width: w, height: h } = src, out = new Uint8ClampedArray(src.data), missed = new Uint8Array(w * h);
  const comps = holeComponents(hole, w, h), todo = comps.slice(0, opts.maxHoles ?? 12);
  for (const c of comps.slice(todo.length)) for (const i of c.pix) missed[i] = 1;      // the long tail of specks: left to the plain fill
  let done = 0;
  for (const c of todo) {
    const win = inpaintWindow(c, w, h);
    if (!win) { for (const i of c.pix) missed[i] = 1; continue; }
    const cur: Pix = { data: out, width: w, height: h }, crop = cropPix(cur, win.x, win.y, win.side, win.side);
    const img = toCHW(win.side === LAMA ? crop : resizePix(crop, LAMA, LAMA)), mask = new Float32Array(LAMA * LAMA), mk = new Float32Array(win.side * win.side);
    for (const i of c.pix) { const x = i % w - win.x, y = Math.floor(i / w) - win.y; if (x >= 0 && y >= 0 && x < win.side && y < win.side) mk[y * win.side + x] = 1; }
    const mm = win.side === LAMA ? mk : resizeChannels(mk, win.side, win.side, 1, LAMA, LAMA);
    for (let i = 0; i < mask.length; i++) mask[i] = mm[i] > 0.1 ? 1 : 0;           // slightly generous: the model must see the whole hole
    const r = await run("inpaint", { [io.inputNames[0] || "image"]: { type: "float32", dims: [1, 3, LAMA, LAMA], data: img }, [io.inputNames[1] || "mask"]: { type: "float32", dims: [1, 1, LAMA, LAMA], data: mask } });
    const o = r.outputs[io.outputNames[0]] || Object.values(r.outputs)[0];
    if (!o) throw new Error("the inpainting model returned nothing");
    const f = new Float32Array(o.data); let mx = 0; for (let i = 0; i < f.length; i += 97) mx = Math.max(mx, f[i]);
    const scale = mx > 2 ? 1 : 255;                                                  // some exports give 0..255, others 0..1
    const plane = LAMA * LAMA, inter = new Float32Array(plane * 3);
    for (let i = 0; i < plane; i++) for (let k = 0; k < 3; k++) inter[i * 3 + k] = f[k * plane + i] * scale;
    const back = win.side === LAMA ? inter : resizeChannels(inter, LAMA, LAMA, 3, win.side, win.side);
    for (const i of c.pix) {
      const x = i % w - win.x, y = Math.floor(i / w) - win.y; if (x < 0 || y < 0 || x >= win.side || y >= win.side) continue;
      const o4 = i * 4, b = (y * win.side + x) * 3;
      out[o4] = Math.max(0, Math.min(255, back[b])); out[o4 + 1] = Math.max(0, Math.min(255, back[b + 1])); out[o4 + 2] = Math.max(0, Math.min(255, back[b + 2])); out[o4 + 3] = 255;
    }
    opts.onProgress?.(++done, todo.length);
  }
  return { pix: { data: out, width: w, height: h }, missed };
}

// "AI fill" for the cut-out dialog and auto split: the model for the big holes, the plain stretch fill for specks it skipped
import { fillStretch } from "./cutout";
export function aiFiller(run: Runner, io: ModelIO, onProgress?: (done: number, total: number) => void) {
  return async (img: Pix, hole: Uint8Array): Promise<Pix> => {
    const r = await inpaintAi(img, hole, run, io, { onProgress });
    let any = false; for (let i = 0; i < r.missed.length; i++) if (r.missed[i]) { any = true; break; }
    return any ? fillStretch(r.pix, r.missed, "x") : r.pix;
  };
}
