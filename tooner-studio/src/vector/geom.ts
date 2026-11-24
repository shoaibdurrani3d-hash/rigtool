// Vector path geometry: cubic Bezier paths, flattening with arc-length
// parameters, hit testing and shape generators. Pure functions.

export type P2 = [number, number];
// A node: anchor + handles relative to the anchor (Illustrator style).
export interface VNode { x: number; y: number; ix: number; iy: number; ox: number; oy: number; smooth?: boolean; r?: number }   // r: live corner radius
export interface VPath { closed: boolean; nodes: VNode[] }

export const node = (x: number, y: number, ix = 0, iy = 0, ox = 0, oy = 0, smooth = false): VNode => ({ x, y, ix, iy, ox, oy, smooth });

export function cubicAt(p0: P2, c0: P2, c1: P2, p1: P2, t: number): P2 {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * c0[0] + 3 * u * t * t * c1[0] + t * t * t * p1[0],
    u * u * u * p0[1] + 3 * u * u * t * c0[1] + 3 * u * t * t * c1[1] + t * t * t * p1[1]
  ];
}

// segment i: node i -> node i+1 (wrapping when closed)
export function segCount(p: VPath) { return p.closed ? p.nodes.length : Math.max(0, p.nodes.length - 1); }
export function segPoints(p: VPath, i: number): [P2, P2, P2, P2] {
  const a = p.nodes[i], b = p.nodes[(i + 1) % p.nodes.length];
  return [[a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y]];
}
export function isLineSeg(s: [P2, P2, P2, P2]) {
  return s[1][0] === s[0][0] && s[1][1] === s[0][1] && s[2][0] === s[3][0] && s[2][1] === s[3][1];
}

export interface Sample { x: number; y: number; d: number; seg: number; t: number; corner: boolean }
export interface Flat { pts: Sample[]; length: number; closed: boolean }

// Adaptive flattening. `corner` marks samples at nodes whose tangent breaks.
export function flatten(p: VPath, tol = 0.35): Flat {
  const pts: Sample[] = [];
  const n = segCount(p);
  let d = 0;
  if (!p.nodes.length) return { pts, length: 0, closed: p.closed };
  const first = p.nodes[0];
  pts.push({ x: first.x, y: first.y, d: 0, seg: 0, t: 0, corner: p.closed ? isCorner(p, 0) : true });
  for (let i = 0; i < n; i++) {
    const s = segPoints(p, i);
    const steps: number[] = [];
    if (isLineSeg(s)) steps.push(1);
    else subdivide(s, 0, 1, tol, steps, 0);
    for (const t of steps) {
      const q = cubicAt(s[0], s[1], s[2], s[3], t);
      const prev = pts[pts.length - 1];
      d += Math.hypot(q[0] - prev.x, q[1] - prev.y);
      const atNode = t === 1;
      const ni = (i + 1) % p.nodes.length;
      pts.push({ x: q[0], y: q[1], d, seg: i, t, corner: atNode ? (!p.closed && ni === p.nodes.length - 1 && i === n - 1 ? true : isCorner(p, ni)) : false });
    }
  }
  return { pts, length: d, closed: p.closed };
}
function subdivide(s: [P2, P2, P2, P2], t0: number, t1: number, tol: number, out: number[], depth: number) {
  const tm = (t0 + t1) / 2;
  const a = cubicAt(s[0], s[1], s[2], s[3], t0), b = cubicAt(s[0], s[1], s[2], s[3], t1), m = cubicAt(s[0], s[1], s[2], s[3], tm);
  const lx = (a[0] + b[0]) / 2, ly = (a[1] + b[1]) / 2;
  if (depth > 12 || (depth > 2 && Math.hypot(m[0] - lx, m[1] - ly) < tol)) { out.push(t1); return; }
  subdivide(s, t0, tm, tol, out, depth + 1);
  subdivide(s, tm, t1, tol, out, depth + 1);
}
// tangent break at node i (corner) when in/out directions differ
export function isCorner(p: VPath, i: number): boolean {
  const nd = p.nodes[i];
  const n = p.nodes.length;
  if (!p.closed && (i === 0 || i === n - 1)) return true;
  const prev = p.nodes[(i - 1 + n) % n], next = p.nodes[(i + 1) % n];
  const inv: P2 = nd.ix || nd.iy ? [-nd.ix, -nd.iy] : [nd.x - (prev.x + prev.ox), nd.y - (prev.y + prev.oy)];
  const outv: P2 = nd.ox || nd.oy ? [nd.ox, nd.oy] : [(next.x + next.ix) - nd.x, (next.y + next.iy) - nd.y];
  const la = Math.hypot(inv[0], inv[1]), lb = Math.hypot(outv[0], outv[1]);
  if (la < 1e-9 || lb < 1e-9) return true;
  const c = (inv[0] * outv[0] + inv[1] * outv[1]) / (la * lb);
  return c < 0.995;
}

export function pathLength(p: VPath) { return flatten(p).length; }

