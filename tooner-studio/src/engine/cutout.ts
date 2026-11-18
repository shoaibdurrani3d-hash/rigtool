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

// ---- clean edges --------------------------------------------------------------------------------------------------
// A cut piece usually carries a pale rim: the lasso lands a little outside the object, and its edge pixels are a mix of the
// object's outline and the light sky behind it. Three steps remove it:
//  1. shrink: the cut starts a few pixels inside the lasso, so the mixed pixels are left out;
//  2. defringe: the outermost pixels that remain take their colour from just inside them (never from the sky), and any
//     pixel much lighter than the object's own edge is pulled down toward it;
//  3. soft edge: a short fade, so the edge is not a hard staircase.
export function defringe(src: Pix, solid: Uint8Array, band = 2): Pix {
  const { width: w, height: h } = src, out = new Uint8ClampedArray(src.data);
  // distance (in px, up to `band`) of each solid pixel from the nearest non-solid pixel
  const dist = new Uint8Array(w * h).fill(255), q: number[] = [];
  for (let i = 0; i < solid.length; i++) {
    if (!solid[i]) continue;
    const x = i % w, y = (i - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !solid[i - 1] || !solid[i + 1] || !solid[i - w] || !solid[i + w]) { dist[i] = 0; q.push(i); }
  }
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi], d = dist[i]; if (d >= band) continue;
    const x = i % w, y = (i - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (solid[j] && dist[j] === 255) { dist[j] = d + 1; q.push(j); } }
  }
  const lum = (i: number) => 0.299 * src.data[i * 4] + 0.587 * src.data[i * 4 + 1] + 0.114 * src.data[i * 4 + 2];
  for (let i = 0; i < solid.length; i++) {
    if (!solid[i] || dist[i] > band - 1) continue;
    // the reference: the average of the pixels `band + 1` steps inside, found by walking toward the interior
    const x = i % w, y = (i - x) / w;
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -(band + 2); dy <= band + 2; dy++) for (let dx = -(band + 2); dx <= band + 2; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx; if (!solid[j] || dist[j] < band) continue;       // only pixels clearly inside
      r += src.data[j * 4]; g += src.data[j * 4 + 1]; b += src.data[j * 4 + 2]; n++;
    }
    if (!n) continue;
    r /= n; g /= n; b /= n;
    const ref = 0.299 * r + 0.587 * g + 0.114 * b, here = lum(i);
    if (here > ref + 8) {          // lighter than the object just inside it: that is sky showing through, pull it down
      const k = Math.min(1, (here - ref) / 60 + 0.5);
      out[i * 4] = src.data[i * 4] + (r - src.data[i * 4]) * k; out[i * 4 + 1] = src.data[i * 4 + 1] + (g - src.data[i * 4 + 1]) * k; out[i * 4 + 2] = src.data[i * 4 + 2] + (b - src.data[i * 4 + 2]) * k;
    }
  }
  return { data: out, width: w, height: h };
}

// ---- crisp edges --------------------------------------------------------------------------------------------------
// A feathered edge is a blur: alpha slides from 0 to 255 over several pixels, so an object looks soft and carries a rim of whatever was
// behind it. "Crisp" keeps only about a pixel of that slide (enough to avoid jagged stairs); sharpness 0 = the plain soft feather, 1 = a hard edge.
export function crispAlpha(alpha: Uint8ClampedArray, sharpness: number): Uint8ClampedArray {
  const k = Math.max(0, Math.min(1, sharpness));
  if (k <= 0) return alpha;
  const half = 0.5 - 0.47 * k, lo = 0.5 - half, hi = 0.5 + half, out = new Uint8ClampedArray(alpha.length);      // the ramp narrows around 50%
  for (let i = 0; i < alpha.length; i++) { const t = Math.max(0, Math.min(1, (alpha[i] / 255 - lo) / (hi - lo))); out[i] = Math.round(255 * t * t * (3 - 2 * t)); }
  return out;
}

