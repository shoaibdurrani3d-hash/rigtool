// Morph-ready outlines. Every drawing of a face feature (its rest shape and each
// pose: angry, closed, smile...) is turned into a dense outline with the SAME
// number of points, matched point for point (closed shapes are rotated and
// reversed to line up with the rest shape). Blending is then a straight mix of
// point positions: no handles to twist, no corners rounded off, no popping.
import type { VPath, P2 } from "../vector/geom";
import { flatten } from "../vector/geom";

export const DENSE_CLOSED = 144, DENSE_OPEN = 72;
const area = (pts: P2[]) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

// evenly spaced points along a path (arc length)
export function samplePath(p: VPath, n = p.closed ? DENSE_CLOSED : DENSE_OPEN): P2[] {
  const f = flatten(p, 0.25);
  if (f.pts.length < 2) return Array.from({ length: n }, () => [f.pts[0]?.x ?? 0, f.pts[0]?.y ?? 0] as P2);
  const L = f.length || 1, out: P2[] = [];
  const m = p.closed ? n : n - 1;
  let j = 1;
  for (let i = 0; i < n; i++) {
    const d = (i / m) * L;
    while (j < f.pts.length - 1 && f.pts[j].d < d) j++;
    const a = f.pts[j - 1], b = f.pts[j], w = Math.max(0, Math.min(1, (d - a.d) / Math.max(1e-9, b.d - a.d)));
    out.push([a.x + (b.x - a.x) * w, a.y + (b.y - a.y) * w]);
  }
  return out;
}
export const toPath = (pts: P2[], closed: boolean): VPath => ({ closed, nodes: pts.map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 })) });
export const ptsOf = (p: VPath): P2[] => p.nodes.map((n) => [n.x, n.y]);

// line up `b` with `a` (same count): same winding, best starting point / direction
export function align(a: P2[], b: P2[], closed: boolean): P2[] {
  const n = a.length;
  if (!closed) {
    const fwd = d2(a[0], b[0]) + d2(a[n - 1], b[n - 1]), rev = d2(a[0], b[n - 1]) + d2(a[n - 1], b[0]);
    return rev < fwd ? b.slice().reverse() : b;
  }
  let c = b;
  if (Math.sign(area(a)) !== Math.sign(area(b)) && Math.abs(area(b)) > 1e-6) c = b.slice().reverse();
  let best = 0, bs = Infinity;
  for (let s = 0; s < n; s++) { let t = 0; for (let k = 0; k < n; k += 2) { t += d2(a[k], c[(k + s) % n]); if (t > bs) break; } if (t < bs) { bs = t; best = s; } }
  return best ? c.map((_, k) => c[(k + best) % n]) : c;
}
const d2 = (p: P2, q: P2) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;

// a variable-width line (brows, lip lines, closed eyes): centreline -> filled outline
export function taper(center: P2[], width: (u: number) => number, closed = false): P2[] {
  const n = center.length, L: P2[] = [], R: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = center[Math.max(0, i - 1)], b = center[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const w = width(i / (n - 1)) / 2;
    L.push([center[i][0] - ty * w, center[i][1] + tx * w]); R.push([center[i][0] + ty * w, center[i][1] - tx * w]);
  }
  void closed;
  return [...L, ...R.reverse()];
}
// points on a cubic bezier
export function cubic(p0: P2, c0: P2, c1: P2, p1: P2, n: number): P2[] {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), m = 1 - t;
    return [m * m * m * p0[0] + 3 * m * m * t * c0[0] + 3 * m * t * t * c1[0] + t * t * t * p1[0], m * m * m * p0[1] + 3 * m * m * t * c0[1] + 3 * m * t * t * c1[1] + t * t * t * p1[1]] as P2;
  });
}
export const pathD = (pts: P2[], closed = true) => pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(2) + " " + p[1].toFixed(2)).join("") + (closed ? "Z" : "");