// point + unit tangent at arc-length fraction u (0..1)
export function pointAt(f: Flat, u: number): { x: number; y: number; tx: number; ty: number } {
  const target = Math.max(0, Math.min(1, u)) * f.length;
  const pts = f.pts;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].d >= target || i === pts.length - 1) {
      const a = pts[i - 1], b = pts[i];
      const span = b.d - a.d || 1;
      const k = Math.max(0, Math.min(1, (target - a.d) / span));
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, tx: (b.x - a.x) / len, ty: (b.y - a.y) / len };
    }
  }
  return { x: pts[0]?.x || 0, y: pts[0]?.y || 0, tx: 1, ty: 0 };
}

// nearest point on the path: arc-length fraction + distance
export function nearest(f: Flat, x: number, y: number): { u: number; dist: number; seg: number; t: number; x: number; y: number } {
  let best = { u: 0, dist: 1e18, seg: 0, t: 0, x: 0, y: 0 };
  const pts = f.pts;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const vx = b.x - a.x, vy = b.y - a.y, L2 = vx * vx + vy * vy || 1e-12;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / L2));
    const px = a.x + vx * k, py = a.y + vy * k, dd = Math.hypot(x - px, y - py);
    if (dd < best.dist) {
      const d = a.d + (b.d - a.d) * k;
      const ta = a.seg === b.seg ? a.t : 0;
      best = { u: f.length ? d / f.length : 0, dist: dd, seg: b.seg, t: ta + (b.t - ta) * k, x: px, y: py };
    }
  }
  return best;
}

// split segment `seg` at parameter t (de Casteljau), inserting a smooth node
export function insertNode(p: VPath, seg: number, t: number): VPath {
  const s = segPoints(p, seg);
  const lerp = (a: P2, b: P2, k: number): P2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const p01 = lerp(s[0], s[1], t), p12 = lerp(s[1], s[2], t), p23 = lerp(s[2], s[3], t);
  const p012 = lerp(p01, p12, t), p123 = lerp(p12, p23, t), m = lerp(p012, p123, t);
  const out: VPath = { closed: p.closed, nodes: p.nodes.map((n) => ({ ...n })) };
  const a = out.nodes[seg], bi = (seg + 1) % out.nodes.length, b = out.nodes[bi];
  const line = isLineSeg(s);
  a.ox = line ? 0 : p01[0] - a.x; a.oy = line ? 0 : p01[1] - a.y;
  b.ix = line ? 0 : p23[0] - b.x; b.iy = line ? 0 : p23[1] - b.y;
  const nn = node(m[0], m[1], line ? 0 : p012[0] - m[0], line ? 0 : p012[1] - m[1], line ? 0 : p123[0] - m[0], line ? 0 : p123[1] - m[1], !line);
  out.nodes.splice(seg + 1, 0, nn);
  return out;
}

