// @ts-nocheck
// Face Creator engine - hair from LOCKS in 3 layers (round 2, approved hair mockup + round 2 mockup section 5):
// Hair back (the mass behind the head + its clumps), Hair strands (long paths over the face sides) and Hair front (the cap + fringe + side locks).
// Each lock = a guide (root -> tip, drawn on the lock pad, stored relative to the face so it follows the face's shape) + the layer's shape
// (straight / wavy / curly / frizzy / spiky / zigzag / random), tip (pointed / round / blunt / split / curl) and settings; a lock can override them.
// Hair mockup prototype: two hair layers (front + back) made from LOCKS.
// Each lock = a guide stroke (root -> tip, drawn on the lock pad) turned into a filled ribbon with a shape:
// straight / wavy / curly / frizzy / spiky / zigzag / random, a tip (pointed, round, blunt, split, curl) and per-lock overrides.
export type Shape = "straight" | "wavy" | "curly" | "frizzy" | "spiky" | "zigzag" | "random";
export type Tip = "pointed" | "round" | "blunt" | "split" | "curl";
export interface Lock { g: [number, number][]; w?: number; len?: number; wave?: number; tip?: Tip; shape?: Shape }
export interface HairLayer { locks: Lock[]; shape: Shape; wave: number; waveSize: number; curl: number; frizz: number; fly: number; random: number; seed: number; width: number; taper: number; tip: Tip; vol: number; len: number; shine: number; cap?: boolean; base?: boolean }
export interface Hair2 { front: HairLayer; back: HairLayer; strands?: HairLayer; col: string; under: string; hi: string }

