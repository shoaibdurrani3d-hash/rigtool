// Surface lighting (round 9a, after Unity's 2D "secondary textures"): every shape gets a SURFACE MAP made from its own outline -
// how far each pixel is from the edge becomes a height (round / soft / bevel / flat / cone profile), the height's slope becomes a
// normal (which way that bit of surface faces) and a rim mask (strongest at the outline). The renderer lights each pixel with it:
// the side facing a light gets brighter, the far side darker, edges facing the light catch a rim, shiny shapes get a highlight.
// Nothing to paint by hand: a circle becomes a ball, a rectangle a cushion, each tree crown circle its own puff.
import type { Scene } from "./types";

export type SurfProfile = "round" | "soft" | "bevel" | "flat" | "cone";
// depth = how strongly it bulges (0..2), edge = width of the sloped edge (part of the shape's half-width, 0..1), rim = rim light strength,
// rimGroup = which rim lights reach it (characters / props, like the article's R / G mask channels), shine = specular highlight
export interface SurfSpec { profile: SurfProfile; depth: number; edge: number; rim: number; rimGroup: "prop" | "char"; shine: number; off?: boolean }
// the scene switch + its light: elev = how high the key light (sun / key / default top-left) stands (deg), shade = how dark the side
// away from it gets, ambient = a tint over every lit object (the article's Global light), auto = generators get surfaces by kind
export interface SurfaceScene { on: boolean; elev: number; shade: number; ambient: string; ambientAmt: number; auto: boolean; rim: number }
export const SURF_SCENE_DEF: SurfaceScene = { on: false, elev: 40, shade: 0.6, ambient: "#ffffff", ambientAmt: 0, auto: true, rim: 0.5 };
export const surfaceOf = (s: Scene): SurfaceScene => ({ ...SURF_SCENE_DEF, ...(s.surface ?? {}) });
export const SURF_DEF: SurfSpec = { profile: "round", depth: 0.7, edge: 1, rim: 0.7, rimGroup: "prop", shine: 0 };
export const PROFILES: { v: SurfProfile; label: string; edge: number }[] = [
  { v: "round", label: "Round", edge: 1 }, { v: "soft", label: "Soft", edge: 1 }, { v: "bevel", label: "Bevel", edge: 0.35 }, { v: "flat", label: "Flat + edge", edge: 0.15 }, { v: "cone", label: "Cone", edge: 1 },
];
// generators with surface lighting on and no own setting: a look that suits the kind (null = flat / no surface: sky, water, fire, roads)
export function autoSurf(asset: string | undefined): SurfSpec | null {
  if (!asset) return null;
  if (/^(pine|roundtree|bush|cactus)$/.test(asset)) return { ...SURF_DEF, profile: "round", depth: 0.8, rim: 0.8 };
  if (/^(grass|flowers)$/.test(asset)) return { ...SURF_DEF, profile: "soft", depth: 0.5, rim: 0.5 };
  if (asset === "rock") return { ...SURF_DEF, profile: "bevel", depth: 0.9, edge: 0.45, shine: 0.15 };
  if (/^(building|tent|bench|fence|lamp)$/.test(asset)) return { ...SURF_DEF, profile: "flat", depth: 0.8, edge: 0.12, rim: 0.6 };
      // mountains / hills / sky / water / fire / roads: flat (a whole range as one bulge looks like a bubble; give them Own if wanted)
  if (asset.startsWith("u:")) return { ...SURF_DEF };
  return null;
}
export const surfKey = (s: SurfSpec) => `${s.profile[0]}${Math.round(s.edge * 100)}`;      // what changes the map (depth / rim / shine are applied in the shader)

// squared distance transform (Felzenszwalb): f = 0 outside, big inside -> squared distance to the nearest outside pixel
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
}
export function insideDistance(alpha: ArrayLike<number>, w: number, h: number, stride = 4, off = 3): Float32Array {
  const BIG = 1e12, g = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < w * h; i++) g[i] = alpha[i * stride + off] > 127 ? BIG : 0;
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; edt1(f, h, d, v, z); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; edt1(f, w, d, v, z); for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(Math.min(d[x], BIG)); }
  return out;
}
const smooth = (t: number) => t * t * (3 - 2 * t);
export function heightOf(p: SurfProfile, t: number): number {
  t = Math.max(0, Math.min(1, t));
  switch (p) { case "round": return Math.sqrt(1 - (1 - t) * (1 - t)); case "soft": return smooth(t); case "cone": case "bevel": return t; default: return smooth(t); }
}
// the surface map of one rasterised shape (RGBA, in place): R / G = the normal's x / y (0.5 = flat), B = rim mask (1 at the outline),
// A = the shape's own coverage (kept, so the renderer can divide it out)
export function surfaceMap(px: Uint8ClampedArray, w: number, h: number, spec: { profile: SurfProfile; edge: number }) {
  const dist = insideDistance(px, w, h);
  let maxD = 0; for (let i = 0; i < dist.length; i++) if (dist[i] > maxD) maxD = dist[i];
  if (maxD < 0.5) return;
  const edgePx = Math.max(1.5, maxD * (spec.profile === "cone" ? 1 : Math.max(0.03, Math.min(1, spec.edge)))), rimPx = Math.max(1.5, Math.min(maxD * 0.35, 3 + maxD * 0.12));
  const H = new Float32Array(w * h);
  for (let i = 0; i < H.length; i++) H[i] = dist[i] > 0 ? heightOf(spec.profile, dist[i] / edgePx) : 0;
  // smooth the height (box blur, 2 passes each way, radius from the shape's size): no facets along the distance field's ridges
  const R = Math.max(1, Math.round(maxD * 0.05)), Hb = new Float32Array(w * h), tmp = new Float32Array(Math.max(w, h));
  Hb.set(H);
  const pass = (n: number, get: (i: number) => number, set: (i: number, v: number) => void) => { let acc = 0; for (let i = -R; i <= R; i++) acc += get(Math.max(0, Math.min(n - 1, i))); for (let i = 0; i < n; i++) { tmp[i] = acc / (2 * R + 1); acc += get(Math.min(n - 1, i + R + 1)) - get(Math.max(0, i - R)); } for (let i = 0; i < n; i++) set(i, tmp[i]); };
  for (let it = 0; it < 2; it++) {
    for (let y = 0; y < h; y++) pass(w, (x) => Hb[y * w + x], (x, v) => { Hb[y * w + x] = v; });
    for (let x = 0; x < w; x++) pass(h, (y) => Hb[y * w + x], (y, v) => { Hb[y * w + x] = v; });
  }
  const S = edgePx;      // the height in pixels the profile rises over the edge (slope 1 at the rim for round)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4; if (!px[o + 3]) continue;
    const hx = (Hb[y * w + Math.min(w - 1, x + 1)] - Hb[y * w + Math.max(0, x - 1)]) * 0.5 * S, hy = (Hb[Math.min(h - 1, y + 1) * w + x] - Hb[Math.max(0, y - 1) * w + x]) * 0.5 * S;
    let nx = -hx, ny = -hy; const l = Math.hypot(nx, ny, 1); nx /= l; ny /= l;
    const rim = 1 - smooth(Math.min(1, dist[i] / rimPx));
    px[o] = Math.round((nx * 0.5 + 0.5) * 255); px[o + 1] = Math.round((ny * 0.5 + 0.5) * 255); px[o + 2] = Math.round(rim * 255);
  }
}