export function bbox(paths: VPath[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
  for (const p of paths) for (const q of flatten(p, 1).pts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  if (x0 > x1) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return { x0, y0, x1, y1 };
}

export function mapPath(p: VPath, f: (x: number, y: number) => P2): VPath {
  return {
    closed: p.closed,
    nodes: p.nodes.map((n) => {
      const a = f(n.x, n.y), i = f(n.x + n.ix, n.y + n.iy), o = f(n.x + n.ox, n.y + n.oy);
      return { x: a[0], y: a[1], ix: i[0] - a[0], iy: i[1] - a[1], ox: o[0] - a[0], oy: o[1] - a[1], smooth: n.smooth };
    })
  };
}

export function tracePath(ctx: CanvasRenderingContext2D | Path2D, p: VPath) {
  if (!p.nodes.length) return;
  const n0 = p.nodes[0];
  ctx.moveTo(n0.x, n0.y);
  const n = segCount(p);
  for (let i = 0; i < n; i++) {
    const s = segPoints(p, i);
    if (isLineSeg(s)) ctx.lineTo(s[3][0], s[3][1]);
    else ctx.bezierCurveTo(s[1][0], s[1][1], s[2][0], s[2][1], s[3][0], s[3][1]);
  }
  if (p.closed) ctx.closePath();
}

// ------------------------------------------------------------ generators --
const K = 0.5522847498; // circle handle factor
export function rectPath(x: number, y: number, w: number, h: number, r = 0): VPath {
  const x1 = x + w, y1 = y + h;
  r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  if (!r) return { closed: true, nodes: [node(x, y), node(x1, y), node(x1, y1), node(x, y1)] };
  const k = r * K;
  return {
    closed: true, nodes: [
      node(x + r, y, -k, 0, 0, 0), node(x1 - r, y, 0, 0, k, 0), node(x1, y + r, 0, -k, 0, 0), node(x1, y1 - r, 0, 0, 0, k),
      node(x1 - r, y1, k, 0, 0, 0), node(x + r, y1, 0, 0, -k, 0), node(x, y1 - r, 0, k, 0, 0), node(x, y + r, 0, 0, 0, -k)
    ]
  };
}
export function ellipsePath(cx: number, cy: number, rx: number, ry: number): VPath {
  const kx = rx * K, ky = ry * K;
  return {
    closed: true, nodes: [
      node(cx, cy - ry, -kx, 0, kx, 0, true), node(cx + rx, cy, 0, -ky, 0, ky, true),
      node(cx, cy + ry, kx, 0, -kx, 0, true), node(cx - rx, cy, 0, ky, 0, -ky, true)
    ]
  };
}
export function polygonPath(cx: number, cy: number, r: number, sides: number, rot = -Math.PI / 2): VPath {
  const nodes: VNode[] = [];
  for (let i = 0; i < sides; i++) { const a = rot + (i * 2 * Math.PI) / sides; nodes.push(node(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); }
  return { closed: true, nodes };
}
export function starPath(cx: number, cy: number, r: number, points: number, inner = 0.45, rot = -Math.PI / 2): VPath {
  const nodes: VNode[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points, rr = i % 2 ? r * inner : r;
    nodes.push(node(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr));
  }
  return { closed: true, nodes };
}
export function linePath(x0: number, y0: number, x1: number, y1: number): VPath {
  return { closed: false, nodes: [node(x0, y0), node(x1, y1)] };
}
// smooth open/closed path through points (Catmull-Rom -> Bezier)
export function smoothThrough(pts: P2[], closed: boolean, tension = 1 / 6): VPath {
  const n = pts.length;
  const nodes = pts.map((p, i) => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const end = !closed && (i === 0 || i === n - 1);
    const tx = end ? 0 : (b[0] - a[0]) * tension, ty = end ? 0 : (b[1] - a[1]) * tension;
    return node(p[0], p[1], -tx, -ty, tx, ty, !end);
  });
  return { closed, nodes };
}

// ---- live corners (8.1, like Illustrator): a node with r > 0 is drawn as a round corner of that
// radius (clamped so it never overruns half of either side); the path itself keeps the sharp node
export function cornerInfo(p: VPath, i: number): { u: [number, number]; v: [number, number]; theta: number; lu: number; lv: number } | null {
  const n = p.nodes, N = n.length, k = n[i];
  if (N < 3 && !p.closed) return null;
  if (!p.closed && (i === 0 || i === N - 1)) return null;
  const P = n[(i - 1 + N) % N], Q = n[(i + 1) % N];
  const ux0 = k.ix || k.iy ? k.ix : P.x - k.x, uy0 = k.ix || k.iy ? k.iy : P.y - k.y;
  const vx0 = k.ox || k.oy ? k.ox : Q.x - k.x, vy0 = k.ox || k.oy ? k.oy : Q.y - k.y;
  const lu = Math.hypot(P.x - k.x, P.y - k.y), lv = Math.hypot(Q.x - k.x, Q.y - k.y), a = Math.hypot(ux0, uy0), b = Math.hypot(vx0, vy0);
  if (lu < 1e-6 || lv < 1e-6 || a < 1e-6 || b < 1e-6) return null;
  const u: [number, number] = [ux0 / a, uy0 / a], v: [number, number] = [vx0 / b, vy0 / b];
  const theta = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
  if (theta < 0.02 || theta > Math.PI - 0.02) return null;          // straight through: nothing to round
  return { u, v, theta, lu, lv };
}
// the largest radius a corner can take (half of the shorter side)
export const maxCornerR = (p: VPath, i: number) => { const c = cornerInfo(p, i); return c ? Math.min(c.lu, c.lv) * 0.5 * Math.tan(c.theta / 2) : 0; };
export function liveCorners(p: VPath): VPath {
  if (!p.nodes.some((q) => (q.r || 0) > 0)) return p;
  const out: VNode[] = [];
  p.nodes.forEach((k, i) => {
    const c = (k.r || 0) > 0 ? cornerInfo(p, i) : null;
    if (!c) { out.push({ ...k, r: undefined }); return; }
    const r = Math.min(k.r!, maxCornerR(p, i)), d = r / Math.tan(c.theta / 2);
    const phi = Math.PI - c.theta, h = (4 / 3) * Math.tan(phi / 4) * r;
    const A = { x: k.x + c.u[0] * d, y: k.y + c.u[1] * d }, B = { x: k.x + c.v[0] * d, y: k.y + c.v[1] * d };
    const keepIn = k.ix || k.iy ? 1 - d / Math.max(d + 1e-6, Math.hypot(k.ix, k.iy) * 3) : 0, keepOut = k.ox || k.oy ? 1 - d / Math.max(d + 1e-6, Math.hypot(k.ox, k.oy) * 3) : 0;
    out.push({ x: A.x, y: A.y, ix: k.ix * keepIn, iy: k.iy * keepIn, ox: -c.u[0] * h, oy: -c.u[1] * h });
    out.push({ x: B.x, y: B.y, ix: -c.v[0] * h, iy: -c.v[1] * h, ox: k.ox * keepOut, oy: k.oy * keepOut });
  });
  return { closed: p.closed, nodes: out };
}