const f = (n: number) => (Math.round(n * 10) / 10).toString();
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Catmull-Rom through the points -> smooth cubic path. */
export function cr(p: [number, number][], closed = false, k = 1): string {
  const n = p.length; if (n < 2) return "";
  const P = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    d += `C${f(p1[0] + ((p2[0] - p0[0]) / 6) * k)} ${f(p1[1] + ((p2[1] - p0[1]) / 6) * k)} ${f(p2[0] - ((p3[0] - p1[0]) / 6) * k)} ${f(p2[1] - ((p3[1] - p1[1]) / 6) * k)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + (closed ? "Z" : "");
}
/** The guide resampled to n points (even spacing). */
function resample(g: [number, number][], n: number): [number, number][] {
  const L = [0]; for (let i = 1; i < g.length; i++) L.push(L[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
  const T = L[L.length - 1] || 1, out: [number, number][] = [];
  for (let k = 0; k < n; k++) { const s = (k / (n - 1)) * T; let i = 1; while (i < L.length - 1 && L[i] < s) i++; const u = (s - L[i - 1]) / (L[i] - L[i - 1] || 1); out.push([lerp(g[i - 1][0], g[i][0], u), lerp(g[i - 1][1], g[i][1], u)]); }
  return out;
}
const SHAPES: Shape[] = ["straight", "wavy", "curly", "frizzy", "spiky", "zigzag"];

/** One lock as a filled ribbon (+ its shine and flyaways). */
function lockPaths(L: HairLayer, lk: Lock, r: () => number, i: number) {
  const shape = lk.shape ?? (L.shape === "random" ? SHAPES[Math.floor(r() * SHAPES.length)] : L.shape), rnd = L.random;
  const jl = 1 + (r() - 0.5) * 0.6 * rnd, ja = (r() - 0.5) * 0.35 * rnd, jw = 1 + (r() - 0.5) * 0.6 * rnd, ph = r() * Math.PI * 2;
  // guide: length and angle jitter (Random), length override, then shape
  let g = lk.g.map((p) => [p[0], p[1]] as [number, number]); const root = g[0];
  const lenK = (lk.len ?? 1) * jl * L.len;
  g = g.map(([x, y]) => { const dx = (x - root[0]) * lenK, dy = (y - root[1]) * lenK, c = Math.cos(ja), s = Math.sin(ja); return [root[0] + dx * c - dy * s, root[1] + dx * s + dy * c]; });
  const N = 56, c = resample(g, N), tot = c.reduce((a, p, k) => (k ? a + Math.hypot(p[0] - c[k - 1][0], p[1] - c[k - 1][1]) : 0), 0);
  const nrm = c.map((_, k) => { const a = c[Math.max(0, k - 1)], b = c[Math.min(N - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l] as [number, number]; });
  const wave = (lk.wave ?? L.wave), A = (shape === "straight" || shape === "spiky" ? 0.15 : shape === "frizzy" ? 0.55 : shape === "curly" ? 1.5 : 1) * wave * L.waveSize * 9;
  const freq = (shape === "curly" ? 2.2 + 2.5 * L.curl : shape === "zigzag" ? 2.6 : 1.1 + 1.4 * L.curl) * Math.max(0.6, tot / 90);
  const tri = (x: number) => (2 / Math.PI) * Math.asin(Math.sin(x));
  const W = (lk.w ?? 1) * jw * L.width * (shape === "spiky" ? 1.35 : 1);
  const fz = L.frizz * (shape === "frizzy" ? 1.6 : 0.5), tip = lk.tip ?? (shape === "spiky" ? "pointed" : L.tip);
  const ctr: [number, number][] = [], wid: number[] = [];
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1), env = Math.min(1, t * 3.2), th = 2 * Math.PI * freq * t + ph;
    let off = (shape === "zigzag" ? tri(th) : Math.sin(th)) * A * env;
    let along = shape === "curly" ? -Math.cos(th) * A * 0.55 * env : 0;
    const tg = k < N - 1 ? [c[k + 1][0] - c[k][0], c[k + 1][1] - c[k][1]] : [c[k][0] - c[k - 1][0], c[k][1] - c[k - 1][1]], tl = Math.hypot(tg[0], tg[1]) || 1;
    let x = c[k][0] + nrm[k][0] * off + (tg[0] / tl) * along, y = c[k][1] + nrm[k][1] * off + (tg[1] / tl) * along;
    if (tip === "curl" && t > 0.72) { const u = (t - 0.72) / 0.28, ang = u * u * 2.4 * (i % 2 ? 1 : -1), px = c[Math.floor(0.72 * (N - 1))]; const dx = x - px[0], dy = y - px[1]; x = px[0] + dx * Math.cos(ang) * (1 - u * 0.25) - dy * Math.sin(ang); y = px[1] + dx * Math.sin(ang) + dy * Math.cos(ang) * (1 - u * 0.25); }
    ctr.push([x, y]);
    const tp = Math.pow(Math.max(0, 1 - Math.pow(t, 2.8 - L.taper * 2.1)), 0.75);
    const rootK = (lk as any).root === false ? 1 : 0.3 + 0.7 * Math.min(1, t / 0.28) ** 0.7;
    let w = rootK * W * (tip === "pointed" || tip === "curl" ? tp : tip === "split" ? Math.max(tp, 0.55) : Math.max(tp, 0.7)) * (0.85 + 0.25 * Math.sin(t * Math.PI));
    if (tip === "round" && t > 0.85) w *= Math.sqrt(Math.max(0, 1 - ((t - 0.85) / 0.15) ** 2)) * 0.9 + 0.1;
    wid.push(w);
  }
  const nr2 = ctr.map((_, k) => { const a = ctr[Math.max(0, k - 1)], b = ctr[Math.min(N - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l] as [number, number]; });
  const jit = (k: number, s: number) => fz * Math.min(W, 26) * 0.42 * (Math.abs(Math.sin(k * 0.42 + ph * 3 + s * 1.7)) * 0.8 + 0.25 * Math.sin(k * 5.1 + s)) * Math.min(1, k / 5);
  const left = ctr.map((p, k) => [p[0] + nr2[k][0] * (wid[k] / 2 + jit(k, 1)), p[1] + nr2[k][1] * (wid[k] / 2 + jit(k, 1))] as [number, number]);
  const right = ctr.map((p, k) => [p[0] - nr2[k][0] * (wid[k] / 2 + jit(k, 2)), p[1] - nr2[k][1] * (wid[k] / 2 + jit(k, 2))] as [number, number]);
  let outline: [number, number][];
  if (tip === "split") { const e = ctr[N - 1], m = ctr[N - 6]; outline = [...left, [lerp(e[0], m[0], 0.1) + nr2[N - 1][0] * wid[N - 1] * 0.2, lerp(e[1], m[1], 0.1) + nr2[N - 1][1] * wid[N - 1] * 0.2], m, [lerp(e[0], m[0], 0.1) - nr2[N - 1][0] * wid[N - 1] * 0.2, lerp(e[1], m[1], 0.1) - nr2[N - 1][1] * wid[N - 1] * 0.2], ...[...right].reverse()]; }
  else if (tip === "blunt") outline = [...left, ...[...right].reverse()];
  else outline = [...left, ctr[N - 1], ...[...right].reverse()];
  const body = cr(outline, true, 0.9);
  // shine: a thin band on the light side, along the first half
  const shade = cr([...ctr.slice(2, N - 2).map((p, k) => [p[0] - nr2[k + 2][0] * wid[k + 2] * 0.05, p[1] - nr2[k + 2][1] * wid[k + 2] * 0.05] as [number, number]), ...right.slice(2, N - 2).reverse()], true, 0.9);
  const sh = L.shine > 0.02 ? cr(ctr.slice(3, Math.floor(N * 0.62)).map((p, k) => [p[0] + nr2[k + 3][0] * wid[k + 3] * 0.18, p[1] + nr2[k + 3][1] * wid[k + 3] * 0.18] as [number, number])) : "";
  const fly: string[] = [];
  const nf = Math.round(L.fly * 2.2 + fz * 1.2);
  for (let q = 0; q < nf; q++) { const k = 8 + Math.floor(r() * (N - 14)), s = r() < 0.5 ? 1 : -1, p = s > 0 ? left[k] : right[k], n = nr2[k], ln = 6 + r() * 10 * (0.5 + fz), cu = (r() - 0.5) * 2.4;
    fly.push(`M${f(p[0])} ${f(p[1])}q${f(n[0] * s * ln * 0.5 + cu * 6)} ${f(n[1] * s * ln * 0.5 + 6)} ${f(n[0] * s * ln + cu * 10)} ${f(n[1] * s * ln + 10)}`); }
  // inner strand line
  const strand = cr(ctr.slice(2, N - 4).map((p, k) => [p[0] - nr2[k + 2][0] * wid[k + 2] * 0.15, p[1] - nr2[k + 2][1] * wid[k + 2] * 0.15] as [number, number]));
  return { body, sh, fly: fly.join(""), strand, shade };
}

function layerSVG(L: HairLayer, H: Hair2, lc: string, lw: number, extra = "") {
  const r = rng(L.seed); let o = extra;
  const parts = L.locks.map((lk, i) => lockPaths(L, lk, r, i));
  for (const p of parts) o += `<path d="${p.body}" fill="${H.col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`;
  for (const p of parts) o += `<path d="${p.shade}" fill="${H.under}" opacity=".45"/>`;
  for (const p of parts) o += `<path d="${p.strand}" fill="none" stroke="${H.under}" stroke-width="${f(lw * 0.7)}" stroke-linecap="round" opacity=".55"/>`;
  for (const [q, p] of parts.entries()) if (p.sh && q % 2 === 0) o += `<path d="${p.sh}" fill="none" stroke="${H.hi}" stroke-width="${f(1.6 + L.shine * 2.4)}" stroke-linecap="round" opacity="${f(0.18 + L.shine * 0.25)}"/>`;
  const fl = parts.map((p) => p.fly).join(""); if (fl) o += `<path d="${fl}" fill="none" stroke="${H.col}" stroke-width="${f(lw * 0.8)}" stroke-linecap="round"/><path d="${fl}" fill="none" stroke="${lc}" stroke-width="${f(lw * 0.35)}" stroke-linecap="round" opacity=".6"/>`;
  return o;
}

