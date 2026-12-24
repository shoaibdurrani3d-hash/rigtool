// Character Creator: small 2D outline helpers shared by the creator's drawing (draw.ts), the clothes (clothes.ts) and the rig (toRig.ts).
// Every helper returns a FIXED number of points for the same input sizes, so a drawing has the same points in every key view (morphs).
export type P2 = [number, number];

export const area = (P: P2[]) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
/** one winding for every outline (overlapping pieces of one shape add up) */
export const ccw = (P: P2[]): P2[] => (area(P) < 0 ? P.slice().reverse() : P);
/** Catmull-Rom through closed points (as geom3.smooth draws them), k samples per span: a polygon that looks like the smooth outline */
export function dense(P: P2[], k = 4): P2[] {
  const n = P.length, g = (i: number) => P[(i + n) % n], out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2), c1: P2 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2: P2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    for (let s = 0; s < k; s++) { const t = s / k, u = 1 - t; out.push([u * u * u * p1[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p2[0], u * u * u * p1[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p2[1]]); }
  }
  return out;
}
/** a closed outline resampled to n points evenly along it (a fixed count in every view: it morphs point to point) */
export function resample(P: P2[], n: number): P2[] {
  if (P.length < 2) { const c = P[0] ?? [0, 0]; return Array.from({ length: n }, () => [c[0], c[1]] as P2); }
  const L: number[] = [0]; for (let i = 1; i <= P.length; i++) { const a = P[i - 1], b = P[i % P.length]; L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const tot = L[L.length - 1] || 1, out: P2[] = []; let j = 0;
  for (let i = 0; i < n; i++) { const d = (i / n) * tot; while (j < P.length - 1 && L[j + 1] < d) j++; const a = P[j], b = P[(j + 1) % P.length], u = (d - L[j]) / Math.max(1e-9, L[j + 1] - L[j]); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  return out;
}
/** the part of a polygon below the line y = y0 (screen y down) */
export function below(P: P2[], y0: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ia = a[1] >= y0, ib = b[1] >= y0;
    if (ia) out.push(a);
    if (ia !== ib) { const u = (y0 - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * u, y0]); }
  }
  return out;
}
/** the part of a polygon above the line y = y0 */
export function above(P: P2[], y0: number): P2[] { return below(P.map((p) => [p[0], -p[1]] as P2), -y0).map((p) => [p[0], -p[1]] as P2); }
/** the horizontal slice y1..y2 of a polygon (a stripe / belt / band on a turning body: horizontal rings stay horizontal in every view) */
export const slice = (P: P2[], y1: number, y2: number): P2[] => above(below(P, y1), y2);
/** the cut line of `below` (its two ends on y = y0), or a point when the outline does not reach the line */
export function cutLine(P: P2[], y0: number): P2[] {
  const on = below(P, y0).filter((p) => Math.abs(p[1] - y0) < 1e-6);
  if (on.length < 2) { const c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length] as P2, [0, 0] as P2); return [c, [c[0], c[1]]]; }
  const xs = on.map((p) => p[0]); return [[Math.min(...xs), y0], [Math.max(...xs), y0]];
}
/** a tapered tube along screen points from fraction t0 to t1 of its length, round at both ends, as ONE closed outline (fixed point count) */
export function capsule(pts: P2[], W: number[], t0: number, t1: number, N = 12, K = 7, flatEnd = false, flatStart = false): P2[] {
  const L: number[] = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1] || 1e-9;
  const at = (t: number): { p: P2; w: number; d: P2 } => {
    const d = Math.max(0, Math.min(1, t)) * tot; let i = 0; while (i < pts.length - 2 && L[i + 1] < d) i++;
    const a = pts[i], b = pts[i + 1], sl = Math.max(1e-9, L[i + 1] - L[i]), u = Math.max(0, Math.min(1, (d - L[i]) / sl)), dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy);
    return { p: [a[0] + dx * u, a[1] + dy * u], w: W[i] + (W[i + 1] - W[i]) * u, d: m > 1e-9 ? [dx / m, dy / m] : [0, 1] };
  };
  const S = Array.from({ length: N + 1 }, (_, i) => at(t0 + ((t1 - t0) * i) / N)), left: P2[] = [], right: P2[] = [];
  for (const q of S) { const r = q.w / 2, nx = -q.d[1], ny = q.d[0]; left.push([q.p[0] + nx * r, q.p[1] + ny * r]); right.push([q.p[0] - nx * r, q.p[1] - ny * r]); }
  const cap = (q: (typeof S)[0], back: boolean): P2[] => { const r = q.w / 2, s = back ? -1 : 1, nx = -q.d[1] * s, ny = q.d[0] * s, tx = q.d[0] * s, ty = q.d[1] * s, o: P2[] = [];
    for (let j = 1; j < K; j++) { const th = (j / K) * Math.PI; o.push([q.p[0] + r * (Math.cos(th) * nx + Math.sin(th) * tx), q.p[1] + r * (Math.cos(th) * ny + Math.sin(th) * ty)]); } return o; };
  // flatEnd (sleeves, trouser legs): cut straight across at t1 (the same number of points, laid on the cut, so it still morphs)
  const end = flatEnd ? Array.from({ length: K - 1 }, (_, j) => { const u = (j + 1) / K, a = left[N], b = right[N]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] as P2; }) : cap(S[N], false);
  const start = flatStart ? Array.from({ length: K - 1 }, (_, j) => { const u = (j + 1) / K, a = right[0], b = left[0]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] as P2; }) : cap(S[0], true);
  return ccw([...left, ...end, ...right.reverse(), ...start]);
}
/** colour mixed toward white (k > 0) or black (k < 0) */
export function shade(hex: string, k: number): string {
  const h = hex.length === 4 ? "#" + [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(0, 7), v = parseInt(h.slice(1), 16);
  if (!Number.isFinite(v)) return hex;
  const t = k < 0 ? 0 : 255, a = Math.min(1, Math.abs(k)), m = (c: number) => Math.round(c + (t - c) * a);
  return "#" + ((1 << 24) + (m(v >> 16) << 16) + (m((v >> 8) & 255) << 8) + m(v & 255)).toString(16).slice(1);
}
/** Catmull-Rom through OPEN points (ends kept), k samples per span (+ the last point) */
export function denseOpen(P: P2[], k = 4): P2[] {
  const n = P.length, g = (i: number) => P[Math.max(0, Math.min(n - 1, i))], out: P2[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2), c1: P2 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2: P2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    for (let s = 0; s < k; s++) { const t = s / k, u = 1 - t; out.push([u * u * u * p1[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p2[0], u * u * u * p1[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p2[1]]); }
  }
  out.push(P[n - 1]);
  return out;
}
/** an outline from silhouettePts (right side down, left side up) with each side smoothed on its own: flat top and bottom, no overshoot */
export function sidesSmooth(P: P2[], k = 4): P2[] { const h = P.length / 2; return [...denseOpen(P.slice(0, h), k), ...denseOpen(P.slice(h), k)]; }
/** the two sides of a tapered tube from fraction t0 to t1 of its length (N + 1 points each; no round ends): a band round a limb */
export function tubeSides(pts: P2[], W: number[], t0: number, t1: number, N = 6): { left: P2[]; right: P2[] } {
  const L: number[] = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1] || 1e-9, left: P2[] = [], right: P2[] = [];
  for (let k = 0; k <= N; k++) {
    const d = Math.max(0, Math.min(1, t0 + ((t1 - t0) * k) / N)) * tot; let i = 0; while (i < pts.length - 2 && L[i + 1] < d) i++;
    const a = pts[i], b = pts[i + 1], u = Math.max(0, Math.min(1, (d - L[i]) / Math.max(1e-9, L[i + 1] - L[i]))), dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
    const p: P2 = [a[0] + dx * u, a[1] + dy * u], r = (W[i] + (W[i + 1] - W[i]) * u) / 2, nx = -dy / m, ny = dx / m;
    left.push([p[0] + nx * r, p[1] + ny * r]); right.push([p[0] - nx * r, p[1] - ny * r]);
  }
  return { left, right };
}

// ---- colour pieces that share their outline's points (owner 2026-12-23: "ghost outlines" while turning) ----
// The rig blends each drawing point by point between the 5 drawn views. A colour piece resampled on its own (the top above the hem,
// a sleeve) lies on its outline only in those views; in between it drifts off it by a few pixels: a light gap inside the line or a
// sliver of colour outside it. These pieces are the OUTLINE'S OWN points instead, with the points outside the piece slid onto its cut:
// the same number of points in every view and the same points where they share the edge, so piece and outline blend together exactly.
const crossX = (P: P2[], y: number): number[] => {
  const xs: number[] = [];
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); }
  return xs;
};
/** the part of closed outline P between heights ya and yb (y down), as P's own points: a point above ya goes to the nearest place
 *  where P crosses ya, one below yb to where it crosses yb */
