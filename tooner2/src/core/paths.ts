// Editable paths (Stage 3 round 3): any geometry as sub-paths of bezier anchors (BNode: anchor + in / out handles relative to it).
// Used by the Edit points tool (drag anchors / handles, add / delete points) and the Free transform tool (skew / distort / perspective /
// warp bake the geometry: every anchor and handle is mapped; curved maps subdivide first so the shape bends smoothly).
import type { BNode, Geom } from "./types";
import { cubicAt } from "./geom";

export interface SubPath { nodes: BNode[]; closed: boolean }
const K = 0.5523;
const node = (x: number, y: number, ix = 0, iy = 0, ox = 0, oy = 0): BNode => ({ x, y, ix, iy, ox, oy });

// SVG path data (absolute M / L / C / Z, as normalizePath writes it) -> sub-paths
export function parseD(d: string): SubPath[] {
  const t = d.match(/[MLCZmlcz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g) || [], out: SubPath[] = [];
  let cur: SubPath | null = null, i = 0;
  const n = () => parseFloat(t[i++]);
  while (i < t.length) {
    const c = t[i++].toUpperCase();
    if (c === "M") { cur = { nodes: [node(n(), n())], closed: false }; out.push(cur); }
    else if (c === "L" && cur) cur.nodes.push(node(n(), n()));
    else if (c === "C" && cur) { const p = cur.nodes[cur.nodes.length - 1], c1x = n(), c1y = n(), c2x = n(), c2y = n(), x = n(), y = n(); p.ox = c1x - p.x; p.oy = c1y - p.y; cur.nodes.push(node(x, y, c2x - x, c2y - y)); }
    else if (c === "Z" && cur) {
      cur.closed = true;
      const f = cur.nodes[0], l = cur.nodes[cur.nodes.length - 1];
      if (cur.nodes.length > 1 && Math.abs(f.x - l.x) < 1e-3 && Math.abs(f.y - l.y) < 1e-3) { f.ix = l.ix; f.iy = l.iy; cur.nodes.pop(); }      // the closing point = the first one
    } else if (!/[MLCZ]/.test(c)) i++;
  }
  return out.filter((s) => s.nodes.length > 0);
}
const f2 = (v: number) => String(Math.round(v * 100) / 100);
export function toD(sp: SubPath[]): string {
  let d = "";
  for (const s of sp) {
    if (!s.nodes.length) continue;
    const N = s.nodes; d += (d ? " " : "") + "M " + f2(N[0].x) + " " + f2(N[0].y);
    const seg = (a: BNode, b: BNode) => { d += a.ox || a.oy || b.ix || b.iy ? ` C ${f2(a.x + a.ox)} ${f2(a.y + a.oy)} ${f2(b.x + b.ix)} ${f2(b.y + b.iy)} ${f2(b.x)} ${f2(b.y)}` : ` L ${f2(b.x)} ${f2(b.y)}`; };
    for (let i = 1; i < N.length; i++) seg(N[i - 1], N[i]);
    if (s.closed) { seg(N[N.length - 1], N[0]); d += " Z"; }
  }
  return d;
}
// any geometry -> sub-paths in its local units
export function geomToPaths(g: Geom): SubPath[] {
  switch (g.type) {
    case "rect": {
      const w = g.w / 2, h = g.h / 2, r = Math.min(g.r ?? 0, w, h);
      if (!r) return [{ closed: true, nodes: [node(-w, -h), node(w, -h), node(w, h), node(-w, h)] }];
      const k = r * K;
      return [{ closed: true, nodes: [node(-w + r, -h, -k, 0), node(w - r, -h, 0, 0, k, 0), node(w, -h + r, 0, -k), node(w, h - r, 0, 0, 0, k), node(w - r, h, k, 0), node(-w + r, h, 0, 0, -k, 0), node(-w, h - r, 0, k), node(-w, -h + r, 0, 0, 0, -k)] }];
    }
    case "ellipse": { const a = g.rx, b = g.ry; return [{ closed: true, nodes: [node(a, 0, 0, -b * K, 0, b * K), node(0, b, a * K, 0, -a * K, 0), node(-a, 0, 0, b * K, 0, -b * K), node(0, -b, -a * K, 0, a * K, 0)] }]; }
    case "polygon": {
      const n = Math.max(3, Math.round(g.sides)), star = !!g.star && g.star > 0 && g.star < 1, k = star ? n * 2 : n, pts: BNode[] = [];
      for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / k, r = star && i % 2 ? g.radius * g.star! : g.radius; pts.push(node(Math.cos(a) * r, Math.sin(a) * r)); }
      return [{ closed: true, nodes: pts }];
    }
    case "bezier": return [{ closed: g.closed, nodes: g.nodes.map((q) => ({ ...q })) }];
    case "path": return parseD(g.d);
    case "multi": return g.parts.flatMap(geomToPaths);
  }
}
// map every anchor + handle through f (affine maps are exact; curved maps: subdivide = split every segment into n pieces first)
export function mapPaths(sp: SubPath[], f: (x: number, y: number) => [number, number], subdiv = 1): SubPath[] {
  return sp.map((s0) => {
    const s = subdiv > 1 ? subdivide(s0, subdiv) : s0;
    return { closed: s.closed, nodes: s.nodes.map((q) => { const [x, y] = f(q.x, q.y), [ax, ay] = f(q.x + q.ix, q.y + q.iy), [bx, by] = f(q.x + q.ox, q.y + q.oy); return node(x, y, q.ix || q.iy ? ax - x : 0, q.ix || q.iy ? ay - y : 0, q.ox || q.oy ? bx - x : 0, q.ox || q.oy ? by - y : 0); }) };
  });
}
// de Casteljau split of segment i (from node i to i+1) at t: a new anchor in between, the curve stays the same
export function splitSeg(s: SubPath, i: number, t: number): SubPath {
  const N = s.nodes.map((q) => ({ ...q })), a = N[i], b = N[(i + 1) % N.length];
  const p0 = [a.x, a.y], p1 = [a.x + a.ox, a.y + a.oy], p2 = [b.x + b.ix, b.y + b.iy], p3 = [b.x, b.y], L = (u: number[], v: number[]) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
  const q0 = L(p0, p1), q1 = L(p1, p2), q2 = L(p2, p3), r0 = L(q0, q1), r1 = L(q1, q2), m = L(r0, r1);
  const curved = a.ox || a.oy || b.ix || b.iy;
  if (!curved) { m[0] = p0[0] + (p3[0] - p0[0]) * t; m[1] = p0[1] + (p3[1] - p0[1]) * t; }      // a straight segment: the point at t along it
  if (curved) { a.ox = q0[0] - a.x; a.oy = q0[1] - a.y; b.ix = q2[0] - b.x; b.iy = q2[1] - b.y; }
  const mid = node(m[0], m[1], curved ? r0[0] - m[0] : 0, curved ? r0[1] - m[1] : 0, curved ? r1[0] - m[0] : 0, curved ? r1[1] - m[1] : 0);
  N.splice(i + 1, 0, mid);
  return { closed: s.closed, nodes: N };
}
function subdivide(s: SubPath, n: number): SubPath {
  let cur = s;
  const segs = s.closed ? s.nodes.length : s.nodes.length - 1;
  for (let i = segs - 1; i >= 0; i--) for (let k = n; k > 1; k--) cur = splitSeg(cur, i, (k - 1) / k);      // cut the last 1/k off the first piece each time: n equal parts (last segment first so indices stay valid)
  return cur;
}
// the point of the path nearest to (x, y): sub-path, segment, t, distance
export function nearestSeg(sp: SubPath[], x: number, y: number) {
  let best = { si: -1, i: -1, t: 0, d: Infinity };
  sp.forEach((s, si) => {
    const n = s.nodes.length;
    for (let i = 0; i < (s.closed ? n : n - 1); i++) {
      const a = s.nodes[i], b = s.nodes[(i + 1) % n], p0 = [a.x, a.y], c1 = [a.x + a.ox, a.y + a.oy], c2 = [b.x + b.ix, b.y + b.iy], p1 = [b.x, b.y];
      for (let k = 0; k <= 24; k++) { const t = k / 24, q = cubicAt(p0, c1, c2, p1, t), d = Math.hypot(q[0] - x, q[1] - y); if (d < best.d) best = { si, i, t, d }; }
    }
  });
  return best;
}
// warp presets (like Illustrator's Warp): u, v in -1..1 across the box; bend -1..1; vertical = the effect turned 90 degrees
export const WARPS = ["arc", "arch", "bulge", "flag", "wave", "fish", "rise", "squeeze", "inflate", "twist"] as const;
export type WarpStyle = (typeof WARPS)[number];
export function warpFn(style: WarpStyle, bend: number, box: { x0: number; y0: number; x1: number; y1: number }, vertical = false) {
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, hw = Math.max(1e-6, (box.x1 - box.x0) / 2), hh = Math.max(1e-6, (box.y1 - box.y0) / 2);
  return (X: number, Y: number): [number, number] => {
    let u = (X - cx) / hw, v = (Y - cy) / hh;
    if (vertical) [u, v] = [v, u];
    let du = 0, dv = 0;
    switch (style) {
      case "arc": dv = -bend * (1 - u * u) * 0.9; break;                                  // the whole shape bends like a rainbow
      case "arch": dv = -bend * (1 - u * u) * ((1 - v) / 2) * 1.2; break;                // only the top arches, the bottom stays
      case "bulge": dv = bend * (1 - u * u) * v * 0.6; break;                            // top and bottom bulge out
      case "flag": dv = bend * Math.sin(u * Math.PI) * 0.5; break;
      case "wave": dv = bend * Math.sin(u * Math.PI + v * 1.2) * 0.45; break;
      case "fish": dv = bend * v * (1 - u) * 0.5 * (1 - u * u * 0.3); break;
      case "rise": dv = -bend * u * 0.6; break;
      case "squeeze": du = -bend * u * (1 - v * v) * 0.5; break;
      case "inflate": { const r = Math.min(1, Math.hypot(u, v)), k = bend * (1 - r * r) * 0.5; du = u * k; dv = v * k; break; }
      case "twist": { const r = Math.min(1.4, Math.hypot(u, v)), a = bend * (Math.PI / 2) * Math.max(0, 1 - r / 1.4), c = Math.cos(a), s = Math.sin(a); const nu = u * c - v * s, nv = u * s + v * c; du = nu - u; dv = nv - v; break; }
    }
    u += du; v += dv;
    if (vertical) [u, v] = [v, u];
    return [cx + u * hw, cy + v * hh];
  };
}
// a projective map (homography) from the unit square to a quad q0..q3 (top-left, top-right, bottom-right, bottom-left)
export function homography(q: [number, number][]) {
  const [x0, y0] = q[0], [x1, y1] = q[1], [x2, y2] = q[2], [x3, y3] = q[3];
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  return (u: number, v: number): [number, number] => { const w = g * u + h * v + 1; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
}