/** The skull cap (front layer) and the mass behind the head (back layer), from the face's geometry. */
export function hairOn(G: any, H: Hair2, lc: string, lw0 = 1.3): { front: string; back: string } {
  const lw = lw0, B = H.back, F = H.front, vB = 6 + B.vol * 26, vF = 4 + F.vol * 18;
  const sk = (v: number, a0: number, a1: number, n = 26, cy = G.ty * 0.55) => { const rx = G.cx * 1.08 + v, ry = cy - G.top + v * 0.9, out: [number, number][] = []; for (let k = 0; k <= n; k++) { const a = lerp(a0, a1, k / n); out.push([Math.sin(a) * rx, cy - Math.cos(a) * ry]); } return out; };
  // back: a base mass (skull + fall to the length) under the clumps
  let back = "";
  if (B.base !== false) {
    const yEnd = lerp(G.cy, G.chinY + 110, Math.min(1.6, Math.max(0.1, B.len))), arc = sk(vB, -1.75, 1.75), wl = G.cx * 1.08 + vB;
    const base: [number, number][] = [...arc, [wl * 0.98, lerp(arc[arc.length - 1][1], yEnd, 0.5)], [wl * 0.86, yEnd * 0.96], [0, yEnd * 0.9], [-wl * 0.86, yEnd * 0.96], [-wl * 0.98, lerp(arc[0][1], yEnd, 0.5)]];
    back += `<path d="${cr(base, true, 0.8)}" fill="${H.under}" stroke="${lc}" stroke-width="${f(lw)}"/>`;
  }
  back = layerSVG(B, { ...H, col: H.col, under: H.under }, lc, lw, back);
  // front: the cap over the top of the head, then the fringe / side locks
  let cap = "";
  if (F.cap !== false) {
    const arc = sk(vF, -1.62, 1.62, 26, G.ty * 0.62), hl = G.top * 0.48;
    const line: [number, number][] = [[G.tx * 0.95, G.ty * 0.9], [G.tx * 0.5, hl * 0.92], [0, hl], [-G.tx * 0.5, hl * 0.92], [-G.tx * 0.95, G.ty * 0.9]];
    cap = `<path d="${cr([...arc, ...line], true, 0.85)}" fill="${H.col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>` +
      (F.shine > 0.02 ? `<path d="${cr(sk(vF - 9, -0.9, 0.55, 12, G.ty * 0.62))}" fill="none" stroke="${H.hi}" stroke-width="${f(3 + F.shine * 4)}" stroke-linecap="round" opacity="${f(0.3 + F.shine * 0.35)}"/>` : "");
  }
  const front = layerSVG(F, H, lc, lw, cap);
  const strands = H.strands && H.strands.locks.length ? layerSVG(H.strands, H, lc, lw * 0.8) : "";
  return { front, back, strands } as any;
}

