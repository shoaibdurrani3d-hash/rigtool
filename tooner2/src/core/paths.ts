// Editable paths (Stage 3 round 3): any geometry as sub-paths of bezier anchors (BNode: anchor + in / out handles relative to it).
// Used by the Edit points tool (drag anchors / handles, add / delete points) and the Free transform tool (skew / distort / perspective /
// warp bake the geometry: every anchor and handle is mapped; curved maps subdivide first so the shape bends smoothly).
import type { BNode, Geom } from "./types";
import { cubicAt, KNOWN_BOX, textBox } from "./geom";

export interface SubPath { nodes: BNode[]; closed: boolean }
const K = 0.5523;
const node = (x: number, y: number, ix = 0, iy = 0, ox = 0, oy = 0): BNode => ({ x, y, ix, iy, ox, oy });

// SVG path data (absolute M / L / C / Z, as normalizePath writes it) -> sub-paths
// SVG path data -> sub-paths: M L H V C S Q T Z, absolute and relative, repeated coordinates ("L 1 2 3 4"); quadratic curves become cubic
// (generated pines / flames / grass are drawn with Q: they used to collapse to 2 points)
export function parseD(d: string): SubPath[] {
  const t = d.match(/[MLHVCSQTZmlhvcsqtz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || [], out: SubPath[] = [];
  let cur: SubPath | null = null, i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, qx = 0, qy = 0, lastQ = false, lastC = false;
  const isNum = (k: number) => k < t.length && !/^[a-z]$/i.test(t[k]);
  const n = () => parseFloat(t[i++]);
  const last = () => cur!.nodes[cur!.nodes.length - 1];
  const cubic = (c1x: number, c1y: number, c2x: number, c2y: number, ex: number, ey: number) => { const p = last(); p.ox = c1x - p.x; p.oy = c1y - p.y; cur!.nodes.push(node(ex, ey, c2x - ex, c2y - ey)); x = ex; y = ey; };
  while (i < t.length) {
    if (/^[a-z]$/i.test(t[i])) cmd = t[i++]; else if (!cmd) { i++; continue; }
    const C = cmd.toUpperCase(), rel = cmd !== C;
    if (C === "Z") { if (cur) { cur.closed = true; const f = cur.nodes[0], l = last(); if (cur.nodes.length > 1 && Math.abs(f.x - l.x) < 1e-3 && Math.abs(f.y - l.y) < 1e-3) { f.ix = l.ix; f.iy = l.iy; cur.nodes.pop(); } x = sx; y = sy; } lastQ = lastC = false; cmd = ""; continue; }
    if (!isNum(i)) { i++; continue; }
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "M") { x = ox + n(); y = oy + n(); sx = x; sy = y; cur = { nodes: [node(x, y)], closed: false }; out.push(cur); cmd = rel ? "l" : "L"; lastQ = lastC = false; continue; }
    if (!cur) { cur = { nodes: [node(x, y)], closed: false }; out.push(cur); }
    if (C === "L") { x = ox + n(); y = oy + n(); cur.nodes.push(node(x, y)); lastQ = lastC = false; }
    else if (C === "H") { x = ox + n(); cur.nodes.push(node(x, y)); lastQ = lastC = false; }
    else if (C === "V") { y = (rel ? y : 0) + n(); cur.nodes.push(node(x, y)); lastQ = lastC = false; }
    else if (C === "C") { const a = ox + n(), b = oy + n(), c = ox + n(), e = oy + n(), f = ox + n(), g = oy + n(); cubic(a, b, c, e, f, g); qx = c; qy = e; lastC = true; lastQ = false; }
    else if (C === "S") { const p = last(), a = lastC ? 2 * p.x - qx : p.x, b = lastC ? 2 * p.y - qy : p.y, c = ox + n(), e = oy + n(), f = ox + n(), g = oy + n(); cubic(a, b, c, e, f, g); qx = c; qy = e; lastC = true; lastQ = false; }
    else if (C === "Q" || C === "T") {
      const p = last(); let cx: number, cy: number;
      if (C === "Q") { cx = ox + n(); cy = oy + n(); } else { cx = lastQ ? 2 * p.x - qx : p.x; cy = lastQ ? 2 * p.y - qy : p.y; }
      const ex = ox + n(), ey = oy + n();
      cubic(p.x + (2 / 3) * (cx - p.x), p.y + (2 / 3) * (cy - p.y), ex + (2 / 3) * (cx - ex), ey + (2 / 3) * (cy - ey), ex, ey); qx = cx; qy = cy; lastQ = true; lastC = false;
    } else i++;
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
// the same, kept per geometry object (a shape asks for its points many times per frame): READ ONLY - never change what it returns
let KEPT = new WeakMap<object, SubPath[]>(), pts = 0;
// (points take ten times the room of the path text: with too many of them kept they are all let go and read again from the text when needed)
const keep = (g: Geom, p: SubPath[]) => { for (const s of p) pts += s.nodes.length; if (pts > 400000) { KEPT = new WeakMap(); pts = 0; } KEPT.set(g, p); };
export const pathsOfGeom = (g: Geom): SubPath[] => { let p = KEPT.get(g); if (!p) keep(g, (p = g.type === "path" ? parseD(g.d) : geomToPaths(g))); return p; };
/** a path geometry from points you just made: its points are known already (never change them afterwards) */
export const geomOfPaths = (sp: SubPath[], evenodd?: boolean): Geom => { const g: Geom = { type: "path", d: toD(sp), ...(evenodd ? { evenodd: true } : {}) }; keep(g, sp); KNOWN_BOX.set(g, boxOfPaths(sp)); return g; };
// the box of all its points and handles (what core/geom.ts reads out of the path text, without reading the text)
function boxOfPaths(sp: SubPath[]) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const add = (x: number, y: number) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const s of sp) for (const n of s.nodes) { add(n.x, n.y); add(n.x + n.ix, n.y + n.iy); add(n.x + n.ox, n.y + n.oy); } return x1 >= x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 0, y1: 0 }; }
/** drawings worked out once and kept (a view angle, a flip) and, with them, their bent outlines (core/skin.ts): what makes the second time
 *  round of a loop light. All these caches are emptied when they hold too much together, so an hour of work does not fill the memory.
 *  add() after every new drawing; stale() before reading a cache */
