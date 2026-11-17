// 14C stage 2: split a whole picture into depth layers (far -> near). Each nearer band is cut out of what is left and
// the hole it leaves is filled, so stacked back together at rest the layers look exactly like the original.
import { buildCut, extractCut, featherMask, fillStretch, growMask, type FillMode, type Pix } from "./cutout";

export interface Bands { labels: Uint8Array; cuts: number[]; counts: number[] }

function boxBlur(a: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return a;
  const pass = (src: Float32Array, horiz: boolean) => {
    const out = new Float32Array(src.length), len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w, ls = horiz ? w : 1, win = 2 * r + 1;
    for (let l = 0; l < lines; l++) { const o = l * ls; let sum = 0; for (let i = -r; i <= r; i++) sum += src[o + Math.min(len - 1, Math.max(0, i)) * step]; for (let i = 0; i < len; i++) { out[o + i * step] = sum / win; sum += src[o + Math.min(len - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step]; } }
    return out;
  };
  return pass(pass(a, true), false);
}

// 1-D k-means on the depth histogram -> n bands (0 = farthest). Then the label map is cleaned (mode filter, specks merged).
export function splitDepthBands(depth: Float32Array, w: number, h: number, n: number, opts: { minArea?: number } = {}): Bands {
  n = Math.max(2, Math.min(8, Math.round(n)));
  const d = boxBlur(depth, w, h, Math.max(1, Math.round(Math.max(w, h) / 300))), BINS = 256, hist = new Float64Array(BINS);
  for (let i = 0; i < d.length; i++) hist[Math.max(0, Math.min(BINS - 1, Math.floor(d[i] * BINS)))]++;
  let centers: number[] = [], acc = 0, total = d.length;
  for (let k = 0; k < n; k++) { const target = ((k + 0.5) / n) * total; acc = 0; let b = 0; for (; b < BINS; b++) { acc += hist[b]; if (acc >= target) break; } centers.push((b + 0.5) / BINS); }
  for (let it = 0; it < 30; it++) {
    const sum = new Float64Array(n), cnt = new Float64Array(n);
    for (let b = 0; b < BINS; b++) { if (!hist[b]) continue; const v = (b + 0.5) / BINS; let best = 0; for (let k = 1; k < n; k++) if (Math.abs(centers[k] - v) < Math.abs(centers[best] - v)) best = k; sum[best] += v * hist[b]; cnt[best] += hist[b]; }
    const next = centers.map((c, k) => (cnt[k] ? sum[k] / cnt[k] : c)); if (next.every((c, k) => Math.abs(c - centers[k]) < 1e-5)) { centers = next; break; } centers = next;
  }
  centers.sort((a, b) => a - b);
  const cuts = centers.slice(1).map((c, k) => (c + centers[k]) / 2);
  let labels = new Uint8Array(w * h);
  for (let i = 0; i < labels.length; i++) { let k = 0; while (k < cuts.length && d[i] >= cuts[k]) k++; labels[i] = k; }
  // mode filter (5x5, twice): ragged borders and single pixels disappear
  for (let pass = 0; pass < 2; pass++) {
    const out = new Uint8Array(labels.length), votes = new Int32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      votes.fill(0);
      for (let dy = -2; dy <= 2; dy++) { const yy = Math.min(h - 1, Math.max(0, y + dy)); for (let dx = -2; dx <= 2; dx++) votes[labels[yy * w + Math.min(w - 1, Math.max(0, x + dx))]]++; }
      let best = labels[y * w + x]; for (let k = 0; k < n; k++) if (votes[k] > votes[best]) best = k;
      out[y * w + x] = best;
    }
    labels = out;
  }
  // islands smaller than minArea (a share of the picture) join the band around them
  const minPix = Math.round((opts.minArea ?? 0.002) * w * h), seen = new Uint8Array(w * h);
  for (let s = 0; s < labels.length; s++) {
    if (seen[s]) continue;
    const L = labels[s], q = [s]; seen[s] = 1; const border = new Int32Array(n);
    for (let qi = 0; qi < q.length; qi++) { const i = q[qi], x = i % w, y = (i - x) / w; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (labels[j] === L) { if (!seen[j]) { seen[j] = 1; q.push(j); } } else border[labels[j]]++; } }
    if (q.length < minPix) { let best = -1, bv = 0; for (let k = 0; k < n; k++) if (border[k] > bv) { bv = border[k]; best = k; } if (best >= 0) for (const i of q) labels[i] = best; }
  }
  const counts = new Array(n).fill(0); for (let i = 0; i < labels.length; i++) counts[labels[i]]++;
  return { labels, cuts, counts };
}