/** Default lock guides from the face geometry: a fringe fanning from the parting, side locks, the back clumps. */
export function defaultGuides(G: any, part = 0.25, fringe = 0.55, sideLen = 0.75): { front: Lock[]; back: Lock[] } {
  const front: Lock[] = [], back: Lock[] = [], hl = G.top * 0.5, px = part * G.tx * 0.5, by = lerp(hl + 20, -20, fringe);
  for (let i = 0; i < 6; i++) {
    const u = i / 5, x0 = lerp(-G.tx * 0.92, G.tx * 0.92, u), s = x0 < px ? -1 : 1, d = Math.abs(x0 - px) / (G.tx * 0.9 + 1);
    const root: [number, number] = [px + s * 6 * d, G.top * 0.9], mid: [number, number] = [lerp(px, x0, 0.8) + s * 8 * d, lerp(G.top * 0.9, hl, 0.75)], tip: [number, number] = [x0 + s * (4 + 12 * d), by + 8 * Math.sin(u * Math.PI) - 20 * d * d];
    front.push({ g: [root, mid, tip], w: 2.1 - 0.5 * d });
  }
  for (const s of [-1, 1]) {
    const yE = lerp(G.cy, G.chinY + 30, sideLen);
    front.push({ g: [[s * G.tx * 0.78, G.ty - 18], [s * (G.tx * 1.04), G.ty + 20], [s * (G.cx * 1.02), lerp(G.ty + 20, yE, 0.55)], [s * (G.cx * 0.92), yE]], w: 1.6 });
    front.push({ g: [[s * G.tx * 0.55, hl - 6], [s * (G.tx * 0.98), G.ty - 30], [s * (G.cx * 1.08), G.ty + 10], [s * (G.cx * 1.06), lerp(G.ty, yE, 0.45)]], w: 1.4 });
  }
  for (let i = 0; i < 9; i++) {
    const u = i / 8, a = lerp(-1.5, 1.5, u), rx = G.cx * 1.15, x0 = Math.sin(a) * rx * 0.85, y0 = G.ty * 0.55 - Math.cos(a) * (G.ty * 0.55 - G.top) * 0.75, s = Math.sign(a) || 1, yE = G.chinY + 110 - 25 * Math.abs(a);
    back.push({ g: [[x0, y0], [x0 + s * 18 * Math.abs(a), lerp(y0, yE, 0.45)], [x0 * 0.92 + s * 10, yE]], w: 1.9 });
  }
  return { front, back };
}

