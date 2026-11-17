// Small image helpers for the AI steps (pure, no DOM): resizing and turning pictures into model tensors.
import type { Pix } from "./cutout";

// bilinear resize of any number of interleaved channels
export function resizeChannels(src: ArrayLike<number>, w: number, h: number, ch: number, nw: number, nh: number): Float32Array {
  const out = new Float32Array(nw * nh * ch);
  const sx = w / nw, sy = h / nh;
  for (let y = 0; y < nh; y++) {
    const fy = Math.max(0, Math.min(h - 1, (y + 0.5) * sy - 0.5)), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < nw; x++) {
      const fx = Math.max(0, Math.min(w - 1, (x + 0.5) * sx - 0.5)), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < ch; c++) {
        const a = src[(y0 * w + x0) * ch + c] * (1 - tx) + src[(y0 * w + x1) * ch + c] * tx;
        const b = src[(y1 * w + x0) * ch + c] * (1 - tx) + src[(y1 * w + x1) * ch + c] * tx;
        out[(y * nw + x) * ch + c] = a * (1 - ty) + b * ty;
      }
    }
  }
  return out;
}

export function resizePix(p: Pix, nw: number, nh: number): Pix {
  const f = resizeChannels(p.data, p.width, p.height, 4, nw, nh), d = new Uint8ClampedArray(f.length);
  for (let i = 0; i < f.length; i++) d[i] = f[i];
  return { data: d, width: nw, height: nh };
}

// RGBA picture -> float32 [1,3,h,w], (value/255 - mean) / std per channel
export function toCHW(p: Pix, mean: [number, number, number] = [0, 0, 0], std: [number, number, number] = [1, 1, 1]): Float32Array {
  const n = p.width * p.height, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (p.data[i * 4 + c] / 255 - mean[c]) / std[c];
  return out;
}

// copy a square-ish window out of a picture (clamped to it)
export function cropPix(p: Pix, x: number, y: number, cw: number, ch: number): Pix {
  const d = new Uint8ClampedArray(cw * ch * 4);
  for (let j = 0; j < ch; j++) { const sy = y + j; if (sy < 0 || sy >= p.height) continue; for (let i = 0; i < cw; i++) { const sx = x + i; if (sx < 0 || sx >= p.width) continue; const s = (sy * p.width + sx) * 4, o = (j * cw + i) * 4; d[o] = p.data[s]; d[o + 1] = p.data[s + 1]; d[o + 2] = p.data[s + 2]; d[o + 3] = p.data[s + 3]; } }
  return { data: d, width: cw, height: ch };
}