export const kept = { gen: 0, size: 0, MAX: 6e7, add(g: Geom) { this.size += g.type === "path" ? g.d.length : 0; if (this.size > this.MAX) { this.size = 0; this.gen++; } }, stale(c: Map<unknown, unknown> & { gen?: number }) { if (c.gen !== this.gen) { if (c.size) c.clear(); c.gen = this.gen; } } };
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
    case "text": { const b = textBox(g); return [{ closed: true, nodes: [node(b.x0, b.y0), node(b.x1, b.y0), node(b.x1, b.y1), node(b.x0, b.y1)] }]; }      // its box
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
// split segments so a curved map (perspective, warp) bends them smoothly: one pass (linear time), and only LONG segments are split
// (pieces ~ length / maxLen, at most n), so repeated transforms do not multiply the points
type Pt = [number, number];
const lerp2 = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function splitCubic(p0: Pt, c1: Pt, c2: Pt, p3: Pt, t: number): [Pt[], Pt[]] { const q0 = lerp2(p0, c1, t), q1 = lerp2(c1, c2, t), q2 = lerp2(c2, p3, t), r0 = lerp2(q0, q1, t), r1 = lerp2(q1, q2, t), m = lerp2(r0, r1, t); return [[p0, q0, r0, m], [m, r1, q2, p3]]; }
function subdivide(s: SubPath, n: number): SubPath {
  const N = s.nodes, segs = s.closed ? N.length : N.length - 1; if (segs < 1) return s;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of N) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  const maxLen = Math.max(1e-6, Math.max(x1 - x0, y1 - y0) / (n * 1.5)), pieces: { p: Pt[]; curved: boolean }[] = [];
  for (let i = 0; i < segs; i++) {
    const a = N[i], b = N[(i + 1) % N.length], curved = !!(a.ox || a.oy || b.ix || b.iy), p0: Pt = [a.x, a.y], p3: Pt = [b.x, b.y];
    const c1: Pt = [a.x + a.ox, a.y + a.oy], c2: Pt = [b.x + b.ix, b.y + b.iy], k = Math.max(1, Math.min(n, Math.ceil(Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) / maxLen)));
    // a straight segment becomes curve pieces with handles a third along it: a curved map (warp, bend) bends them smoothly instead of leaving corners
    if (!curved) { for (let m = 0; m < k; m++) { const u = lerp2(p0, p3, m / k), v = lerp2(p0, p3, (m + 1) / k); pieces.push({ p: [u, lerp2(u, v, 1 / 3), lerp2(u, v, 2 / 3), v], curved: true }); } continue; }
    let rest: Pt[] = [p0, c1, c2, p3];
    for (let m = 0; m < k - 1; m++) { const [l, r] = splitCubic(rest[0], rest[1], rest[2], rest[3], 1 / (k - m)); pieces.push({ p: l, curved: true }); rest = r; }
    pieces.push({ p: rest, curved: true });
  }
  const out: BNode[] = [];
  const first = N[0];
  out.push(node(first.x, first.y, first.ix, first.iy, pieces[0].curved ? pieces[0].p[1][0] - first.x : 0, pieces[0].curved ? pieces[0].p[1][1] - first.y : 0));
  for (let j = 0; j < pieces.length; j++) {
    const pc = pieces[j], end = pc.p[3], nx = pieces[j + 1];
    const inH: Pt = pc.curved ? [pc.p[2][0] - end[0], pc.p[2][1] - end[1]] : [0, 0];
    if (j === pieces.length - 1 && s.closed) { out[0].ix = inH[0]; out[0].iy = inH[1]; break; }      // back at the first point
    const outH: Pt = nx ? (nx.curved ? [nx.p[1][0] - end[0], nx.p[1][1] - end[1]] : [0, 0]) : [N[N.length - 1].ox, N[N.length - 1].oy];
    out.push(node(end[0], end[1], inH[0], inH[1], outH[0], outH[1]));
  }
  return { closed: s.closed, nodes: out };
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
  return (u: number, v: number): [number, number] => { let w = g * u + h * v + 1; if (Math.abs(w) < 0.05) w = w < 0 ? -0.05 : 0.05; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };      // a corner dragged across: never divide by ~0
}
