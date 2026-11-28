// Snapping (Ctrl+; or the Snap button): while drawing / editing, the pointer jumps to anchor points, shape centres, onto outlines (edges),
// to horizontal / vertical alignment with other points (smart guides) or to a grid. Hidden shapes are skipped; locked ones are targets too
// (lock a Turntable view and trace its corners). Distance in screen pixels. The candidates are indexed once per scene (a grid of buckets).
import type { Id, Scene } from "../core/types";
import { geomToPaths } from "../core/paths";
import { worldAff, affApply } from "../core/geom";

export interface SnapOpts { on: boolean; points: boolean; edges: boolean; centers: boolean; guides: boolean; grid: boolean; gridSize: number; dist: number }
const KEY = "t2.snap";
const load = (): SnapOpts => { const d: SnapOpts = { on: true, points: true, edges: true, centers: true, guides: true, grid: false, gridSize: 50, dist: 8 }; try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return d; } };
export const snapOpts: SnapOpts = load();
const subs = new Set<() => void>();
export const onSnapChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setSnap(p: Partial<SnapOpts>) { Object.assign(snapOpts, p); try { localStorage.setItem(KEY, JSON.stringify(snapOpts)); } catch { /* private mode */ } subs.forEach((f) => f()); }

export type SnapKind = "point" | "center" | "edge" | "guide" | "grid";
export interface SnapHit { x: number; y: number; kind: SnapKind; guides: [number, number, number, number][] }
type P = [number, number];
interface Index { pts: P[]; centers: P[]; segs: [number, number, number, number][]; cell: number; bp: Map<string, number[]>; bc: Map<string, number[]>; bs: Map<string, number[]>; xs: number[]; ys: number[] }
const CELL = 120;
const keyOf = (i: number, j: number) => i + "," + j;
function build(sc: Scene, exclude: Set<Id>): Index {
  const ix: Index = { pts: [], centers: [], segs: [], cell: CELL, bp: new Map(), bc: new Map(), bs: new Map(), xs: [], ys: [] };
  const hidden = (id: Id): boolean => { for (let n = sc.nodes[id]; n; n = n.parent ? sc.nodes[n.parent] : undefined!) { if (!n.visible || exclude.has(n.id)) return true; } return false; };
  const put = (m: Map<string, number[]>, x: number, y: number, k: number) => { const kk = keyOf(Math.floor(x / CELL), Math.floor(y / CELL)); let a = m.get(kk); if (!a) m.set(kk, (a = [])); a.push(k); };
  let shapes = 0;
  for (const n of Object.values(sc.nodes)) {
    if (n.kind !== "shape" || hidden(n.id) || n.name.endsWith("cast shadow")) continue;
    if (++shapes > 20000) break;
    const m = worldAff(sc, n);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of geomToPaths(n.geom)) {
      const N = s.nodes.map((q) => ({ p: affApply(m, q.x, q.y), o: affApply(m, q.x + q.ox, q.y + q.oy), i: affApply(m, q.x + q.ix, q.y + q.iy) }));
      if (N.length > 4000) continue;
      for (const q of N) { ix.pts.push(q.p); put(ix.bp, q.p[0], q.p[1], ix.pts.length - 1); x0 = Math.min(x0, q.p[0]); x1 = Math.max(x1, q.p[0]); y0 = Math.min(y0, q.p[1]); y1 = Math.max(y1, q.p[1]); }
      const nseg = s.closed ? N.length : N.length - 1;
      for (let k = 0; k < nseg; k++) {      // the outline as short straight pieces (curves sampled)
        const a = N[k], b = N[(k + 1) % N.length], curved = a.o[0] !== a.p[0] || a.o[1] !== a.p[1] || b.i[0] !== b.p[0] || b.i[1] !== b.p[1], steps = curved ? 10 : 1;
        let prev = a.p;
        for (let t = 1; t <= steps; t++) {
          const u = t / steps, v = 1 - u, cur: P = curved ? [v * v * v * a.p[0] + 3 * v * v * u * a.o[0] + 3 * v * u * u * b.i[0] + u * u * u * b.p[0], v * v * v * a.p[1] + 3 * v * v * u * a.o[1] + 3 * v * u * u * b.i[1] + u * u * u * b.p[1]] : b.p;
          ix.segs.push([prev[0], prev[1], cur[0], cur[1]]); const si = ix.segs.length - 1;
          const cx0 = Math.floor(Math.min(prev[0], cur[0]) / CELL), cx1 = Math.floor(Math.max(prev[0], cur[0]) / CELL), cy0 = Math.floor(Math.min(prev[1], cur[1]) / CELL), cy1 = Math.floor(Math.max(prev[1], cur[1]) / CELL);
          if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) <= 400) for (let i = cx0; i <= cx1; i++) for (let j = cy0; j <= cy1; j++) { const kk = keyOf(i, j); let arr = ix.bs.get(kk); if (!arr) ix.bs.set(kk, (arr = [])); arr.push(si); }
          prev = cur;
        }
      }
    }
    if (x1 >= x0) { const c: P = [(x0 + x1) / 2, (y0 + y1) / 2]; ix.centers.push(c); put(ix.bc, c[0], c[1], ix.centers.length - 1); }
  }
  ix.xs = ix.pts.map((_, i) => i).sort((a, b) => ix.pts[a][0] - ix.pts[b][0]);
  ix.ys = ix.pts.map((_, i) => i).sort((a, b) => ix.pts[a][1] - ix.pts[b][1]);
  return ix;
}
let cache: { scene: Scene | null; key: string; ix: Index | null } = { scene: null, key: "", ix: null };
function indexFor(sc: Scene, exclude: Set<Id>): Index {
  const key = [...exclude].sort().join(",");
  if (cache.scene !== sc || cache.key !== key || !cache.ix) cache = { scene: sc, key, ix: build(sc, exclude) };
  return cache.ix!;
}
function nearestIn(ix: Index, m: Map<string, number[]>, list: P[], x: number, y: number, r: number): P | null {
  let best: P | null = null, bd = r;
  const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((y - r) / CELL), j1 = Math.floor((y + r) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of m.get(keyOf(i, j)) ?? []) { const q = list[k], d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = q; } }
  return best;
}
// nearest along one axis (sorted index): the point whose x (or y) is closest to v
function axisNear(ix: Index, order: number[], axis: 0 | 1, v: number, r: number): P | null {
  let lo = 0, hi = order.length - 1; if (hi < 0) return null;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ix.pts[order[mid]][axis] < v) lo = mid + 1; else hi = mid; }
  let best: P | null = null, bd = r;
  for (const k of [lo - 1, lo]) { if (k < 0 || k >= order.length) continue; const q = ix.pts[order[k]], d = Math.abs(q[axis] - v); if (d < bd) { bd = d; best = q; } }
  return best;
}
// where the pointer goes; null = no snap
export function snapAt(sc: Scene, x: number, y: number, zoom: number, exclude: Set<Id> = new Set()): SnapHit | null {
  const o = snapOpts; if (!o.on) return null;
  const r = o.dist / Math.max(1e-6, zoom), ix = indexFor(sc, exclude);
  if (o.points) { const q = nearestIn(ix, ix.bp, ix.pts, x, y, r); if (q) return { x: q[0], y: q[1], kind: "point", guides: [] }; }
  if (o.centers) { const q = nearestIn(ix, ix.bc, ix.centers, x, y, r); if (q) return { x: q[0], y: q[1], kind: "center", guides: [] }; }
  if (o.edges) {
    let best: P | null = null, bd = r; const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((y - r) / CELL), j1 = Math.floor((y + r) / CELL), seen = new Set<number>();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of ix.bs.get(keyOf(i, j)) ?? []) {
      if (seen.has(k)) continue; seen.add(k);
      const [ax, ay, bx, by] = ix.segs[k], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)), px = ax + dx * t, py = ay + dy * t, d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = [px, py]; }
    }
    if (best) return { x: best[0], y: best[1], kind: "edge", guides: [] };
  }
  let sx = x, sy = y; const guides: SnapHit["guides"] = [];
  if (o.guides) {
    const gx = axisNear(ix, ix.xs, 0, x, r), gy = axisNear(ix, ix.ys, 1, y, r);
    if (gx) { sx = gx[0]; guides.push([gx[0], gx[1], gx[0], y]); }
    if (gy) { sy = gy[1]; guides.push([gy[0], gy[1], x, gy[1]]); }
    if (guides.length) { for (const g of guides) { if (g[0] === g[2]) g[3] = sy; else g[2] = sx; } return { x: sx, y: sy, kind: "guide", guides }; }
  }
  if (o.grid && o.gridSize > 0) { const gs = o.gridSize, qx = Math.round(x / gs) * gs, qy = Math.round(y / gs) * gs; if (Math.abs(qx - x) < r || Math.abs(qy - y) < r) return { x: Math.abs(qx - x) < r ? qx : x, y: Math.abs(qy - y) < r ? qy : y, kind: "grid", guides: [] }; }
  return null;
}
// the marker at the snapped point (and the guide lines)
export function drawSnap(x: CanvasRenderingContext2D, px: number, h: SnapHit) {
  x.save(); x.strokeStyle = "#ff4fd8"; x.fillStyle = "#ff4fd8"; x.lineWidth = 1.5 * px;
  for (const g of h.guides) { x.setLineDash([4 * px, 3 * px]); x.beginPath(); x.moveTo(g[0], g[1]); x.lineTo(g[2], g[3]); x.stroke(); x.setLineDash([]); }
  const r = 5 * px;
  if (h.kind === "point") x.strokeRect(h.x - r, h.y - r, 2 * r, 2 * r);
  else if (h.kind === "center") { x.beginPath(); x.arc(h.x, h.y, r, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.moveTo(h.x - r * 1.6, h.y); x.lineTo(h.x + r * 1.6, h.y); x.moveTo(h.x, h.y - r * 1.6); x.lineTo(h.x, h.y + r * 1.6); x.stroke(); }
  else if (h.kind === "edge") { x.beginPath(); x.moveTo(h.x - r, h.y - r); x.lineTo(h.x + r, h.y + r); x.moveTo(h.x + r, h.y - r); x.lineTo(h.x - r, h.y + r); x.stroke(); }
  else { x.beginPath(); x.arc(h.x, h.y, r * 0.6, 0, Math.PI * 2); x.fill(); }
  x.font = `${11 * px}px system-ui, sans-serif`; x.fillText({ point: "point", center: "centre", edge: "edge", guide: "aligned", grid: "grid" }[h.kind], h.x + 8 * px, h.y + 14 * px);
  x.restore();
}
