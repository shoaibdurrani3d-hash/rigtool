// Lightning (F1): one bolt = a channel from A to B that breaks again and again at its middle (every half again half as much), with branches that leave it,
// run on by themselves and die out. Out: line pieces, 8 numbers each: x0 y0 x1 y1, half width at both ends, strength, how far along (0..1).
// Same seed = same bolt, so any frame can be drawn on its own; the pieces are drawn sharp at any zoom (render/realFx.ts).
export interface BoltOpt { ax: number; ay: number; bx: number; by: number; w: number; I: number; jag: number; fork: number; bow: number; grow: number; sway: number; px: number }
type Rnd = (i: number, c: number) => number;
const MAX = 5200;
export function boltSegs(out: number[], q: BoltOpt, rnd: Rnd, id = 0, deep = 0, from = 0, span = 1): void {
  const dx = q.bx - q.ax, dy = q.by - q.ay, L = Math.hypot(dx, dy); if (L < 2 || q.I <= 0.004 || out.length > MAX * 8) return;
  const n = Math.max(2, Math.min(8, Math.ceil(Math.log2(L / (deep ? 11 : 13) / q.px)))), N = 1 << n, X = new Float32Array(N + 1), Y = new Float32Array(N + 1), nx = -dy / L, ny = dx / L; X[0] = q.ax; Y[0] = q.ay; X[N] = q.bx; Y[N] = q.by;
  for (let s = N, l = 0; s > 1; s >>= 1, l++) for (let i = s >> 1; i < N; i += s) {      // the middle of every piece moves to the side, now and then a lot
    const h = s >> 1, a = i - h, b = i + h, k = id * 977 + i, g = rnd(k, 1) + rnd(k, 2) - 1, big = rnd(k, 3) < 0.16 ? 1.8 : 1, D = Math.hypot(X[b] - X[a], Y[b] - Y[a]), o = D * q.jag * (l === 0 ? 0.28 : 0.42) * g * big + (l < 4 ? q.sway * D * 0.10 * Math.sin(q.sway * 9.1 + k * 2.4) : 0) + (l === 0 ? q.bow * L * 0.5 : 0), al = (rnd(k, 4) - 0.5) * 0.32 * q.jag;
    const ux = (X[b] - X[a]) / (D || 1), uy = (Y[b] - Y[a]) / (D || 1); X[i] = (X[a] + X[b]) / 2 + (l ? -uy : nx) * o + ux * al * D; Y[i] = (Y[a] + Y[b]) / 2 + (l ? ux : ny) * o + uy * al * D;
  }
  if (q.bow) for (let i = 1; i < N; i++) { const s = i / N, e = (4 * s * (1 - s) - (s < 0.5 ? 2 * s : 2 - 2 * s)) * q.bow * L * 0.5; X[i] += nx * e; Y[i] += ny * e; }      // the bend is a curve, not a corner
  const end = Math.min(1, q.grow) * N; for (let i = 0; i < N && i < end; i++) {
    const f = Math.min(1, end - i), s = i / N, s1 = (i + f) / N, tp = (v: number) => (deep ? 1 - v * 0.85 : 1 - v * 0.25) * (q.grow < 1 ? Math.min(1, (q.grow - v) * 7 + 0.12) : 1), fl = 0.82 + 0.36 * rnd(id * 977 + i, 8);
    out.push(X[i], Y[i], X[i] + (X[i + 1] - X[i]) * f, Y[i] + (Y[i + 1] - Y[i]) * f, q.w * tp(s) * fl, q.w * tp(s1) * fl, q.I * (deep ? 1 - s * 0.55 : 1), from + s * span);
  }
  if (deep > 2 || q.fork <= 0) return; const step = Math.max(1, N >> (deep ? 3 : 4));
  for (let i = step; i < N; i += step) {      // branches lean forward and get shorter toward the end
    const k = id * 977 + i, s = i / N; if (rnd(k, 5) > q.fork * (deep ? 0.30 : 0.46) || q.grow < s) continue; const side = rnd(k, 6) < 0.5 ? -1 : 1, a = Math.atan2(dy, dx) + side * (0.30 + 0.62 * rnd(k, 7)), l = L * (1 - s * 0.75) * (0.13 + 0.42 * rnd(k, 9) ** 1.6);
    boltSegs(out, { ...q, ax: X[i], ay: Y[i], bx: X[i] + Math.cos(a) * l, by: Y[i] + Math.sin(a) * l, w: q.w * (0.34 + 0.22 * rnd(k, 10)), I: q.I * (0.34 + 0.30 * rnd(k, 11)), bow: 0, grow: Math.min(1, ((q.grow - s) * L) / l), jag: q.jag * 1.05, fork: q.fork * 0.85 }, rnd, id * 31 + i + 1, deep + 1, from + s * span, (l / L) * span);
  }
}
