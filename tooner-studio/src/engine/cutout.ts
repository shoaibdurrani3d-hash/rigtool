// Phase 14C (manual cut-out): split one painted picture into layers. Pure pixel work on RGBA buffers, no DOM:
// the selection is a mask (0 / 255 per pixel); the cut piece keeps the picture's size (so it lines up exactly,
// and cover-fitted backgrounds stay cover-fitted); the hole it leaves is filled from what surrounds it.
export interface Pix { data: Uint8ClampedArray; width: number; height: number }

// mask from the alpha channel of a canvas the selection was drawn on
export function maskFromAlpha(p: Pix, threshold = 64): Uint8Array {
  const m = new Uint8Array(p.width * p.height);
  for (let i = 0; i < m.length; i++) m[i] = p.data[i * 4 + 3] >= threshold ? 255 : 0;
  return m;
}

export function maskArea(m: Uint8Array): number { let n = 0; for (let i = 0; i < m.length; i++) if (m[i]) n++; return n; }

// grow (px > 0) or shrink (px < 0) the selection by whole pixels (square structuring element, two cheap passes)
export function growMask(m: Uint8Array, w: number, h: number, px: number): Uint8Array {
  const r = Math.round(Math.abs(px));
  if (!r) return m.slice();
  const grow = px > 0, hit = grow ? 255 : 0, base = grow ? 0 : 255;
  const pass = (src: Uint8Array, horiz: boolean) => {
    const out = new Uint8Array(src.length), len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w, lstep = horiz ? w : 1;
    for (let l = 0; l < lines; l++) {
      const o = l * lstep;
      let last = -1e9;          // distance bookkeeping: nearest `hit` pixel to the left, then to the right
      const left = new Int32Array(len);
      for (let i = 0; i < len; i++) { if (src[o + i * step] === hit) last = i; left[i] = last; }
      let next = 1e9;
      for (let i = len - 1; i >= 0; i--) {
        if (src[o + i * step] === hit) next = i;
        out[o + i * step] = (i - left[i] <= r || next - i <= r) ? hit : base;
      }
    }
    return out;
  };
  return pass(pass(m, true), false);
}

// soft edge: the mask as 0..255 alpha, blurred by a box of radius r (two passes ≈ a smooth falloff)
export function featherMask(m: Uint8Array, w: number, h: number, r: number): Uint8ClampedArray {
  r = Math.round(r);
  let a = Float32Array.from(m);
  if (r < 1) return Uint8ClampedArray.from(a);
  const blur = (src: Float32Array, horiz: boolean) => {
    const out = new Float32Array(src.length), len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w, lstep = horiz ? w : 1, win = 2 * r + 1;
    for (let l = 0; l < lines; l++) {
      const o = l * lstep;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[o + Math.min(len - 1, Math.max(0, i)) * step];
      for (let i = 0; i < len; i++) {
        out[o + i * step] = sum / win;
        sum += src[o + Math.min(len - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step];
      }
    }
    return out;
  };
  a = blur(blur(a, true), false); a = blur(blur(a, true), false);
  return Uint8ClampedArray.from(a);
}

// the cut piece: the picture's pixels, alpha = (soft) selection x the picture's own alpha
export function extractCut(src: Pix, alpha: Uint8ClampedArray): Pix {
  const out = new Uint8ClampedArray(src.data.length);
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i];
    if (!a) continue;
    out[i * 4] = src.data[i * 4]; out[i * 4 + 1] = src.data[i * 4 + 1]; out[i * 4 + 2] = src.data[i * 4 + 2];
    out[i * 4 + 3] = Math.round((a * src.data[i * 4 + 3]) / 255);
  }
  return { data: out, width: src.width, height: src.height };
}