export const LAYER0: HairLayer = { locks: [], shape: "wavy", wave: 0.35, waveSize: 1, curl: 0.3, frizz: 0.1, fly: 0.1, random: 0.35, seed: 7, width: 22, taper: 0.45, tip: "pointed", vol: 0.4, len: 1, shine: 0.5 };

/** One lock alone (the Lock shape gallery). */
export function lockSwatch(shape: Shape, H: Hair2, tip: Tip = "pointed", o: Partial<HairLayer> = {}): string {
  const L: HairLayer = { ...LAYER0, shape, tip, width: 26, frizz: shape === "frizzy" ? 0.8 : 0.1, fly: shape === "frizzy" ? 0.6 : 0, curl: shape === "curly" ? 0.6 : 0.3, wave: 0.6, random: 0, ...o, locks: [{ g: [[0, 0], [6, 45], [-2, 95]] }] };
  return layerSVG(L, H, "#2a1810", 1.2);
}

/** Strand paths (the 3rd layer): long thin locks drawn as flowing paths from the crown down past the shoulders. */
export function strandGuides(G: any, n = 6, len = 1): Lock[] {
  const out: Lock[] = [];
  for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2) / Math.max(1, Math.ceil(n / 2) - 1), x0 = s * G.tx * lerp(0.3, 0.85, k), y0 = G.top * lerp(0.85, 0.55, k), yE = G.chinY + len * lerp(120, 60, k);
    out.push({ g: [[x0, y0], [s * G.cx * lerp(1.0, 1.12, k), lerp(y0, G.ty, 0.6)], [s * G.cx * lerp(1.05, 1.2, k), G.cy + 10], [s * G.jx * lerp(1.15, 1.45, k), lerp(G.cy, yE, 0.6)], [s * G.jx * lerp(1.0, 1.5, k), yE]], w: 1 }); }
  return out;
}

