// Object maps (round 9d, after Unity 2D lights / the barrel example): ONE normal map + ONE mask map per object (a shape, a group, each
// generator item, an image), lit per pixel by the scene's key light and every lamp.
// - Normal = the object's FORM, not its outline bevel: the silhouette is "inflated" (a smooth balloon: Poisson solve, height = sqrt) so a
//   circle becomes an exact ball and a strip an exact cylinder, with no creases. Every colour part is inflated too (weight = detail), so
//   bands stand out and seams between parts become grooves (the barrel staves).
// - Mask: R = a thin crisp rim strip inside the silhouette, G = thinner strips along the seams between parts (inner rims). The renderer
//   lights them only on the side facing a light, in that light's colour (Unity's rim-light masks).
// - Instead of auto, a normal / mask PNG can be imported (aligned to the object's box).
// Maps are stored like any texture: normal RGB (OpenGL convention: green = up), mask RG; alpha 255.
import type { Scene } from "./types";
import type { Modifier } from "./mods";

export interface MapSpec {
  on?: boolean;
  depth: number;      // how strongly the form shows (0..2)
  detail: number;     // part bumps / seam grooves (0..1)
  sharp: number;      // 0 = soft shading, 1 = sharp (toon) terminator
  rimW: number;       // rim strip width, part of the object's size (0.005..0.15)
  rim: number;        // rim strength (0..2)
  inner: number;      // inner rims along seams (0..1)
  painted?: boolean;  // read the form from the light / dark painted in the art (default on); off = the outline form only
  paintN?: string; paintM?: string; paintK?: number; paintKM?: number;      // painted layers (scene.textures, over the object's whole box) + their strengths (round 9e)
  normalTex?: string; maskTex?: string; flipG?: boolean;      // imported maps (scene.textures); flipG = DirectX normal map (green down)
}
export const MAP_DEF: MapSpec = { on: true, depth: 1, detail: 0, sharp: 0.5, rimW: 0.02, rim: 1, inner: 0 };      // detail (seam grooves) off: on flat vector art they outline every painted shape (emboss)
export const mapsOf = (n: { extra?: Record<string, unknown> } | undefined): MapSpec | null => {
  const m = n?.extra?.maps as Partial<MapSpec> | undefined;
  return m && m.on !== false ? { ...MAP_DEF, ...m } : null;
};
// the scene's key light for maps (the article's Global light): shade = how dark the side away from it gets, tint = the colour of that
// side, rim = rim from the key light, elev = its height (deg)
export interface MapLight { shade: number; tint: string; rim: number; elev: number; auto?: boolean }      // auto = every generator / library object gets maps by its kind
export const MAP_LIGHT_DEF: MapLight = { shade: 0.55, tint: "#4a5688", rim: 0, elev: 35 };
export const mapLightOf = (s: Scene): MapLight => ({ ...MAP_LIGHT_DEF, ...(s.mapLight ?? {}) });
// maps by kind (scene switch "auto"): trees / bushes round, rocks and buildings sharper and flatter; sky, water, mountains, roads, fire stay flat
export function autoMaps(asset: string | undefined): MapSpec | null {
  if (!asset) return null;
  if (/^(pine|roundtree|bush|cactus)$/.test(asset)) return { ...MAP_DEF };
  if (asset === "rock") return { ...MAP_DEF, depth: 0.9, sharp: 0.8 };
  if (asset === "building") return { ...MAP_DEF, depth: 0.45, sharp: 0.9 };
  if (/^(bench|fence|tent|lamp)$/.test(asset)) return { ...MAP_DEF, depth: 0.6, sharp: 0.6 };
  if (/^(grass|flowers)$/.test(asset)) return { ...MAP_DEF, depth: 0.6 };
  if (asset.startsWith("u:")) return { ...MAP_DEF };
  return null;
}
// a node's maps: its own setting (switched off = none), else by kind when the scene's auto is on
export function mapsFor(n: { extra?: Record<string, unknown>; gen?: { asset: string } }, auto: boolean): MapSpec | null {
  const m = n.extra?.maps as Partial<MapSpec> | undefined;
  if (m) return m.on === false ? null : { ...MAP_DEF, ...m };
  return auto && n.gen ? autoMaps(n.gen.asset) : null;
}

