// Plants that grow (F1): a stem runs out from its root step by step, bends, sways in the wind, puts out branches, leaves and flowers behind its tip.
// Out: 12 numbers per piece: x0 y0 x1 y1, a b (half widths / width / size, open), kind (0 stem · 1 leaf · 2 flower), own number, colour r g b, how deep it lies.
// Same seed = same plant; only "grow" and "sway" change from frame to frame.
export interface PlantOpt { x: number; y: number; a: number; len: number; w: number; curl: number; fork: number; leaves: number; leaf: number; flowers: number; thorns: number; up: number; grow: number; sway: number; at: number; c: number[][]; vary: number }
type Rnd = (i: number, c: number) => number;
const MAX = 4200, STEP = [30, 18, 11, 7];
const tint = (c: number[], k: number, w = 0) => [Math.max(0, c[0] * k + w), Math.max(0, c[1] * k), Math.max(0, c[2] * k - w)];
// stems, then leaves, then flowers: three lists, so what grows on a stem lies in front of it
export function plantSegs(S: number[], L: number[], F: number[], q: PlantOpt, rnd: Rnd, id = 0, deep = 0, from = 0): void {
  const N = STEP[Math.min(3, deep)], st = q.len / N, reach = q.grow - from; if (reach <= 0 || q.len < 2 || (S.length + L.length + F.length) / 12 > MAX) return;
  let x = q.x, y = q.y, a = q.a, k1 = 0; const c0 = tint(q.c[0], 1 + q.vary * (rnd(id, 1) - 0.5) * 0.7), end = Math.min(q.len, reach), side0 = rnd(id, 2) < 0.5 ? -1 : 1;
  for (let i = 0; i < N; i++) {
    const s = i / N, d = s * q.len; if (d >= end) break; const f = Math.min(1, (end - d) / st); k1 = k1 * 0.7 + (rnd(id * 131 + i, 3) - 0.5) * 0.30;
    a += (k1 * (deep ? 1.2 : 1) + q.curl * (0.4 + 2.2 * s * s) * 0.9) * (30 / N) * 0.16 + Math.atan2(Math.sin(-Math.PI / 2 - a), Math.cos(-Math.PI / 2 - a)) * q.up * 0.09 * (30 / N) * 0.5;
    const b = a + q.sway * s * (0.5 + 0.5 * Math.sin(q.at * 1.7 + id * 1.3 - s * 1.6 + q.x * 0.004)) , x1 = x + Math.cos(b) * st * f, y1 = y + Math.sin(b) * st * f, tp = (v: number) => q.w * Math.pow(Math.max(0, 1 - v), q.fork > 0 && deep < 2 ? 0.75 : 0.62) * Math.min(1, 0.10 + (reach - v * q.len) / Math.max(20, q.len * 0.55)) * (q.fork > 0 && !deep ? 1 + 0.55 * Math.exp(-v * 16) : 1) + 0.35;
    S.push(x, y, x1, y1, tp(s), tp(s + f / N), 0, rnd(id * 131 + i, 4), c0[0], c0[1], c0[2], deep);
    const age = reach - d, k = id * 131 + i, sd = (i % 2 ? 1 : -1) * side0;
    if (q.thorns > 0 && i > 1 && rnd(k, 5) < q.thorns * 0.75) { const t = b + sd * (1.15 + 0.4 * rnd(k, 6)), l = tp(s) * (1.6 + 1.6 * rnd(k, 7)) * Math.min(1, age / (q.len * 0.12)); S.push(x, y, x + Math.cos(t) * (l + tp(s)), y + Math.sin(t) * (l + tp(s)), tp(s) * 0.62, 0.2, 0, rnd(k, 8), c0[0] * 0.9, c0[1] * 0.9, c0[2] * 0.9, deep); }
    if (q.leaves > 0 && (q.fork > 0 ? deep >= 1 : i > 1)) for (let m = 0; m < 2; m++) if (rnd(k, 10 + m * 7) < q.leaves * (deep ? 0.85 : 0.6)) { const g = Math.min(1, age / (q.len * (deep ? 0.6 : 0.22) + q.leaf)), e = 1 - (1 - g) ** 3, t = b + (m ? -sd : sd) * (0.55 + 0.6 * rnd(k, 11 + m * 7)) + q.sway * 0.8 * Math.sin(q.at * 3.1 + k), l = q.leaf * (0.6 + 0.7 * rnd(k, 12 + m * 7)) * e * (deep ? 1 : 1 - s * 0.45); if (l > 1.2) { const cc = tint(q.c[1], 1 + q.vary * (rnd(k, 13 + m * 7) - 0.5) * 1.1, q.vary * (rnd(k, 14 + m * 7) - 0.5) * 0.16); L.push(x, y, x + Math.cos(t) * l, y + Math.sin(t) * l, l * (0.24 + 0.16 * rnd(k, 15 + m * 7)), rnd(k, 16 + m * 7), 1, rnd(k, 16 + m * 7), cc[0], cc[1], cc[2], rnd(k, 17 + m * 7)); } }
    if (q.fork > 0 && deep < 3 && s > (deep ? 0.18 : 0.26) && rnd(k, 30) < q.fork * (deep ? 0.42 : 0.40)) { const l = q.len * (0.62 - 0.30 * s) * (0.65 + 0.5 * rnd(k, 31)), t = b + (rnd(k, 32) < 0.5 ? -1 : 1) * (0.42 + 0.5 * rnd(k, 33)); plantSegs(S, L, F, { ...q, x, y, a: t, len: l, w: tp(s) * 0.62, curl: q.curl * (rnd(k, 34) - 0.3), fork: q.fork * 0.95, thorns: q.thorns * 0.6 }, rnd, id * 37 + i + 1, deep + 1, from + d); }
    x = x1; y = y1;
  }
  if (q.flowers > 0 && reach > q.len * 0.92 && rnd(id, 40) < q.flowers) { const o = Math.min(1, (reach - q.len * 0.92) / (q.len * 0.45)), cc = tint(q.c[2], 1 + q.vary * (rnd(id, 41) - 0.5) * 0.5, q.vary * (rnd(id, 42) - 0.5) * 0.14); F.push(x, y, x, y, q.leaf * (0.55 + 0.35 * rnd(id, 43)), o, 2, rnd(id, 44), cc[0], cc[1], cc[2], a); }
}
