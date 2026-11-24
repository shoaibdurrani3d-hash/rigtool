// Curve fitting for the freehand pen (and later image to vector): raw points -> a few smooth cubic Beziers within an error tolerance
// (Philip J. Schneider, "An Algorithm for Automatically Fitting Digitized Curves", Graphics Gems 1990), plus helpers for the curve pen and pressure ribbons.
import type { BNode } from "./types";

type V = [number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]], add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]], mul = (a: V, s: number): V => [a[0] * s, a[1] * s];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1], len = (a: V) => Math.hypot(a[0], a[1]);
const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const bez = (c: V[], t: number): V => { const u = 1 - t; return [u * u * u * c[0][0] + 3 * u * u * t * c[1][0] + 3 * u * t * t * c[2][0] + t * t * t * c[3][0], u * u * u * c[0][1] + 3 * u * u * t * c[1][1] + 3 * u * t * t * c[2][1] + t * t * t * c[3][1]]; };
const bezD1 = (c: V[], t: number): V => { const u = 1 - t; return add(add(mul(sub(c[1], c[0]), 3 * u * u), mul(sub(c[2], c[1]), 6 * u * t)), mul(sub(c[3], c[2]), 3 * t * t)); };
const bezD2 = (c: V[], t: number): V => { const u = 1 - t; return add(mul(add(sub(c[2], mul(c[1], 2)), c[0]), 6 * u), mul(add(sub(c[3], mul(c[2], 2)), c[1]), 6 * t)); };

// Ramer-Douglas-Peucker: drop points closer than tol to the line between their neighbours (keeps the shape, removes jitter)
export function simplify(pts: V[], tol: number): V[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const rec = (a: number, b: number) => {
    let m = -1, md = tol;
    const d = sub(pts[b], pts[a]), L = len(d) || 1e-9;
    for (let i = a + 1; i < b; i++) { const q = sub(pts[i], pts[a]), dd = Math.abs(q[0] * d[1] - q[1] * d[0]) / L; if (dd > md) { md = dd; m = i; } }
    if (m > 0) { keep[m] = 1; rec(a, m); rec(m, b); }
  };
  rec(0, pts.length - 1);
  return pts.filter((_, i) => keep[i]);
}

function chordParams(p: V[]): number[] {
  const u = [0];
  for (let i = 1; i < p.length; i++) u.push(u[i - 1] + len(sub(p[i], p[i - 1])));
  const L = u[u.length - 1] || 1;
  return u.map((x) => x / L);
}
function generate(p: V[], u: number[], t1: V, t2: V): V[] {
  const A = u.map((t) => { const k = 1 - t; return [mul(t1, 3 * k * k * t), mul(t2, 3 * k * t * t)] as [V, V]; });
  const C = [[0, 0], [0, 0]], X = [0, 0], first = p[0], last = p[p.length - 1];
  for (let i = 0; i < p.length; i++) {
    C[0][0] += dot(A[i][0], A[i][0]); C[0][1] += dot(A[i][0], A[i][1]); C[1][1] += dot(A[i][1], A[i][1]);
    const t = u[i], k = 1 - t, tmp = sub(p[i], add(add(mul(first, k * k * k + 3 * k * k * t), mul(last, 3 * k * t * t + t * t * t)), [0, 0]));
    X[0] += dot(A[i][0], tmp); X[1] += dot(A[i][1], tmp);
  }
  C[1][0] = C[0][1];
  const det = C[0][0] * C[1][1] - C[1][0] * C[0][1];
  let a1 = det ? (X[0] * C[1][1] - X[1] * C[0][1]) / det : 0, a2 = det ? (C[0][0] * X[1] - C[1][0] * X[0]) / det : 0;
  const seg = len(sub(last, first)), eps = 1e-6 * seg;
  if (a1 < eps || a2 < eps) { a1 = a2 = seg / 3; }      // fall back to Wu / Barsky heuristic
  return [first, add(first, mul(t1, a1)), add(last, mul(t2, a2)), last];
}
function maxError(p: V[], c: V[], u: number[]): [number, number] {
  let md = 0, split = Math.floor(p.length / 2);
  for (let i = 1; i < p.length - 1; i++) { const d = len(sub(bez(c, u[i]), p[i])); if (d > md) { md = d; split = i; } }
  return [md, split];
}
const reparam = (c: V[], p: V[], u: number[]) => u.map((t, i) => { const d = sub(bez(c, t), p[i]), d1 = bezD1(c, t), d2 = bezD2(c, t), den = dot(d1, d1) + dot(d, d2); return den ? Math.min(1, Math.max(0, t - dot(d, d1) / den)) : t; });

function fitCubic(p: V[], t1: V, t2: V, err: number, out: V[][], depth = 0) {
  if (p.length === 2) { const d = len(sub(p[1], p[0])) / 3; out.push([p[0], add(p[0], mul(t1, d)), add(p[1], mul(t2, d)), p[1]]); return; }
  let u = chordParams(p), c = generate(p, u, t1, t2), [e, split] = maxError(p, c, u);
  if (e < err) { out.push(c); return; }
  if (e < err * 4) for (let i = 0; i < 6; i++) { u = reparam(c, p, u); c = generate(p, u, t1, t2); [e, split] = maxError(p, c, u); if (e < err) { out.push(c); return; } }
  if (depth > 24) { out.push(c); return; }
  const tc = norm(sub(p[split - 1], p[split + 1]));
  fitCubic(p.slice(0, split + 1), t1, tc, err, out, depth + 1);
  fitCubic(p.slice(split), mul(tc, -1), t2, err, out, depth + 1);
}