// ---- the solver ----
// Poisson: inside each region (same label, > 0) solve lap(P) = -1 with P = 0 outside the region; height = sqrt(4P) (a disk of radius R
// gives exactly the hemisphere sqrt(R² - r²), in pixels). Coarse-to-fine SOR: fast for maps up to a few hundred px.
function solveLevel(lbl: Int32Array, w: number, h: number, P: Float32Array, iters: number) {
  const om = 1.85;
  for (let it = 0; it < iters; it++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, L = lbl[i]; if (L <= 0) continue;
      let s = 1;
      if (x > 0 && lbl[i - 1] === L) s += P[i - 1];
      if (x < w - 1 && lbl[i + 1] === L) s += P[i + 1];
      if (y > 0 && lbl[i - w] === L) s += P[i - w];
      if (y < h - 1 && lbl[i + w] === L) s += P[i + w];
      P[i] += om * (s / 4 - P[i]);
    }
  }
}
export function inflate(lbl: Int32Array, w: number, h: number): Float32Array {
  const go = (L: Int32Array, w: number, h: number): Float32Array => {
    const P = new Float32Array(w * h);
    if (w > 24 && h > 24) {
      const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2), L2 = new Int32Array(w2 * h2);
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) L2[y * w2 + x] = L[Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2)];
      const P2 = go(L2, w2, h2);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (L[i] > 0) P[i] = P2[(y >> 1) * w2 + (x >> 1)] * 4; }
      solveLevel(L, w, h, P, 24);
    } else solveLevel(L, w, h, P, 160);
    return P;
  };
  const P = go(lbl, w, h), H = new Float32Array(w * h);
  for (let i = 0; i < H.length; i++) H[i] = lbl[i] > 0 ? Math.sqrt(Math.max(0, 4 * P[i])) : 0;
  return H;
}
// colour parts: flood fill joining neighbours whose colours are close (a gradient stays one part, a colour edge splits)
export function parts(px: ArrayLike<number>, w: number, h: number, tol = 40): Int32Array {
  const L = new Int32Array(w * h), st: number[] = []; let n = 0;
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3] < 128) L[i] = -1;
  const near = (a: number, b: number) => Math.abs(px[a * 4] - px[b * 4]) + Math.abs(px[a * 4 + 1] - px[b * 4 + 1]) + Math.abs(px[a * 4 + 2] - px[b * 4 + 2]) < tol;
  for (let s = 0; s < w * h; s++) {
    if (L[s] !== 0) continue;
    L[s] = ++n; st.push(s);
    while (st.length) {
      const i = st.pop()!, x = i % w;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const j of nb) if (j >= 0 && j < w * h && L[j] === 0 && near(i, j)) { L[j] = n; st.push(j); }
    }
  }
  return L;
}
// chamfer distance (px) to the nearest pixel where `seed` is true
function chamfer(seed: (i: number) => boolean, w: number, h: number): Float32Array {
  const D = new Float32Array(w * h), B = 1e9;
  for (let i = 0; i < w * h; i++) D[i] = seed(i) ? 0 : B;
  const a = 1, b = 1.4142;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let d = D[i];
    if (x > 0) d = Math.min(d, D[i - 1] + a); if (y > 0) { d = Math.min(d, D[i - w] + a); if (x > 0) d = Math.min(d, D[i - w - 1] + b); if (x < w - 1) d = Math.min(d, D[i - w + 1] + b); }
    D[i] = d;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let d = D[i];
    if (x < w - 1) d = Math.min(d, D[i + 1] + a); if (y < h - 1) { d = Math.min(d, D[i + w] + a); if (x < w - 1) d = Math.min(d, D[i + w + 1] + b); if (x > 0) d = Math.min(d, D[i + w - 1] + b); }
    D[i] = d;
  }
  return D;
}
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// the two maps of an object from its art (RGBA, straight alpha)
export function buildMaps(px: ArrayLike<number>, w: number, h: number, spec: Pick<MapSpec, "detail" | "rimW"> & { painted?: boolean }): { normal: Uint8Array; mask: Uint8Array } {
  const N = w * h, inside = new Int32Array(N);
  for (let i = 0; i < N; i++) inside[i] = px[i * 4 + 3] >= 128 ? 1 : 0;
  const Hobj = inflate(inside, w, h);
  const lbl = parts(px, w, h), Hp = spec.detail > 0 ? inflate(lbl, w, h) : null;
  const H = new Float32Array(N);
  // parts: a groove at each seam, flat on top (the height stops rising a few px in: planks stay flat, not pillows)
  const cap = Math.max(1.5, Math.max(w, h) * 0.014);
  for (let i = 0; i < N; i++) H[i] = Hobj[i] + (Hp ? Math.min(Hp[i], cap) * spec.detail * 1.4 : 0);
  // a light smoothing (no stair steps from anti-aliasing) - only inside the object
  const Hs = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!inside[i]) continue;
    let s = 0, c = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; s += H[j]; c++; }
    Hs[i] = s / c;
  }
  const normal = new Uint8Array(N * 4), mask = new Uint8Array(N * 4);
  const size = Math.max(w, h), rimPx = Math.max(1.6, spec.rimW * size), inPx = Math.max(1, rimPx * 0.4);
  const dOut = chamfer((i) => !inside[i], w, h);
  const dSeam = chamfer((i) => { if (!inside[i]) return false; const x = i % w, L = lbl[i]; return (x > 0 && lbl[i - 1] !== L && lbl[i - 1] > 0) || (x < w - 1 && lbl[i + 1] !== L && lbl[i + 1] > 0) || (i >= w && lbl[i - w] !== L && lbl[i - w] > 0) || (i + w < N && lbl[i + w] !== L && lbl[i + w] > 0); }, w, h);
  const NX = new Float32Array(N), NY = new Float32Array(N), NZ = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!inside[i]) continue;
    const g = (xx: number, yy: number) => Hs[Math.max(0, Math.min(h - 1, yy)) * w + Math.max(0, Math.min(w - 1, xx))];
    const hx = (g(x + 1, y) - g(x - 1, y)) / 2, hy = (g(x, y + 1) - g(x, y - 1)) / 2, l = Math.hypot(hx, hy, 1);
    NX[i] = -hx / l; NY[i] = -hy / l; NZ[i] = 1 / l;
  }
  // painted (default): the art already has its light and dark drawn in - a face painted brighter than the rest of its colour family
  // leans toward the artist's light, a darker one away; the normal = a gentle form + that lean (shadows then follow the art's own facets).
  // S (brightness against its colour family) goes to the mask's blue: the renderer lifts the painted shading off and lets the lights put it back.
  const S = new Float32Array(N).fill(1);
  if (spec.painted !== false) {
    const Y = new Float32Array(N), bin = new Int32Array(N), byBin = new Map<number, number[]>();
    for (let i = 0; i < N; i++) {
      if (!inside[i]) continue;
      const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn + 1e-6, sat = (mx - mn) / (mx + 1e-4);
      let hu = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; hu = ((hu / 6) % 1 + 1) % 1;
      Y[i] = 0.299 * r + 0.587 * g + 0.114 * b; bin[i] = sat < 0.18 ? 12 : Math.floor(hu * 12) % 12;
      const l = byBin.get(bin[i]); if (l) l.push(Y[i]); else byBin.set(bin[i], [Y[i]]);
    }
    const med = new Map<number, number>();
    for (const [k, l] of byBin) { if (l.length < 12) continue; l.sort((a0, b0) => a0 - b0); med.set(k, Math.max(1e-3, l[l.length >> 1])); }
    let dx = 0, dy = 0, tot = 0;
    for (let i = 0; i < N; i++) { if (!inside[i]) continue; const m = med.get(bin[i]); if (!m) continue; S[i] = Math.max(0.4, Math.min(1.8, Y[i] / m)); const e = S[i] - 1; dx += e * NX[i]; dy += e * NY[i]; tot += Math.abs(e); }
    let dl = Math.hypot(dx, dy); if (dl < 0.05 * tot || dl < 1e-6) { dx = -0.3; dy = -0.95; dl = Math.hypot(dx, dy); }      // no clear painted light: from above
    dx /= dl; dy /= dl;
    let nIn = 0; for (let i = 0; i < N; i++) nIn += inside[i];
    const fk = tot / Math.max(1, nIn) > 0.03 ? 0.45 : 1;      // little painted light / dark (one flat colour): the outline form carries it
    for (let i = 0; i < N; i++) {
      if (!inside[i]) continue;
      const lt = Math.max(-0.85, Math.min(0.85, Math.log(S[i]) * 1.9));
      let nx = fk * NX[i] + lt * dx, ny = fk * NY[i] + lt * dy; const ln = Math.hypot(nx, ny); if (ln > 0.95) { nx *= 0.95 / ln; ny *= 0.95 / ln; }
      NX[i] = nx; NY[i] = ny; NZ[i] = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny));
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    normal[o + 3] = mask[o + 3] = 255;
    if (!inside[i]) { normal[o] = 128; normal[o + 1] = 128; normal[o + 2] = 255; continue; }
    const nx = NX[i], ny = NY[i], nz = NZ[i];
    normal[o] = Math.round((nx * 0.5 + 0.5) * 255); normal[o + 1] = Math.round((-ny * 0.5 + 0.5) * 255); normal[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);      // green = up
    mask[o] = Math.round((1 - sstep(rimPx * 0.55, rimPx, dOut[i])) * 255);
    mask[o + 1] = spec.detail > 0 ? Math.round((1 - sstep(inPx * 0.5, inPx, dSeam[i])) * 255) : 0;
    mask[o + 2] = Math.round(((S[i] - 0.4) / 1.4) * 255);      // the painted shading (1 = none)
  }
  return { normal, mask };
}