export function yBand(P: P2[], ya: number, yb: number): P2[] {
  const xa = crossX(P, ya), xb = crossX(P, yb), near = (xs: number[], x: number) => xs.reduce((m, v) => (Math.abs(v - x) < Math.abs(m - x) ? v : m), xs[0]);
  return P.map((p) => (p[1] < ya && xa.length ? [near(xa, p[0]), ya] : p[1] > yb && xb.length ? [near(xb, p[0]), yb] : [p[0], p[1]]) as P2);
}
/** the part of a capsule (as capsule(pts, W, 0, 1, N, K)) between fractions ta and tb along it, as the full capsule's own points: points
 *  before ta / after tb go onto the cut there (an end that is cut is flat); capsuleBand(.., 0, 1) is the whole capsule */
export function capsuleBand(pts: P2[], W: number[], ta: number, tb: number, N = 12, K = 7): P2[] {
  const L: number[] = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1] || 1e-9;
  const at = (t: number) => {
    const d = Math.max(0, Math.min(1, t)) * tot; let i = 0; while (i < pts.length - 2 && L[i + 1] < d) i++;
    const a = pts[i], b = pts[i + 1], sl = Math.max(1e-9, L[i + 1] - L[i]), u = Math.max(0, Math.min(1, (d - L[i]) / sl)), dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy);
    const p: P2 = [a[0] + dx * u, a[1] + dy * u], w = W[i] + (W[i + 1] - W[i]) * u, dd: P2 = m > 1e-9 ? [dx / m, dy / m] : [0, 1], r = w / 2, nx = -dd[1], ny = dd[0];
    return { p, r, d: dd, l: [p[0] + nx * r, p[1] + ny * r] as P2, rt: [p[0] - nx * r, p[1] - ny * r] as P2 };
  };
  const raw = (ta1: number, tb1: number): P2[] => {
  const A = at(ta1), B = at(tb1), left: P2[] = [], right: P2[] = [];
  for (let i = 0; i <= N; i++) { const u = i / N, q = u < ta1 ? A : u > tb1 ? B : at(u); left.push(q.l); right.push(q.rt); }
  const cap = (q: ReturnType<typeof at>, back: boolean): P2[] => { const s = back ? -1 : 1, nx = -q.d[1] * s, ny = q.d[0] * s, tx = q.d[0] * s, ty = q.d[1] * s, o: P2[] = [];
    for (let j = 1; j < K; j++) { const th = (j / K) * Math.PI; o.push([q.p[0] + q.r * (Math.cos(th) * nx + Math.sin(th) * tx), q.p[1] + q.r * (Math.cos(th) * ny + Math.sin(th) * ty)]); } return o; };
  const flat = (a: P2, b: P2) => Array.from({ length: K - 1 }, (_, j) => { const u = (j + 1) / K; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] as P2; });
  const end = tb1 < 1 ? flat(B.l, B.rt) : cap(at(1), false), start = ta1 > 0 ? flat(A.rt, A.l) : cap(at(0), true);
  return [...left, ...end, ...right.reverse(), ...start];
  };
  // one turning direction, decided by the WHOLE capsule (so every band of it runs the same way as its outline, point for point)
  const ta1 = Math.max(0, Math.min(1, ta)), tb1 = Math.max(ta1, Math.min(1, tb)), out = raw(ta1, tb1);
  return area(raw(0, 1)) < 0 ? out.reverse() : out;
}
/** a limb's joints and widths as a smooth curve through them (no straight pieces with corners at the elbow / knee); the ends stay */
export function smoothLimb(pts: P2[], W: number[], k = 5): { pts: P2[]; W: number[] } {
  const n = pts.length, cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), at = <T,>(l: T[], i: number) => l[Math.max(0, Math.min(n - 1, i))], P: P2[] = [], O: number[] = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < (i === n - 2 ? k + 1 : k); j++) { const t = j / k, [a, b, c, d] = [at(pts, i - 1), at(pts, i), at(pts, i + 1), at(pts, i + 2)];
    P.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t)]); O.push(Math.max(0.5, cr(at(W, i - 1), W[i], W[i + 1], at(W, i + 2), t))); }
  return { pts: P, W: O };
}
