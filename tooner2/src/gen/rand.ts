// Deterministic randomness for generators: seeded RNG, value noise / fBm, and blue-noise (Poisson disc) placement with a variable radius.
export type R = () => number;
export const rng = (seed: number): R => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const range = (r: R, a: number, b: number) => a + (b - a) * r();
export const pick = <T,>(r: R, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

const hash = (x: number, y: number, s: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const sm = (f: number) => f * f * (3 - 2 * f);
export function noise2(x: number, y: number, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j);
  return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
}
export function fbm2(x: number, y: number, s = 0, oct = 4) { let a = 0, w = 0.5, t = 0; for (let o = 0; o < oct; o++) { a += w * noise2(x, y, s + o * 31); t += w; x *= 2.03; y *= 2.03; w *= 0.5; } return a / t; }
export const fbm1 = (x: number, s = 0, oct = 4) => fbm2(x, 0.5, s, oct);

// Bridson Poisson-disc sampling in a box; rad(x, y) = the wanted spacing there (smaller far away = denser). Blue noise: even but never a grid.
export function poisson(r: R, x0: number, y0: number, x1: number, y1: number, rad: (x: number, y: number) => number, max = 3000, tries = 18): [number, number][] {
  const W = x1 - x0, H = y1 - y0;
  if (W <= 0 || H <= 0) return [];
  let rMin = Infinity, rMax = 0;
  for (let k = 0; k <= 8; k++) for (let q = 0; q <= 8; q++) { const v = rad(x0 + (W * k) / 8, y0 + (H * q) / 8); rMin = Math.min(rMin, v); rMax = Math.max(rMax, v); }
  rMin = Math.max(rMin, Math.sqrt((W * H) / (max * 1.6)));      // never more cells than needed for `max` points
  const cell = rMin / Math.SQRT2, gw = Math.ceil(W / cell) + 1, gh = Math.ceil(H / cell) + 1, grid = new Int32Array(gw * gh).fill(-1);
  const pts: [number, number][] = [], rs: number[] = [], active: number[] = [], reach = Math.ceil(rMax / cell) + 1;
  const ok = (x: number, y: number, rr: number) => {
    if (x < x0 || x >= x1 || y < y0 || y >= y1) return false;
    const gx = Math.floor((x - x0) / cell), gy = Math.floor((y - y0) / cell);
    for (let j = Math.max(0, gy - reach); j <= Math.min(gh - 1, gy + reach); j++) for (let i = Math.max(0, gx - reach); i <= Math.min(gw - 1, gx + reach); i++) {
      const id = grid[j * gw + i]; if (id < 0) continue;
      const need = (rr + rs[id]) / 2, dx = pts[id][0] - x, dy = pts[id][1] - y;
      if (dx * dx + dy * dy < need * need) return false;
    }
    return true;
  };
  const add = (x: number, y: number, rr: number) => { const id = pts.length; pts.push([x, y]); rs.push(rr); active.push(id); const gi = Math.floor((y - y0) / cell) * gw + Math.floor((x - x0) / cell); if (grid[gi] < 0) grid[gi] = id; };
  // a few seeds spread over the box so thin wide areas fill evenly
  const nSeed = Math.max(1, Math.round(W / Math.max(H, rMax * 2)));
  for (let s = 0; s < nSeed; s++) { const x = x0 + (W * (s + r())) / nSeed, y = y0 + r() * H, rr = Math.max(rMin, rad(x, y)); if (ok(x, y, rr)) add(x, y, rr); }
  while (active.length && pts.length < max) {
    const ai = Math.floor(r() * active.length), p = pts[active[ai]], pr = rs[active[ai]];
    let found = false;
    for (let t = 0; t < tries; t++) {
      const a = r() * Math.PI * 2, d = pr * (1 + r()), x = p[0] + Math.cos(a) * d, y = p[1] + Math.sin(a) * d;
      if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
      const rr = Math.max(rMin, rad(x, y));
      if (ok(x, y, rr)) { add(x, y, rr); found = true; break; }
    }
    if (!found) { active[ai] = active[active.length - 1]; active.pop(); }
  }
  return pts;
}
