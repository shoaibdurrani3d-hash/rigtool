// Bone Editor › Subdivision as a real triangle mesh (owner 2026-12-20, CTA "Subdivide Surface for Smooth Animation": "it's not just the
// density but also the expand and alignment slider that's adding detail"). Cartoon Animator cuts each layer into triangles: points along
// the layer's outline (Alignment = how many: the edge follows the shape closely), the outline pushed out past the picture (Expand = a band
// of triangles round it), and points inside (Density = the size of the inner triangles). The bones move only the mesh's points; the art is
// carried by its triangle - Low density bends in facets, High smoothly. Here: the outline loops (traced from the layer's pixels, see
// render/layerEdge.ts) + a jittered triangular lattice inside -> Delaunay triangles -> the ones inside the outline are kept.
// meshAt: where the skin puts a point of the art = its triangle's three bent points, blended by the point's place in the triangle.
type P = [number, number];
export interface SubMesh { V: Float64Array; T: Int32Array; x0: number; y0: number; cs: number; nx: number; ny: number; cells: Int32Array[]; key: string }

const inLoops = (loops: P[][], x: number, y: number) => {      // even-odd over every loop
  let c = false; for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [xi, yi] = l[i], [xj, yj] = l[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; }
  return c;
};
const segD2 = (px: number, py: number, a: P, b: P) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1e-12; let u = ((px - a[0]) * vx + (py - a[1]) * vy) / L; u = u < 0 ? 0 : u > 1 ? 1 : u; const ex = px - a[0] - vx * u, ey = py - a[1] - vy * u; return ex * ex + ey * ey; };

// Bowyer-Watson with neighbour links (walk to the point's triangle, grow the cavity through neighbours, fan it from the point)
function delaunay(pts: number[]): number[] {
  const n = pts.length / 2; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, pts[2 * i]); x1 = Math.max(x1, pts[2 * i]); y0 = Math.min(y0, pts[2 * i + 1]); y1 = Math.max(y1, pts[2 * i + 1]); }
  const d = Math.max(x1 - x0, y1 - y0, 1e-6) * 20, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, P2 = [...pts, cx - d, cy - d, cx + d, cy - d, cx, cy + d];
  const X = (i: number) => P2[2 * i], Y = (i: number) => P2[2 * i + 1];
  const orient = (a: number, b: number, c: number) => (X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a));
  const V: number[] = [], N: number[] = [], alive: boolean[] = [], free: number[] = [];
  const mk = (a: number, b: number, c: number) => { const t = free.length ? free.pop()! : alive.length; V[3 * t] = a; V[3 * t + 1] = b; V[3 * t + 2] = c; N[3 * t] = N[3 * t + 1] = N[3 * t + 2] = -1; alive[t] = true; return t; };
  { const s = n; if (orient(s, s + 1, s + 2) > 0) mk(s, s + 1, s + 2); else mk(s, s + 2, s + 1); }
  const inCircle = (t: number, px: number, py: number) => {
    const ax = X(V[3 * t]) - px, ay = Y(V[3 * t]) - py, bx = X(V[3 * t + 1]) - px, by = Y(V[3 * t + 1]) - py, qx = X(V[3 * t + 2]) - px, qy = Y(V[3 * t + 2]) - py;
    return (ax * ax + ay * ay) * (bx * qy - qx * by) - (bx * bx + by * by) * (ax * qy - qx * ay) + (qx * qx + qy * qy) * (ax * by - bx * ay) > 0;
  };
  let last = 0;
  for (let p = 0; p < n; p++) {
    const px = X(p), py = Y(p);
    // walk to the triangle holding p
    let t = alive[last] ? last : alive.findIndex(Boolean), guard = 0;
    walk: while (guard++ < 4 * alive.length + 10) {
      for (let k = 0; k < 3; k++) { const a = V[3 * t + ((k + 1) % 3)], b = V[3 * t + ((k + 2) % 3)]; if ((X(b) - X(a)) * (py - Y(a)) - (Y(b) - Y(a)) * (px - X(a)) < 0) { const nb = N[3 * t + k]; if (nb < 0) break walk; t = nb; continue walk; } }
      break;
    }
    // the cavity: triangles whose circle holds p, reached through neighbours
    const bad = new Set<number>([t]), stack = [t];
    while (stack.length) { const q = stack.pop()!; for (let k = 0; k < 3; k++) { const nb = N[3 * q + k]; if (nb >= 0 && !bad.has(nb) && inCircle(nb, px, py)) { bad.add(nb); stack.push(nb); } } }
    const edges: [number, number, number, number][] = [];      // a, b (CCW in the bad triangle), the triangle outside, its slot pointing back
    for (const q of bad) for (let k = 0; k < 3; k++) { const nb = N[3 * q + k]; if (nb >= 0 && bad.has(nb)) continue; const a = V[3 * q + ((k + 1) % 3)], b = V[3 * q + ((k + 2) % 3)]; let back = -1; if (nb >= 0) for (let j = 0; j < 3; j++) if (N[3 * nb + j] === q) back = j; edges.push([a, b, nb, back]); }
    for (const q of bad) { alive[q] = false; free.push(q); }
    const byStart = new Map<number, number>(), made: number[] = [];
    for (const [a, b, nb, back] of edges) { const nt = mk(a, b, p); N[3 * nt + 2] = nb; if (nb >= 0 && back >= 0) N[3 * nb + back] = nt; byStart.set(a, nt); made.push(nt); }
    for (const nt of made) { const b = V[3 * nt + 1], y = byStart.get(b); if (y !== undefined) { N[3 * nt] = y; N[3 * y + 1] = nt; } }
    last = made[0] ?? last;
  }
  const out: number[] = [];
  for (let t = 0; t < alive.length; t++) if (alive[t] && V[3 * t] < n && V[3 * t + 1] < n && V[3 * t + 2] < n) out.push(V[3 * t], V[3 * t + 1], V[3 * t + 2]);
  return out;
}