export interface SplitLayer { name: string; pix: Pix; depth: number; band: number; share: number }
export interface AutoSplitOptions {
  bands: number; grow?: number; feather?: number; shrink?: number; clean?: boolean; fill?: FillMode | "ai";   // clean (default): pieces get clean edges; false: exact at rest
  aiFill?: (img: Pix, hole: Uint8Array) => Promise<Pix>;        // given for the "ai" fill
  minArea?: number; onStep?: (done: number, total: number, what: string) => void;
}
const NAMES: Record<number, string[]> = { 2: ["Far", "Near"], 3: ["Far", "Middle", "Near"], 4: ["Sky", "Far", "Middle", "Near"], 5: ["Sky", "Far", "Middle", "Near", "Front"], 6: ["Sky", "Far", "Mid-far", "Mid-near", "Near", "Front"] };
const nameFor = (k: number, n: number) => (NAMES[n] || [])[k] || "Band " + (k + 1);

export async function autoSplit(src: Pix, depth: Float32Array, o: AutoSplitOptions): Promise<{ layers: SplitLayer[]; bands: Bands }> {
  const { width: w, height: h } = src, bands = splitDepthBands(depth, w, h, o.bands, { minArea: o.minArea }), n = bands.counts.length;
  let cur: Pix = { data: new Uint8ClampedArray(src.data), width: w, height: h };
  const layers: SplitLayer[] = [], mode = o.fill ?? "sideways";
  for (let k = n - 1; k >= 1; k--) {                                               // nearest first
    o.onStep?.(n - 1 - k, n, "Cutting out " + nameFor(k, n));
    const sel = new Uint8Array(w * h); let any = 0;
    for (let i = 0; i < sel.length; i++) if (bands.labels[i] === k) { sel[i] = 255; any++; }
    if (!any) continue;
    let cut: Pix, hole: Uint8Array;
    if (o.clean === false) {
      // exact: the layer takes the widened area too, so what its hole replaced is covered by the layer's own original pixels
      hole = growMask(sel, w, h, o.grow ?? 3); cut = extractCut(cur, featherMask(hole, w, h, o.feather ?? 1));
    } else {
      // clean edges: the piece starts a little inside its band (no pale rim from the neighbour behind it), and the hole is wider than the piece
      const b = buildCut(cur, sel, { grow: o.grow ?? 3, feather: o.feather ?? 1, shrink: o.shrink ?? 1, clean: true });
      cut = b.cut; hole = b.hole;
    }
    layers.push({ name: nameFor(k, n), pix: cut, depth: 0, band: k, share: any / (w * h) });
    if (mode === "ai" && o.aiFill) cur = await o.aiFill(cur, hole);
    else cur = fillStretch(cur, hole, mode === "vertical" ? "y" : "x");
  }
  layers.push({ name: nameFor(0, n), pix: cur, depth: 0, band: 0, share: bands.counts[0] / (w * h) });
  layers.reverse();                                                                // far -> near
  const span = layers.length - 1 || 1;
  layers.forEach((l, i) => { l.depth = Math.round((0.04 + (0.3 - 0.04) * (i / span)) * 100) / 100; });
  o.onStep?.(n, n, "Done");
  return { layers, bands };
}
