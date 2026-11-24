// Boolean operations on vector paths (unite, subtract, intersect, exclude).
// Paths are flattened, clipped robustly with polygon-clipping, then simplified
// and refitted with smooth Bezier curves so the result stays editable.
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import { flatten, node, type P2, type VNode, type VPath } from "./geom";

export type BoolOp = "unite" | "subtract" | "intersect" | "exclude";

function toPolys(paths: VPath[]): MultiPolygon {
  const rings: Ring[] = [];
  for (const p of paths) {
    if (p.nodes.length < 3) continue;
    const f = flatten({ ...p, closed: true }, 0.2);
    const r: Ring = f.pts.map((q) => [q.x, q.y] as [number, number]);
    if (r.length >= 3) rings.push(r);
  }
  // each source path is its own polygon; overlaps inside one shape are united first
  if (!rings.length) return [];
  const polys = rings.map((r) => [r] as Polygon);
  return polygonClipping.union(polys[0], ...polys.slice(1)) as MultiPolygon;
}

export function booleanOp(op: BoolOp, base: VPath[], others: VPath[][]): VPath[] {
  const a = toPolys(base);
  const bs = others.map(toPolys);
  let res: MultiPolygon;
  if (op === "unite") res = polygonClipping.union(a, ...bs);
  else if (op === "subtract") res = polygonClipping.difference(a, ...bs);
  else if (op === "intersect") res = polygonClipping.intersection(a, ...bs);
  else res = polygonClipping.xor(a, ...bs);
  const out: VPath[] = [];
  for (const poly of res) for (const ring of poly) out.push(fitRing(ring.slice(0, -1) as P2[]));
  return out;
}

// Ramer-Douglas-Peucker on a closed ring
function rdp(pts: P2[], eps: number): P2[] {
  if (pts.length < 4) return pts;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps && mi > 0) { keep[mi] = true; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Turn a polygon ring back into a path: sharp corners stay corners, smooth
// runs get Catmull-Rom handles.
export function fitRing(ring: P2[]): VPath {
  // split the closed ring at the point farthest from its start, simplify both halves
  let far = 0, fd = -1;
  for (let i = 0; i < ring.length; i++) { const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (d > fd) { fd = d; far = i; } }
  const h1 = rdp(ring.slice(0, far + 1), 0.6), h2 = rdp(ring.slice(far).concat([ring[0]]), 0.6);
  const pts = h1.concat(h2.slice(1, -1));
  const n = pts.length;
  const nodes: VNode[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const v1: P2 = [p[0] - a[0], p[1] - a[1]], v2: P2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(v1[0], v1[1]) || 1, l2 = Math.hypot(v2[0], v2[1]) || 1;
    const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2);
    if (cos > 0.85 && n > 8) {
      // gentle bend: smooth node, handles a third of the neighbouring segments
      const tx = (b[0] - a[0]) / 2, ty = (b[1] - a[1]) / 2, tl = Math.hypot(tx, ty) || 1;
      nodes.push(node(p[0], p[1], (-tx / tl) * l1 / 3, (-ty / tl) * l1 / 3, (tx / tl) * l2 / 3, (ty / tl) * l2 / 3, true));
    } else nodes.push(node(p[0], p[1]));
  }
  return { closed: true, nodes };
}

// signed area of a path (for tests / orientation)
export function area(paths: VPath[]): number {
  let s = 0;
  for (const p of paths) {
    const f = flatten({ ...p, closed: true }, 0.2).pts;
    for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; s += a.x * b.y - b.x * a.y; }
  }
  return s / 2;
}