// fit an open polyline (or closed when closed = true) with cubic Beziers; err = max distance in the points' units
export function fitPath(raw: V[], err: number, closed = false): BNode[] {
  const pts: V[] = [];
  for (const q of raw) if (!pts.length || len(sub(q, pts[pts.length - 1])) > 1e-6) pts.push(q);
  if (closed && pts.length > 2 && len(sub(pts[0], pts[pts.length - 1])) < 1e-6) pts.pop();
  if (pts.length < 2) return pts.map((q) => ({ x: q[0], y: q[1], ix: 0, iy: 0, ox: 0, oy: 0 }));
  const segs: V[][] = [];
  if (closed) {
    const loop = [...pts, pts[0]], t = norm(sub(pts[1], pts[pts.length - 1]));
    fitCubic(loop, t, mul(t, -1), err, segs);
  } else fitCubic(pts, norm(sub(pts[1], pts[0])), norm(sub(pts[pts.length - 2], pts[pts.length - 1])), err, segs);
  const nodes: BNode[] = [];
  segs.forEach((c, i) => {
    if (i === 0) nodes.push({ x: c[0][0], y: c[0][1], ix: 0, iy: 0, ox: c[1][0] - c[0][0], oy: c[1][1] - c[0][1] });
    else { const n = nodes[nodes.length - 1]; n.ox = c[1][0] - c[0][0]; n.oy = c[1][1] - c[0][1]; }
    nodes.push({ x: c[3][0], y: c[3][1], ix: c[2][0] - c[3][0], iy: c[2][1] - c[3][1], ox: 0, oy: 0 });
  });
  if (closed && nodes.length > 1) { const lastN = nodes.pop()!; nodes[0].ix = lastN.ix; nodes[0].iy = lastN.iy; }
  return nodes;
}

// curve pen: a smooth curve THROUGH the clicked points (Catmull-Rom -> Bezier); corner[i] = true keeps point i sharp
export function smoothThrough(pts: V[], corner: boolean[], closed: boolean): BNode[] {
  const n = pts.length;
  return pts.map((p, i) => {
    if (corner[i] || n < 3 && !closed) return { x: p[0], y: p[1], ix: 0, iy: 0, ox: 0, oy: 0 };
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    if (!closed && (i === 0 || i === n - 1)) {      // open ends: handle toward the neighbour, a third of the way
      const o = i === 0 ? sub(next, p) : sub(prev, p), h = mul(o, 1 / 3);
      return i === 0 ? { x: p[0], y: p[1], ix: 0, iy: 0, ox: h[0] * 0.5, oy: h[1] * 0.5 } : { x: p[0], y: p[1], ix: h[0] * 0.5, iy: h[1] * 0.5, ox: 0, oy: 0 };
    }
    const tng = mul(sub(next, prev), 1 / 6);
    return { x: p[0], y: p[1], ix: -tng[0], iy: -tng[1], ox: tng[0], oy: tng[1] };
  });
}

// pressure ribbon: the outline of a stroke whose width follows the pressure (round caps); returns a closed polygon
export function ribbon(centre: V[], widths: number[]): V[] {
  const n = centre.length;
  if (n < 2) { const r = (widths[0] ?? 2) / 2, c = centre[0] ?? [0, 0]; return Array.from({ length: 16 }, (_, i) => [c[0] + r * Math.cos((i / 16) * Math.PI * 2), c[1] + r * Math.sin((i / 16) * Math.PI * 2)] as V); }
  const L: V[] = [], R: V[] = [];
  for (let i = 0; i < n; i++) {
    const d = norm(sub(centre[Math.min(n - 1, i + 1)], centre[Math.max(0, i - 1)])), nn: V = [-d[1], d[0]], r = Math.max(0.2, widths[i] / 2);
    L.push(add(centre[i], mul(nn, r))); R.push(sub(centre[i], mul(nn, r)));
  }
  const cap = (c: V, from: V, r: number, dir: V): V[] => { const out: V[] = [], a0 = Math.atan2(from[1] - c[1], from[0] - c[0]), sgn = Math.sign(dir[0] * (from[1] - c[1]) - dir[1] * (from[0] - c[0])) || 1; for (let k = 1; k < 8; k++) { const a = a0 - sgn * (k / 8) * Math.PI; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } return out; };
  const endDir = norm(sub(centre[n - 1], centre[n - 2])), startDir = norm(sub(centre[0], centre[1]));
  return [...L, ...cap(centre[n - 1], L[n - 1], Math.max(0.2, widths[n - 1] / 2), endDir), ...R.reverse(), ...cap(centre[0], R[R.length - 1], Math.max(0.2, widths[0] / 2), startDir)];
}

// sample a fitted bezier path densely (for ribbons): points + the index of the source segment
export function sampleNodes(nodes: BNode[], closed: boolean, per = 12): V[] {
  const out: V[] = [];
  const nseg = closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < nseg; i++) {
    const a = nodes[i], b = nodes[(i + 1) % nodes.length], c: V[] = [[a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y]];
    for (let k = 0; k < per; k++) out.push(bez(c, k / per));
  }
  if (!closed && nodes.length) out.push([nodes[nodes.length - 1].x, nodes[nodes.length - 1].y]);
  return out;
}