// a tidy silhouette: 3x3 majority (the jagged staircase and 1px bumps go), then specks and tiny holes are removed
export function smoothMask(m: Uint8Array, w: number, h: number, passes = 1, speck = 24): Uint8Array {
  let cur = m;
  for (let p = 0; p < passes; p++) {
    const out = new Uint8Array(cur.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < w && cur[yy * w + xx]) n++; } }
      out[y * w + x] = n >= 5 ? 255 : 0;
    }
    cur = out;
  }
  if (speck <= 0) return cur === m ? m.slice() : cur;
  const out = new Uint8Array(cur), seen = new Uint8Array(cur.length);
  for (const want of [255, 0]) {                                    // small selected specks go; small enclosed holes fill
    seen.fill(0);
    for (let s0 = 0; s0 < cur.length; s0++) {
      if (seen[s0] || cur[s0] !== want) continue;
      const q = [s0]; seen[s0] = 1; let touches = false;
      for (let qi = 0; qi < q.length; qi++) {
        const i = q[qi], x = i % w, y = (i - x) / w;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !seen[j] && cur[j] === want) { seen[j] = 1; q.push(j); }
      }
      if (q.length < speck && (want === 255 || !touches)) for (const i of q) out[i] = want === 255 ? 0 : 255;
    }
  }
  return out;
}

// unsharp mask on the colours: pulls out the detail a stretched picture lost (amount 0..1)
export function sharpenPix(src: Pix, amount: number): Pix {
  const a = Math.max(0, Math.min(1.5, amount)), { width: w, height: h } = src, out = new Uint8ClampedArray(src.data);
  if (a <= 0) return { data: out, width: w, height: h };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) { const yy = Math.min(h - 1, Math.max(0, y + dy)); for (let dx = -1; dx <= 1; dx++) { const xx = Math.min(w - 1, Math.max(0, x + dx)); sum += src.data[(yy * w + xx) * 4 + c] * (dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1); n += dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1; }
      }
      out[i + c] = src.data[i + c] + (src.data[i + c] - sum / n) * a * 1.4;
    }
  }
  return { data: out, width: w, height: h };
}

export interface CutOpts { grow?: number; feather?: number; shrink?: number; clean?: boolean; fill?: FillMode; crisp?: number; smooth?: number; sharpen?: number }

// the cut piece (same size as the picture) and the hole it leaves, from a selection mask
export function buildCut(src: Pix, selection: Uint8Array, o: CutOpts = {}) {
  const { width: w, height: h } = src, shrink = o.shrink ?? 1, feather = o.feather ?? 1, crisp = o.crisp ?? 0.7, smooth = o.smooth ?? 1;
  const sel = smooth > 0 ? smoothMask(selection, w, h, smooth) : selection;                 // a tidy silhouette
  const tight = growMask(sel, w, h, -shrink);                                               // 1. start inside the lasso
  let art = o.clean === false ? src : defringe(src, tight, 2);                               // 2. no pale rim
  if ((o.sharpen ?? 0) > 0) art = sharpenPix(art, o.sharpen!);                               //    optional: win back detail
  const cut = extractCut(art, crispAlpha(featherMask(tight, w, h, feather), crisp));         // 3. an edge about a pixel wide (crisp) or a soft fade
  const hole = growMask(sel, w, h, Math.max(o.grow ?? 2, feather + 1));                      // the gap is always wider than the piece's edge
  return { cut, hole, tight };
}

// one call: what the dialog does on Apply
export function splitPicture(src: Pix, selection: Uint8Array, opts: CutOpts = {}) {
  const mode = opts.fill ?? "sideways", { cut, hole } = buildCut(src, selection, opts);
  const background = mode === "smooth" ? fillHole(src, hole) : fillStretch(src, hole, mode === "vertical" ? "y" : "x");
  return { cut, background, hole };
}

// ---- magic select: click an object, it selects up to the white border around it -----------------------------------------
export interface MagicOpts {
  mode?: "border" | "colour";
  whiteMin?: number;      // border mode: a pixel at least this bright (0..255) and nearly grey counts as border
  greyMax?: number;       // ... "nearly grey" = its colour channels differ by at most this much
  close?: number;         // border mode: gaps in the border up to this many px are bridged
  includeBorder?: boolean;// the white border is part of the selection (default: the selection stops at it)
  tolerance?: number;     // colour mode: how different (sum of the 3 channels) a pixel may be from the one clicked
  maxShare?: number;      // a selection bigger than this share of the picture means the border has a gap: reported as `leaked`
  limit?: Uint8Array;     // a search area (0 / 255 per pixel): the selection never leaves it, so the area acts as a boundary of its own
}
export interface MagicResult { mask: Uint8Array; area: number; leaked: boolean; seed: [number, number] | null }

const isBorderPix = (d: Uint8ClampedArray, i: number, whiteMin: number, greyMax: number) => {
  const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mn >= whiteMin && mx - mn <= greyMax;
};