// fill the hole from its surroundings, smoothly: "push-pull" (shrink the picture with only the known pixels counting,
// then grow it back and use the grown colours where the hole is), then a few relaxation passes so it melts together.
// A sky gradient continues through the hole; the layer in front hides the join. `relax` = smoothing passes.
export function fillHole(src: Pix, hole: Uint8Array, relax = 8): Pix {
  const { width: w, height: h } = src, out = new Uint8ClampedArray(src.data);
  let nHole = 0;
  for (let i = 0; i < hole.length; i++) if (hole[i]) nHole++;
  if (nHole === 0 || nHole === hole.length) return { data: out, width: w, height: h };
  interface Lv { w: number; h: number; c: Float32Array; k: Float32Array }       // colour (rgba) and confidence 0..1 per pixel
  const L0: Lv = { w, h, c: Float32Array.from(src.data), k: new Float32Array(w * h) };
  for (let i = 0; i < L0.k.length; i++) L0.k[i] = hole[i] ? 0 : 1;
  const levels: Lv[] = [L0];
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const f = levels[levels.length - 1], nw = Math.ceil(f.w / 2), nh = Math.ceil(f.h / 2);
    const c = new Float32Array(nw * nh * 4), k = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let sw = 0, n = 0, r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const xx = x * 2 + dx, yy = y * 2 + dy; if (xx >= f.w || yy >= f.h) continue;
        const j = yy * f.w + xx, kk = f.k[j]; n++; sw += kk;
        r += f.c[j * 4] * kk; g += f.c[j * 4 + 1] * kk; b += f.c[j * 4 + 2] * kk; a += f.c[j * 4 + 3] * kk;
      }
      const o = y * nw + x; k[o] = sw / n;
      if (sw > 0) { c[o * 4] = r / sw; c[o * 4 + 1] = g / sw; c[o * 4 + 2] = b / sw; c[o * 4 + 3] = a / sw; }
    }
    levels.push({ w: nw, h: nh, c, k });
  }
  for (let li = levels.length - 2; li >= 0; li--) {                                // pull: coarse colours fill what the finer level lacks
    const f = levels[li], q = levels[li + 1];
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x, kk = f.k[i]; if (kk >= 1) continue;
      const fx = Math.max(0, Math.min(q.w - 1, (x + 0.5) / 2 - 0.5)), fy = Math.max(0, Math.min(q.h - 1, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(q.w - 1, x0 + 1), y1 = Math.min(q.h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      for (let ch = 0; ch < 4; ch++) {
        const up = (q.c[(y0 * q.w + x0) * 4 + ch] * (1 - tx) + q.c[(y0 * q.w + x1) * 4 + ch] * tx) * (1 - ty) + (q.c[(y1 * q.w + x0) * 4 + ch] * (1 - tx) + q.c[(y1 * q.w + x1) * 4 + ch] * tx) * ty;
        f.c[i * 4 + ch] = f.c[i * 4 + ch] * kk + up * (1 - kk);
      }
    }
  }
  const c = L0.c, idx: number[] = [];
  for (let i = 0; i < hole.length; i++) if (hole[i]) idx.push(i);
  for (let pass = 0; pass < relax; pass++) {                                       // relax: each hole pixel -> the average of its 4 neighbours
    for (const i of idx) {
      const x = i % w, y = (i - x) / w;
      for (let ch = 0; ch < 4; ch++) {
        let sum = 0, n = 0;
        if (x > 0) { sum += c[(i - 1) * 4 + ch]; n++; } if (x < w - 1) { sum += c[(i + 1) * 4 + ch]; n++; }
        if (y > 0) { sum += c[(i - w) * 4 + ch]; n++; } if (y < h - 1) { sum += c[(i + w) * 4 + ch]; n++; }
        c[i * 4 + ch] = sum / n;
      }
    }
  }
  for (const i of idx) for (let ch = 0; ch < 4; ch++) out[i * 4 + ch] = Math.round(c[i * 4 + ch]);
  return { data: out, width: w, height: h };
}

// fill by stretching: along every row (sideways) or column (vertical) the hole is crossed by a straight blend from the known
// pixel on one side to the known pixel on the other, so skies, horizons and hill lines keep their bands. Then a light blur across
// the stretch direction (inside the hole only) hides the steps between neighbouring lines.
export function fillStretch(src: Pix, hole: Uint8Array, axis: "x" | "y" = "x", soften = 3): Pix {
  const { width: w, height: h } = src, out = new Uint8ClampedArray(src.data);
  let nHole = 0; for (let i = 0; i < hole.length; i++) if (hole[i]) nHole++;
  if (nHole === 0 || nHole === hole.length) return { data: out, width: w, height: h };
  const len = axis === "x" ? w : h, lines = axis === "x" ? h : w, step = axis === "x" ? 1 : w, lstep = axis === "x" ? w : 1;
  const px = (l: number, i: number) => l * lstep + i * step;
  const missing: number[] = [];                       // lines with no known pixel at all: filled from the nearest line that has some
  for (let l = 0; l < lines; l++) {
    let i = 0, any = false;
    for (let q = 0; q < len; q++) if (!hole[px(l, q)]) { any = true; break; }
    if (!any) { missing.push(l); continue; }
    while (i < len) {
      if (!hole[px(l, i)]) { i++; continue; }
      let j = i; while (j < len && hole[px(l, j)]) j++;                         // hole run i..j-1
      const A = i > 0 ? px(l, i - 1) : -1, B = j < len ? px(l, j) : -1;
      for (let q = i; q < j; q++) {
        const o = px(l, q) * 4;
        for (let ch = 0; ch < 4; ch++) {
          const a = A >= 0 ? src.data[A * 4 + ch] : src.data[B * 4 + ch], b = B >= 0 ? src.data[B * 4 + ch] : src.data[A * 4 + ch];
          out[o + ch] = a + (b - a) * ((q - i + 1) / (j - i + 1));
        }
      }
      i = j;
    }
  }
  for (const l of missing) {
    let n = -1; for (let d = 1; d < lines && n < 0; d++) { for (const c of [l - d, l + d]) if (c >= 0 && c < lines && !missing.includes(c)) { n = c; break; } }
    if (n >= 0) for (let q = 0; q < len; q++) if (hole[px(l, q)]) for (let ch = 0; ch < 4; ch++) out[px(l, q) * 4 + ch] = out[px(n, q) * 4 + ch];
  }
  for (let pass = 0; pass < soften; pass++) {          // blur across the stretch (rows -> up/down neighbours), only inside the hole
    const prev = new Uint8ClampedArray(out);
    for (let l = 0; l < lines; l++) for (let q = 0; q < len; q++) {
      const i = px(l, q); if (!hole[i]) continue;
      const lo = l > 0 ? px(l - 1, q) : i, hi = l < lines - 1 ? px(l + 1, q) : i;
      for (let ch = 0; ch < 4; ch++) out[i * 4 + ch] = (prev[lo * 4 + ch] + prev[i * 4 + ch] * 2 + prev[hi * 4 + ch]) / 4;
    }
  }
  return { data: out, width: w, height: h };
}

export type FillMode = "sideways" | "vertical" | "smooth";

// one call: what the dialog does on Apply
export function splitPicture(src: Pix, selection: Uint8Array, opts: { grow?: number; feather?: number; fill?: FillMode } = {}) {
  const { width: w, height: h } = src, mode = opts.fill ?? "sideways";
  const hole = growMask(selection, w, h, opts.grow ?? 2);                     // a little wider than the cut: no halo left behind
  const cut = extractCut(src, featherMask(growMask(selection, w, h, 0), w, h, opts.feather ?? 1));
  const background = mode === "smooth" ? fillHole(src, hole) : fillStretch(src, hole, mode === "vertical" ? "y" : "x");
  return { cut, background, hole };
}