// the maps an object really uses: its own setting / auto by kind, then its Normal map / Light map modifiers, then its painted layers
export interface MapPaint { n?: string; m?: string }
export const paintOf = (n: { extra?: Record<string, unknown> } | undefined): MapPaint | undefined => n?.extra?.mapPaint as MapPaint | undefined;
export function specFor(n: { extra?: Record<string, unknown>; gen?: { asset: string } }, auto: boolean, mods?: { m: Modifier }[]): MapSpec | null {
  let sp = mapsFor(n, auto);
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  let k = 1, km = 1;
  for (const { m } of mods ?? []) {
    if (m.type === "normalmap") { sp = { ...(sp ?? MAP_DEF), on: true, depth: num(m.p.depth, 1), sharp: num(m.p.sharp, 0.5), painted: m.p.painted !== false }; k = num(m.p.paint, 1); }
    else if (m.type === "lightmap") { sp = { ...(sp ?? MAP_DEF), on: true, rim: num(m.p.rim, 1), rimW: num(m.p.rimW, 0.02), inner: num(m.p.inner, 0.6) }; km = num(m.p.paint, 1); }
  }
  const pt = paintOf(n);
  if (sp && pt && (pt.n || pt.m)) sp = { ...sp, paintN: pt.n, paintM: pt.m, paintK: k, paintKM: km, inner: pt.m ? Math.max(sp.inner, 0.6) : sp.inner };
  return sp;
}