function flood(w: number, h: number, seed: number, open: (i: number) => boolean): Uint8Array {
  const m = new Uint8Array(w * h), q = [seed]; m[seed] = 255;
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi], x = i % w, y = (i - x) / w;
    if (x > 0 && !m[i - 1] && open(i - 1)) { m[i - 1] = 255; q.push(i - 1); }
    if (x < w - 1 && !m[i + 1] && open(i + 1)) { m[i + 1] = 255; q.push(i + 1); }
    if (y > 0 && !m[i - w] && open(i - w)) { m[i - w] = 255; q.push(i - w); }
    if (y < h - 1 && !m[i + w] && open(i + w)) { m[i + w] = 255; q.push(i + w); }
  }
  return m;
}

// holes inside a selection (a highlight, a white bone inside a hut): background pixels not connected to the picture's edge
function fillEnclosed(m: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(m), outside = new Uint8Array(w * h), q: number[] = [];
  const push = (i: number) => { if (!m[i] && !outside[i]) { outside[i] = 1; q.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  for (let qi = 0; qi < q.length; qi++) { const i = q[qi], x = i % w, y = (i - x) / w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w); }
  for (let i = 0; i < out.length; i++) if (!m[i] && !outside[i]) out[i] = 255;
  return out;
}

export function magicSelect(src: Pix, sx: number, sy: number, o: MagicOpts = {}): MagicResult {
  const { width: w, height: h, data: d } = src, mode = o.mode ?? "border", x0 = Math.round(sx), y0 = Math.round(sy);
  const none = { mask: new Uint8Array(w * h), area: 0, leaked: false, seed: null as [number, number] | null };
  if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return none;
  const maxShare = o.maxShare ?? 0.5;
  if (mode === "colour") {
    const s = y0 * w + x0, tol = o.tolerance ?? 40, r0 = d[s * 4], g0 = d[s * 4 + 1], b0 = d[s * 4 + 2];
    if (o.limit && !o.limit[s]) return none;                                          // clicked outside the search area
    const m = flood(w, h, s, (i) => (!o.limit || !!o.limit[i]) && Math.abs(d[i * 4] - r0) + Math.abs(d[i * 4 + 1] - g0) + Math.abs(d[i * 4 + 2] - b0) <= tol), a = maskArea(m);
    return { mask: m, area: a, leaked: !o.limit && a > maxShare * w * h, seed: [x0, y0] };
  }
  const whiteMin = o.whiteMin ?? 215, greyMax = o.greyMax ?? 48, close = Math.round(o.close ?? 2);
  const border = new Uint8Array(w * h);
  for (let i = 0; i < border.length; i++) if (isBorderPix(d, i, whiteMin, greyMax)) border[i] = 255;
  const wall = close > 0 ? growMask(border, w, h, close) : border;               // bridge small gaps in the border
  if (o.limit) { if (!o.limit[y0 * w + x0]) return none; for (let i = 0; i < wall.length; i++) if (!o.limit[i]) wall[i] = 255; }     // outside the search area is a wall too
  // the click may land on the border itself (or its widened wall): use the nearest pixel that is not
  let seed = -1;
  for (let r = 0; r <= 8 && seed < 0; r++) for (let dy = -r; dy <= r && seed < 0; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const xx = x0 + dx, yy = y0 + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
    if (!wall[yy * w + xx]) { seed = yy * w + xx; break; }
  }
  if (seed < 0) return none;
  let m = flood(w, h, seed, (i) => !wall[i]);
  if (close > 0) { const g = growMask(m, w, h, close); for (let i = 0; i < m.length; i++) m[i] = g[i] && !border[i] ? 255 : m[i]; }     // give back what the widened wall took
  m = fillEnclosed(m, w, h);
  if (o.includeBorder) {                                                          // the border ring too: border pixels touching the selection, a few px deep
    const q: number[] = [], depth = new Uint8Array(w * h), grown = new Uint8Array(m);
    for (let i = 0; i < m.length; i++) if (m[i]) q.push(i);
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi], dd = depth[i]; if (dd >= 14) continue;
      const x = i % w, y = (i - x) / w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !grown[j] && border[j] && (!o.limit || o.limit[j])) { grown[j] = 255; depth[j] = dd + 1; q.push(j); }
    }
    m = grown;
  }
  if (o.limit) for (let i = 0; i < m.length; i++) if (m[i] && !o.limit[i]) m[i] = 0;       // never outside the search area (not even by the gap-bridging)
  const area = maskArea(m);
  return { mask: m, area, leaked: !o.limit && area > maxShare * w * h, seed: [seed % w, Math.floor(seed / w)] };
}