const REL = (G, q) => [q[0] * G.cx, G.top + (G.chinY - G.top) * q[1]];
const TOREL = (G, p) => [Math.round(p[0] / G.cx * 1000) / 1000, Math.round((p[1] - G.top) / (G.chinY - G.top) * 1000) / 1000];
const SH = ['straight', 'wavy', 'curly', 'frizzy', 'spiky', 'zigzag', 'random'], TIPS = ['pointed', 'round', 'blunt', 'split', 'curl'];
// "Start from" presets: the guides' shape + each layer's settings
const PRESETS = {
  long: { fringe: 0.55, side: 0.75, part: 0.25, strands: 6, f: { shape: 'wavy', len: 1 }, s: { shape: 'wavy', len: 1 }, b: { shape: 'wavy', len: 1 } },
  'wavy long': { fringe: 0.55, side: 0.85, part: 0.3, strands: 8, f: { shape: 'wavy', wave: 0.7, len: 1 }, s: { shape: 'wavy', wave: 0.8, len: 1.1 }, b: { shape: 'wavy', wave: 0.7, len: 1.1 } },
  bob: { fringe: 0.75, side: 0.35, part: 0, strands: 0, f: { shape: 'straight', wave: 0.1, len: 1, tip: 'round' }, s: { shape: 'straight', len: 0.6 }, b: { shape: 'straight', wave: 0.1, len: 0.5, tip: 'blunt' } },
  short: { fringe: 0.35, side: 0.15, part: 0.5, strands: 0, f: { shape: 'wavy', wave: 0.2, len: 0.75, width: 18 }, s: { shape: 'wavy', len: 0.5 }, b: { shape: 'wavy', wave: 0.2, len: 0.3 } },
  curly: { fringe: 0.5, side: 0.6, part: 0, strands: 6, f: { shape: 'curly', wave: 0.6, curl: 0.6, vol: 0.7, len: 0.9 }, s: { shape: 'curly', wave: 0.6, curl: 0.6, len: 0.9 }, b: { shape: 'curly', wave: 0.6, curl: 0.6, vol: 0.8, len: 0.85 } },
  frizzy: { fringe: 0.5, side: 0.6, part: 0.2, strands: 4, f: { shape: 'frizzy', frizz: 0.8, fly: 0.6, vol: 0.7 }, s: { shape: 'frizzy', frizz: 0.7, fly: 0.5 }, b: { shape: 'frizzy', frizz: 0.8, fly: 0.6, vol: 0.9 } },
  spiky: { fringe: 0.4, side: 0.2, part: 0, strands: 0, f: { shape: 'spiky', len: 0.75, width: 26 }, s: { shape: 'spiky', len: 0.5 }, b: { shape: 'spiky', len: 0.35 } },
  random: { fringe: 0.55, side: 0.7, part: 0.4, strands: 6, f: { shape: 'random', random: 0.8 }, s: { shape: 'random', random: 0.8 }, b: { shape: 'random', random: 0.8 } },
};
const LDEF = { f: { width: 22 }, s: { width: 12, wave: 0.4, waveSize: 0.8, shine: 0.8, taper: 0.7 }, b: { width: 34 } };
export function install(FCX: any): void {
(function (X) {
'use strict';
const LOCKS = P => P.hairSys === 'locks';
X.HL_PRESETS = PRESETS; X.HL_SHAPES = SH; X.HL_TIPS = TIPS; X.hlRel = REL; X.hlToRel = TOREL;
const layerDefs = [];
for (const [p, name, key] of [['hf', 'Hair front', 'front'], ['hs', 'Strands', 'strands'], ['hb', 'Hair back', 'back']]) {
  const d = Object.assign({}, LAYER0, LDEF[p[1]]), V = P => LOCKS(P) && (P.hlLayer || 'front') === key;
  layerDefs.push(
    { h: name + ': shape', k: p + 'Shape', l: 'Lock shape', t: 's', o: SH, d: d.shape, vis: V },
    { k: p + 'Tip', l: 'Tip', t: 's', o: TIPS, d: d.tip, vis: V },
    { k: p + 'Wave', l: 'Wave', t: 'r', a: 0, b: 1, d: d.wave, lo: 'straight', hi: 'big waves', vis: V, max: 2 },
    { k: p + 'WaveSize', l: 'Wave size', t: 'r', a: 0.3, b: 2, d: d.waveSize, lo: 'small', hi: 'large', vis: V },
    { k: p + 'Curl', l: 'Curl tightness', t: 'r', a: 0, b: 1, d: d.curl, lo: 'loose', hi: 'tight', vis: V },
    { k: p + 'Frizz', l: 'Frizz', t: 'r', a: 0, b: 1, d: d.frizz, lo: 'smooth', hi: 'frizzy', vis: V },
    { k: p + 'Fly', l: 'Flyaway hairs', t: 'r', a: 0, b: 1, d: d.fly, lo: 'none', hi: 'messy', vis: V },
    { k: p + 'Rand', l: 'Random 🎲', t: 'r', a: 0, b: 1, d: d.random, lo: 'even', hi: 'wild', vis: V },
    { k: p + 'Seed', l: 'Random seed', t: 'r', a: 1, b: 99, d: d.seed, step: 1, lo: '1', hi: '99', vis: V },
    { k: p + 'Width', l: 'Lock width', t: 'r', a: 4, b: 60, d: d.width, lo: 'thin', hi: 'thick', vis: V, raw: 1 },
    { k: p + 'Taper', l: 'Taper', t: 'r', a: 0, b: 1, d: d.taper, lo: 'blunt', hi: 'sharp', vis: V },
    { k: p + 'Vol', l: 'Volume', t: 'r', a: 0, b: 1, d: d.vol, lo: 'flat', hi: 'big', vis: V },
    { k: p + 'Len', l: 'Length', t: 'r', a: 0.2, b: 2, d: d.len, lo: 'short', hi: 'long', vis: V },
    { k: p + 'Shine', l: 'Shine', t: 'r', a: 0, b: 1, d: d.shine, lo: 'matte', hi: 'glossy', vis: V },
  );
}
X.def('Hair', [
  { h: '💇 Hair system', k: 'hairSys', l: 'Hair system', t: 's', o: ['style', 'locks'], d: 'style' },
  { k: 'hlStart', l: 'Start from', t: 's', o: Object.keys(PRESETS), d: 'long', vis: LOCKS },
  { k: 'hlLayer', l: 'Edit layer', t: 's', o: ['front', 'strands', 'back'], d: 'front', vis: LOCKS },
  { k: 'hlFront', l: 'Lock pad: ✏ drag = a new lock (root → tip) · ✥ drag a dot = reshape · click a lock = pick it · ⌫ = delete it', t: 'hairpad', d: null, vis: LOCKS },
  { k: 'hlStrands', l: 'strand locks', t: 'lashdata', d: null, vis: () => false },
  { k: 'hlBack', l: 'back locks', t: 'lashdata', d: null, vis: () => false },
  { k: 'hlMirror', l: 'New locks', t: 's', o: ['mirrored', 'one side'], d: 'mirrored', vis: LOCKS },
  ...layerDefs,
]);
const layerOf = (P, p) => ({ shape: P[p + 'Shape'], tip: P[p + 'Tip'], wave: P[p + 'Wave'], waveSize: P[p + 'WaveSize'], curl: P[p + 'Curl'], frizz: P[p + 'Frizz'], fly: P[p + 'Fly'], random: P[p + 'Rand'], seed: P[p + 'Seed'], width: P[p + 'Width'], taper: P[p + 'Taper'], vol: P[p + 'Vol'], len: P[p + 'Len'], shine: P[p + 'Shine'] });
/** The guides of each layer in face coordinates: the lock pad's own (relative) or the preset's. */
X.hlGuides = function (P, G) {
  const pr = PRESETS[P.hlStart] || PRESETS.long, d = defaultGuides(G, pr.part, pr.fringe, pr.side), st = strandGuides(G, pr.strands, 1);
  const own = (a, def) => (Array.isArray(a) ? a.map(l => Object.assign({}, l, { g: l.g.map(q => REL(G, q)) })) : def);
  return { front: own(P.hlFront, d.front), strands: own(P.hlStrands, st), back: own(P.hlBack, d.back) };
};
/** The preset's guides as relative points (the lock pad starts editing from them). */
X.hlPresetRel = function (P, G, key) { const g = X.hlGuides(Object.assign({}, P, { hlFront: null, hlStrands: null, hlBack: null }), G)[key]; return g.map(l => Object.assign({}, l, { g: l.g.map(p => TOREL(G, p)) })); };
/** The 3 hair layers for the render: { back, front, strands }. */
X.hairLocks = function (P, G, lc) {
  const LN = X.ln(P, 'hair', lc, 0.8 + P.outline * 1.8), col = P.hairCol, gd = X.hlGuides(P, G);
  const H = { col, under: X.adj(col, -0.12, 0, 0.02), hi: P.hairHi || X.adj(col, 0.15, 0, -0.02),
    front: Object.assign(layerOf(P, 'hf'), { locks: gd.front }), back: Object.assign(layerOf(P, 'hb'), { locks: gd.back }), strands: Object.assign(layerOf(P, 'hs'), { locks: gd.strands }) };
  return hairOn(G, H, LN.c, Math.max(0.001, LN.w));
};
/** "Start from": the preset's settings for every layer (guides back to the preset's). */
X.hlApplyPreset = function (P, name) {
  const pr = PRESETS[name] || PRESETS.long; P.hlStart = name; P.hlFront = P.hlStrands = P.hlBack = null;
  for (const [p, k] of [['hf', 'f'], ['hs', 's'], ['hb', 'b']]) { const d = Object.assign({}, LAYER0, LDEF[k], pr[k]); for (const [a, b] of [['Shape', 'shape'], ['Tip', 'tip'], ['Wave', 'wave'], ['WaveSize', 'waveSize'], ['Curl', 'curl'], ['Frizz', 'frizz'], ['Fly', 'fly'], ['Rand', 'random'], ['Seed', 'seed'], ['Width', 'width'], ['Taper', 'taper'], ['Vol', 'vol'], ['Len', 'len'], ['Shine', 'shine']]) P[p + a] = d[b]; }
  return P;
};
})(FCX);
}
