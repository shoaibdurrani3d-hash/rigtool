// Muscle look: a "flex" that grows a one-sided bicep on the inside of the elbow
// bend (and a smaller forearm bump outside), for strokes (width points per
// side) and for filled art (screen-space swell); plus shape keys (morph targets).
import { flatten, smoothThrough, type P2, type VNode, type VPath } from "./geom";
import { widthAt, type WidthPt } from "./stroke";
import type { PartItem } from "../rig/svg";

const g = (u: number, c: number, s: number) => Math.exp(-(((u - c) / s) ** 2) * 1.6);
// the arm turns toward its left side (path chest -> elbow -> hand) when z > 0
export function bendSide(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  return z >= 0 ? 1 : -1;
}
// elbow bend in degrees (0 = straight)
export function bendAngle(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  const d1 = Math.atan2(b.y - a.y, b.x - a.x), d2 = Math.atan2(c.y - b.y, c.x - b.x);
  return Math.abs(((((d2 - d1) * 180) / Math.PI + 540) % 360) - 180);
}
export const autoFlexAmount = (deg: number) => Math.max(0, Math.min(1, (deg - 35) / 75));

// width profile of a flexed arm stroke. concaveLeft: the bend is on the stroke's left side
export function flexWidths(widths: WidthPt[], flex: number, concaveLeft: boolean, upper = 0.5): WidthPt[] {
  if (flex <= 0) return widths;
  const bi = upper * 0.52, fo = upper + (1 - upper) * 0.28;
  const us = new Set([0, 1, ...widths.map((w) => w.u)]);
  for (let i = 1; i < 40; i++) us.add(i / 40);
  return [...us].sort((a, b) => a - b).map((u) => {
    const [l, r] = widthAt(widths, u);
    const inner = 1 + flex * (2.8 * g(u, bi, upper * 0.32)) - flex * 0.18 * g(u, upper, 0.05);   // bicep, a pinch at the elbow
    const outer = 1 + flex * (0.55 * g(u, bi, upper * 0.4) + 1.1 * g(u, fo, (1 - upper) * 0.22));   // triceps + forearm
    return concaveLeft ? { u, l: l * inner, r: r * outer } : { u, l: l * outer, r: r * inner };
  });
}
// filled art: points on the inner side of the upper arm swell out, the forearm a little outside
export function flexWarp(S: { x: number; y: number }, E: { x: number; y: number }, W: { x: number; y: number }, flex: number) {
  const side = bendSide(S, E, W);
  const seg = (A: { x: number; y: number }, B: { x: number; y: number }) => { const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1; return { A, ux: dx / L, uy: dy / L, L }; };
  const up = seg(S, E), lo = seg(E, W);
  return (x: number, y: number): P2 => {
    let px = x, py = y;
    for (const [sg, inner, amp, c] of [[up, true, 1.9, 0.5], [lo, false, 0.8, 0.3]] as [typeof up, boolean, number, number][]) {
      const rx = px - sg.A.x, ry = py - sg.A.y, a = (rx * sg.ux + ry * sg.uy) / sg.L, d = -rx * sg.uy + ry * sg.ux;
      if (a < -0.1 || a > 1.1) continue;
      const onInner = Math.sign(d) === side;
      if (onInner !== inner) continue;
      const k = 1 + flex * amp * g(a, c, 0.3);
      px = sg.A.x + sg.ux * a * sg.L - sg.uy * d * k; py = sg.A.y + sg.uy * a * sg.L + sg.ux * d * k;
    }
    return [px, py];
  };
}

// ------------------------------------------------------------ shape keys
// resample a path to n nodes (as a smooth curve) so different drawings can morph
export function resample(p: VPath, n: number): VPath {
  const f = flatten(p, 0.5), pts: P2[] = [];
  const m = p.closed ? n : n - 1;
  for (let i = 0; i <= m; i++) {
    if (p.closed && i === m) break;
    const d = (i / m) * f.length;
    let j = 1;
    while (j < f.pts.length - 1 && f.pts[j].d < d) j++;
    const a = f.pts[j - 1], b = f.pts[j], w = (d - a.d) / Math.max(1e-6, b.d - a.d);
    pts.push([a.x + (b.x - a.x) * w, a.y + (b.y - a.y) * w]);
  }
  return smoothThrough(pts, p.closed);
}
function lerpNode(a: VNode, b: VNode, w: number): VNode {
  return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, ix: a.ix + (b.ix - a.ix) * w, iy: a.iy + (b.iy - a.iy) * w, ox: a.ox + (b.ox - a.ox) * w, oy: a.oy + (b.oy - a.oy) * w, smooth: a.smooth };
}
export function morphPath(a: VPath, b: VPath, w: number): VPath {
  if (w <= 0) return a;
  if (a.nodes.length === b.nodes.length) return { closed: a.closed, nodes: a.nodes.map((n, i) => lerpNode(n, b.nodes[i], w)) };
  const n = Math.max(24, a.nodes.length * 4, b.nodes.length * 4), ra = resample(a, n), rb = resample(b, n);
  return { closed: a.closed, nodes: ra.nodes.map((q, i) => lerpNode(q, rb.nodes[i], w)) };
}
// blend a part's items toward its shape keys (weights 0..1, additive like Blender)
export function morphItems(base: PartItem[], keys: { items: PartItem[]; w: number }[]): PartItem[] {
  const act = keys.filter((k) => k.w > 1e-4);
  if (!act.length) return base;
  return base.map((it, i) => {
    if (it.kind !== "vector") return it;
    let paths = it.paths;
    for (const k of act) {
      const ki = k.items[i];
      if (!ki || ki.kind !== "vector") continue;
      paths = paths.map((p, j) => (ki.paths[j] ? morphPath(p, ki.paths[j], k.w) : p));
    }
    return { ...it, paths };
  });
}