// loops = the layer's outline (already expanded / aligned), h = the inner triangles' size; full = a box (Area: Full Image) is the outline
export function buildSubMesh(loops: P[][], h: number, key = "", rings: P[][] = []): SubMesh | null {
  const L = loops.filter((l) => l.length > 2); if (!L.length || !(h > 0)) return null; const Rg = rings.filter((l) => l.length > 2);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of L) for (const [x, y] of l) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pts: number[] = []; for (const l of L) for (const [x, y] of l) pts.push(x, y);
  for (const l of Rg) for (const [x, y] of l) if (inLoops(L, x, y)) pts.push(x, y);      // Alignment rows: points that follow the art's outline inside the border
  // inner points: a triangular lattice, jittered a little (CTA's mesh is irregular), kept off the outline by half a triangle
  let seed = 12345; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const rh = h * 0.866, keep2 = (h * 0.5) ** 2;
  for (let j = 0, y = y0 + rh / 2; y < y1; j++, y += rh) for (let x = x0 + (j % 2 ? h / 2 : h / 4); x < x1; x += h) {
    const px = x + rnd() * h * 0.3, py = y + rnd() * h * 0.3; if (!inLoops(L, px, py)) continue;
    let near = false; for (const l of [...L, ...Rg]) { for (let i = 0; i < l.length && !near; i++) if (segD2(px, py, l[i], l[(i + 1) % l.length]) < keep2) near = true; if (near) break; }
    if (!near) pts.push(px, py);
  }
  const tri = delaunay(pts), T: number[] = [];
  for (let i = 0; i < tri.length; i += 3) { const a = tri[i], b = tri[i + 1], c = tri[i + 2], cx = (pts[2 * a] + pts[2 * b] + pts[2 * c]) / 3, cy = (pts[2 * a + 1] + pts[2 * b + 1] + pts[2 * c + 1]) / 3; if (inLoops(L, cx, cy)) T.push(a, b, c); }
  if (!T.length) return null;
  // a grid of cells -> the triangles over each (finding a point's triangle fast)
  const cs = Math.max(h, (Math.max(x1 - x0, y1 - y0) || 1) / 64), nx = Math.max(1, Math.ceil((x1 - x0) / cs) + 1), ny = Math.max(1, Math.ceil((y1 - y0) / cs) + 1), lists: number[][] = Array.from({ length: nx * ny }, () => []);
  for (let t = 0; t < T.length / 3; t++) { let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; for (let k = 0; k < 3; k++) { const v = T[3 * t + k]; a0 = Math.min(a0, pts[2 * v]); a1 = Math.max(a1, pts[2 * v]); b0 = Math.min(b0, pts[2 * v + 1]); b1 = Math.max(b1, pts[2 * v + 1]); }
    for (let j = Math.floor((b0 - y0) / cs); j <= Math.floor((b1 - y0) / cs); j++) for (let i = Math.floor((a0 - x0) / cs); i <= Math.floor((a1 - x0) / cs); i++) if (i >= 0 && j >= 0 && i < nx && j < ny) lists[j * nx + i].push(t); }
  return { V: Float64Array.from(pts), T: Int32Array.from(T), x0, y0, cs, nx, ny, cells: lists.map((l) => Int32Array.from(l)), key };
}
// the triangle holding (x, y) and its weights; outside the mesh: the nearest triangle near by (weights past 0..1: carried on smoothly), or null far away
export function meshLocate(M: SubMesh, x: number, y: number): [number, number, number, number] | null {
  const V = M.V, T = M.T, ci = Math.floor((x - M.x0) / M.cs), cj = Math.floor((y - M.y0) / M.cs);
  const bary = (t: number): [number, number, number] => { const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2], ax = V[2 * a], ay = V[2 * a + 1], v0x = V[2 * b] - ax, v0y = V[2 * b + 1] - ay, v1x = V[2 * c] - ax, v1y = V[2 * c + 1] - ay, v2x = x - ax, v2y = y - ay, den = v0x * v1y - v1x * v0y || 1e-12, v = (v2x * v1y - v1x * v2y) / den, w = (v0x * v2y - v2x * v0y) / den; return [1 - v - w, v, w]; };
  let best = -1, bd = Infinity, bb: [number, number, number] = [1, 0, 0];
  for (let r = 0; r <= 2; r++) {
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (i < 0 || j < 0 || i >= M.nx || j >= M.ny || (r && Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r)) continue;
      for (const t of M.cells[j * M.nx + i]) { const w = bary(t), out = Math.max(0, -w[0]) + Math.max(0, -w[1]) + Math.max(0, -w[2]); if (out <= 1e-9) return [t, w[0], w[1], w[2]]; if (out < bd) { bd = out; best = t; bb = w; } }
    }
    if (best >= 0 && r >= 1) break;
  }
  return best >= 0 && bd < 1.5 ? [best, bb[0], bb[1], bb[2]] : null;
}
// the mesh's points bent: f = the skin (a point -> where it goes)
export function bendMesh(M: SubMesh, f: (x: number, y: number) => [number, number]): Float64Array {
  const out = new Float64Array(M.V.length); for (let i = 0; i < M.V.length; i += 2) { const r = f(M.V[i], M.V[i + 1]); out[i] = r[0]; out[i + 1] = r[1]; } return out;
}
export function meshAt(M: SubMesh, bent: Float64Array, x: number, y: number): [number, number] | null {
  const L = meshLocate(M, x, y); if (!L) return null; const [t, u, v, w] = L, a = M.T[3 * t], b = M.T[3 * t + 1], c = M.T[3 * t + 2];
  return [u * bent[2 * a] + v * bent[2 * b] + w * bent[2 * c], u * bent[2 * a + 1] + v * bent[2 * b + 1] + w * bent[2 * c + 1]];
}
// the inner triangles' size for Density 1..10 (CTA Low = a few big triangles, High = many small ones)
export const subSize = (span: number, d: number) => span / (4 + Math.max(1, Math.min(10, d)) * 5);
