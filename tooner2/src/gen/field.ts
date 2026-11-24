// Organic outlines: a scalar field (metaballs etc.) traced with marching squares, then fitted with smooth cubic Beziers (fit.ts).
// The same tracer is reused by image-to-vector (Stage 4). Also tiny path-data helpers (absolute M / L / C / Q / Z only).
import { fitPath, simplify } from "../core/fit";
import type { BNode } from "../core/types";

export type V = [number, number];
export const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
export const P = (x: number, y: number) => f1(x) + " " + f1(y);
export function dOfNodes(nodes: BNode[], closed = true): string {
  if (!nodes.length) return "";
  let d = "M " + P(nodes[0].x, nodes[0].y);
  const n = nodes.length, seg = closed ? n : n - 1;
  for (let i = 0; i < seg; i++) { const a = nodes[i], b = nodes[(i + 1) % n]; d += " C " + P(a.x + a.ox, a.y + a.oy) + " " + P(b.x + b.ix, b.y + b.iy) + " " + P(b.x, b.y); }
  return closed ? d + " Z" : d;
}
export const polyD = (pts: V[], closed = true) => pts.length ? "M " + pts.map((p) => P(p[0], p[1])).join(" L ") + (closed ? " Z" : "") : "";
export const circleD = (cx: number, cy: number, r: number, ry = r) => { const k = 0.5523; return `M ${P(cx + r, cy)} C ${P(cx + r, cy + ry * k)} ${P(cx + r * k, cy + ry)} ${P(cx, cy + ry)} C ${P(cx - r * k, cy + ry)} ${P(cx - r, cy + ry * k)} ${P(cx - r, cy)} C ${P(cx - r, cy - ry * k)} ${P(cx - r * k, cy - ry)} ${P(cx, cy - ry)} C ${P(cx + r * k, cy - ry)} ${P(cx + r, cy - ry * k)} ${P(cx + r, cy)} Z`; };
export const area = (p: V[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], w = p[(i + 1) % p.length]; a += q[0] * w[1] - w[0] * q[1]; } return a / 2; };
const inside = (p: V[], x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

// marching squares: closed loops where f = iso inside the box (the box is padded so every loop closes)
export function contour(f: (x: number, y: number) => number, x0: number, y0: number, x1: number, y1: number, cell: number, iso: number): V[][] {
  x0 -= cell * 2; y0 -= cell * 2; x1 += cell * 2; y1 += cell * 2;
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, v = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = i === 0 || j === 0 || i === nx - 1 || j === ny - 1 ? 0 : f(x0 + i * cell, y0 + j * cell) - iso;
  const pt = new Map<number, V>(), adj = new Map<number, number[]>();
  // edge ids: horizontal edge (i,j)-(i+1,j) = 2*(j*nx+i), vertical edge (i,j)-(i,j+1) = 2*(j*nx+i)+1
  const ep = (e: number): V => {
    let p = pt.get(e); if (p) return p;
    const k = e >> 1, i = k % nx, j = (k - i) / nx, a = v[k], b = e & 1 ? v[k + nx] : v[k + 1], t = a / (a - b || 1e-9);
    p = e & 1 ? [x0 + i * cell, y0 + (j + t) * cell] : [x0 + (i + t) * cell, y0 + j * cell];
    pt.set(e, p); return p;
  };
  const link = (a: number, b: number) => { (adj.get(a) || adj.set(a, []).get(a)!).push(b); (adj.get(b) || adj.set(b, []).get(b)!).push(a); };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i, a = v[k], b = v[k + 1], c = v[k + nx + 1], d = v[k + nx];
    const idx = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
    if (idx === 0 || idx === 15) continue;
    const T = 2 * k, B = 2 * (k + nx), L = 2 * k + 1, Rr = 2 * (k + 1) + 1;
    switch (idx) {
      case 1: case 14: link(L, T); break;
      case 2: case 13: link(T, Rr); break;
      case 3: case 12: link(L, Rr); break;
      case 4: case 11: link(Rr, B); break;
      case 6: case 9: link(T, B); break;
      case 7: case 8: link(L, B); break;
      case 5: case 10: { const ctr = (a + b + c + d) / 4 > 0; if ((idx === 5) === ctr) { link(L, B); link(T, Rr); } else { link(L, T); link(Rr, B); } break; }
    }
  }
  const loops: V[][] = [], seen = new Set<number>();
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop: V[] = []; let prev = -1, cur = start;
    while (cur !== undefined && !seen.has(cur)) { seen.add(cur); loop.push(ep(cur)); const nb = adj.get(cur)!; const nxt = nb[0] !== prev ? nb[0] : nb[1]; prev = cur; cur = nxt; }
    if (loop.length > 3) loops.push(loop);
  }
  return loops;
}

// a field traced into smooth path data. Small specks and holes are dropped. flatBottom = clamp to a ground line; poly = straight facets (low-poly look)
export function traceD(f: (x: number, y: number) => number, box: [number, number, number, number], opts: { iso?: number; res?: number; flatBottom?: number; poly?: number; err?: number } = {}): string {
  const [x0, y0, x1, y1] = box, cell = Math.max(x1 - x0, y1 - y0) / (opts.res ?? 56);
  let loops = contour(f, x0, y0, x1, y1, cell, opts.iso ?? 0.372);
  const big = Math.max(0, ...loops.map((l) => Math.abs(area(l))));
  loops = loops.filter((l) => Math.abs(area(l)) > big * 0.02);
  loops = loops.filter((l) => !loops.some((o) => o !== l && Math.abs(area(o)) > Math.abs(area(l)) && inside(o, l[0][0], l[0][1])));      // no holes
  return loops.map((l) => {
    if (opts.flatBottom !== undefined) l = l.map((p) => [p[0], Math.min(p[1], opts.flatBottom!)] as V);
    if (opts.poly) {      // closed loop: simplify the two halves (split at the point farthest from the start), low-poly facets
      let far = 0; l.forEach((p, i) => { if (Math.hypot(p[0] - l[0][0], p[1] - l[0][1]) > Math.hypot(l[far][0] - l[0][0], l[far][1] - l[0][1])) far = i; });
      const a = simplify(l.slice(0, far + 1), opts.poly), b = simplify([...l.slice(far), l[0]], opts.poly);
      return polyD([...a, ...b.slice(1, -1)]);
    }
    return dOfNodes(fitPath(l, opts.err ?? cell * 0.35, true));
  }).join(" ");
}
// metaballs: each ball's outline (alone) is a circle of radius r; nearby balls melt together smoothly
export type Ball = [number, number, number];
export function metaballs(balls: Ball[]) {
  return (x: number, y: number) => { let s = 0; for (const [cx, cy, r] of balls) { const R2 = r * r * 2.56, d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 < R2) { const q = 1 - d2 / R2; s += q * q; } } return s; };
}
export function ballsBox(balls: Ball[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y, r] of balls) { x0 = Math.min(x0, x - r * 1.3); y0 = Math.min(y0, y - r * 1.3); x1 = Math.max(x1, x + r * 1.3); y1 = Math.max(y1, y + r * 1.3); }
  return [x0, y0, x1, y1];
}
// a blob from balls; shade = shift every ball toward the light and shrink it (stays inside the base blob: toon light / shadow tones)
export const blobD = (balls: Ball[], o: { flatBottom?: number; poly?: number; res?: number } = {}) => traceD(metaballs(balls), ballsBox(balls), o);
export const shade = (balls: Ball[], k: number, lx: number, ly: number): Ball[] => balls.map(([x, y, r]) => [x + lx * (1 - k) * r, y + ly * (1 - k) * r, r * k]);
