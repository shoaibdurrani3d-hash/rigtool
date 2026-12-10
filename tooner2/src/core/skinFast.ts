// The bone skin's blend at a point, fast (owner 2026-12-11: the spring demo played at 9-22 fps - the bend mesh called this for up to
// 112 x 112 points per part every frame). Same result as the plain loop (inverse-distance weights 1 / (d + eps)^k over each bone's rest
// segment, blending each bone's rest -> posed matrix), but: the segments are prepared once per skin (head, direction, 1 / length^2),
// identical neighbouring entries (a pin is 4 copies) count once with their multiplicity, sqrt instead of Math.hypot, and the weights are
// taken relative to the nearest bone ((dmin / d)^k: no huge numbers).
interface Prep { n: number; f: Float64Array; d: Float64Array }
const preps = new WeakMap<object, Prep>();
function prep(b: number[], key: object): Prep {
  let P = preps.get(key); if (P) return P;
  const at: number[] = [], mul: number[] = [];
  for (let o = 0; o + 9 < b.length; o += 10) { const l = at.length - 1; if (l >= 0) { const p = at[l]; let same = true; for (let j = 0; j < 10 && same; j++) same = b[o + j] === b[p + j]; if (same) { mul[l]++; continue; } } at.push(o); mul.push(1); }
  const n = at.length, f = new Float64Array(n * 12);
  for (let i = 0; i < n; i++) { const o = at[i], q = i * 12, hx = b[o + 6], hy = b[o + 7], vx = b[o + 8] - hx, vy = b[o + 9] - hy;
    f[q] = b[o]; f[q + 1] = b[o + 1]; f[q + 2] = b[o + 2]; f[q + 3] = b[o + 3]; f[q + 4] = b[o + 4]; f[q + 5] = b[o + 5]; f[q + 6] = hx; f[q + 7] = hy; f[q + 8] = vx; f[q + 9] = vy; f[q + 10] = 1 / (vx * vx + vy * vy || 1e-9); f[q + 11] = mul[i]; }
  P = { n, f, d: new Float64Array(n) }; preps.set(key, P); return P;
}
// where the skin puts point (x, y); key = the object that owns b (its preparation is cached on it - b must not change afterwards)
export function skinBlend(b: number[], k: number, eps: number, x: number, y: number, key: object): [number, number] {
  const P = prep(b, key), f = P.f, d = P.d, n = P.n; if (!n) return [x, y]; let dmin = Infinity;
  for (let i = 0; i < n; i++) { const q = i * 12, px = x - f[q + 6], py = y - f[q + 7], vx = f[q + 8], vy = f[q + 9]; let u = (px * vx + py * vy) * f[q + 10]; u = u < 0 ? 0 : u > 1 ? 1 : u;
    const ex = px - vx * u, ey = py - vy * u, dd = Math.sqrt(ex * ex + ey * ey) + eps; d[i] = dd; if (dd < dmin) dmin = dd; }
  let ox = 0, oy = 0, s = 0;
  for (let i = 0; i < n; i++) { const q = i * 12, wt = Math.pow(dmin / d[i], k) * f[q + 11]; s += wt; ox += wt * (f[q] * x + f[q + 2] * y + f[q + 4]); oy += wt * (f[q + 1] * x + f[q + 3] * y + f[q + 5]); }
  return s > 0 ? [ox / s, oy / s] : [x, y];
}
