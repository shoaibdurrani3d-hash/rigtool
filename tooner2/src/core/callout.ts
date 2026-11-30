// Callouts, pins, draw-on (owner round 7 phase 7b). A Text Motion block can point at something: an object (it follows it) or a point (a pin
// on the map). The arrow is drawn by the renderer every frame from the label's edge to the target, growing over its draw-on time, in a
// style (curve, hand-drawn, straight, bracket) with a head (arrow, triangle, dot, pin). "Follow" keeps the label at the same offset from
// its target when the target moves (keys / edits): the label's position is re-based on edits and re-posed with the playhead.
// Any open path can draw itself on too (extra.drawOn): routes on maps, underlines, scribbles.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { geomToPaths, type SubPath } from "./paths";
import { worldBox } from "./gradients";
import { tmOf, type TMSpec } from "./textmotion";

export type ArrowStyle = "curve" | "hand" | "straight" | "bracket" | "none";
export type HeadKind = "arrow" | "triangle" | "dot" | "pin" | "none";
export type Side = "auto" | "center" | "top" | "bottom" | "left" | "right";      // auto = the point of its box facing the label
export interface ArrowSpec { style: ArrowStyle; head: HeadKind; color: string; width: number; outline: string | null; bend: number; gap: number; delay: number; dur: number; headSize: number }
export interface Callout { target: Id | null; px: number; py: number; side: Side; follow: boolean; base?: { x: number; y: number; ax: number; ay: number }; arrow: ArrowSpec }
export const defaultArrow = (): ArrowSpec => ({ style: "hand", head: "arrow", color: "#ffffff", width: 5, outline: "#141018", bend: 0.35, gap: 18, delay: 4, dur: 12, headSize: 22 });
export const calloutOf = (n: SceneNode | undefined): Callout | null => ((tmOf(n) as (TMSpec & { callout?: Callout }) | null)?.callout ?? null);

// the subtree's shapes in world space (no camera) -> a point on its box
export function anchorOf(s: Scene, id: Id, side: Side = "center"): [number, number] | null {
  const n = s.nodes[id]; if (!n) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (q: SceneNode) => { if (q.kind === "group") { q.children.forEach((c) => s.nodes[c] && eat(s.nodes[c])); return; } const b = worldBox(s, q); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); };
  eat(n); if (!(x1 >= x0)) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return side === "top" ? [cx, y0] : side === "bottom" ? [cx, y1] : side === "left" ? [x0, cy] : side === "right" ? [x1, cy] : [cx, cy];
}
export const targetPoint = (s: Scene, c: Callout): [number, number] => (c.target && s.nodes[c.target] ? anchorOf(s, c.target, c.side) ?? [c.px, c.py] : [c.px, c.py]);

// ---- arrow geometry (world points) ----
const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
// where a ray from the box centre toward (tx, ty) leaves the box (+ gap)
export function boxEdge(cx: number, cy: number, hw: number, hh: number, tx: number, ty: number, gap: number): [number, number] {
  const dx = tx - cx, dy = ty - cy, k = Math.min(hw / Math.max(1e-6, Math.abs(dx)), hh / Math.max(1e-6, Math.abs(dy))), L = Math.hypot(dx, dy) || 1;
  return [cx + dx * k + (dx / L) * gap, cy + dy * k + (dy / L) * gap];
}
export function arrowPoints(a: [number, number], b: [number, number], style: ArrowStyle, bend: number, seed = 1): [number, number][] {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, N = 28, out: [number, number][] = [];
  if (style === "straight") return [a, b];
  if (style === "bracket") { const mx = Math.abs(dx) > Math.abs(dy) ? b[0] : a[0], my = Math.abs(dx) > Math.abs(dy) ? a[1] : b[1]; return [a, [mx, my], b]; }
  const cx = (a[0] + b[0]) / 2 + nx * bend * L, cy = (a[1] + b[1]) / 2 + ny * bend * L;      // a quadratic curve bowed sideways
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t; let x = u * u * a[0] + 2 * u * t * cx + t * t * b[0], y = u * u * a[1] + 2 * u * t * cy + t * t * b[1];
    if (style === "hand" && i > 0 && i < N) { const w = Math.sin(t * Math.PI) * Math.min(6, L * 0.012) * (hash(seed, Math.floor(t * 5)) - 0.5) * 2; x += nx * w; y += ny * w; }      // a slight hand wobble
    out.push([x, y]);
  }
  return out;
}
// the first fraction p of a polyline (by length)
export function trimPoints(pts: [number, number][], p: number): [number, number][] {
  if (p >= 1 || pts.length < 2) return pts; if (p <= 0) return [pts[0]];
  const seg = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1])), total = seg.reduce((x, y) => x + y, 0), goal = total * p, out: [number, number][] = [pts[0]];
  let acc = 0; for (let i = 0; i < seg.length; i++) { if (acc + seg[i] >= goal) { const k = (goal - acc) / (seg[i] || 1); out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]); return out; } acc += seg[i]; out.push(pts[i + 1]); }
  return out;
}
const r1 = (v: number) => Math.round(v * 2) / 2;
export const polyD = (pts: [number, number][], closed = false) => "M " + pts.map((q) => r1(q[0]) + " " + r1(q[1])).join(" L ") + (closed ? " Z" : "");
// the head at the tip, pointing along (dx, dy): stroke-only V, filled triangle, dot, or a map pin (filled, with a hole)
export function headGeom(kind: HeadKind, tip: [number, number], dx: number, dy: number, size: number): { geom: Geom; filled: boolean } | null {
  const L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = -uy, py = ux, s = size;
  if (kind === "arrow") return { geom: { type: "path", d: polyD([[tip[0] - ux * s + px * s * 0.6, tip[1] - uy * s + py * s * 0.6], tip, [tip[0] - ux * s - px * s * 0.6, tip[1] - uy * s - py * s * 0.6]]) }, filled: false };
  if (kind === "triangle") return { geom: { type: "path", d: polyD([[tip[0] - ux * s + px * s * 0.55, tip[1] - uy * s + py * s * 0.55], tip, [tip[0] - ux * s - px * s * 0.55, tip[1] - uy * s - py * s * 0.55]], true) }, filled: true };
  if (kind === "dot") return { geom: { type: "path", d: circleD(tip[0], tip[1], s * 0.4) }, filled: true };
  if (kind === "pin") {      // a teardrop with a hole, tip on the point (cubic curves only: boxes read the numbers as x / y pairs)
    const r = s * 0.55, cx = tip[0], cy = tip[1] - s * 1.25, k = r * 0.5523;
    const d = `M ${r1(cx)} ${r1(tip[1])} C ${r1(cx - r * 0.3)} ${r1(tip[1] - s * 0.35)} ${r1(cx - r)} ${r1(cy + r * 0.6)} ${r1(cx - r)} ${r1(cy)} C ${r1(cx - r)} ${r1(cy - k)} ${r1(cx - k)} ${r1(cy - r)} ${r1(cx)} ${r1(cy - r)} C ${r1(cx + k)} ${r1(cy - r)} ${r1(cx + r)} ${r1(cy - k)} ${r1(cx + r)} ${r1(cy)} C ${r1(cx + r)} ${r1(cy + r * 0.6)} ${r1(cx + r * 0.3)} ${r1(tip[1] - s * 0.35)} ${r1(cx)} ${r1(tip[1])} Z `;
    return { geom: { type: "path", d: d + circleD(cx, cy, r * 0.38), evenodd: true }, filled: true };
  }
  return null;
}
const circleD = (x: number, y: number, r: number) => { const k = r * 0.5523; return `M ${r1(x + r)} ${r1(y)} C ${r1(x + r)} ${r1(y + k)} ${r1(x + k)} ${r1(y + r)} ${r1(x)} ${r1(y + r)} C ${r1(x - k)} ${r1(y + r)} ${r1(x - r)} ${r1(y + k)} ${r1(x - r)} ${r1(y)} C ${r1(x - r)} ${r1(y - k)} ${r1(x - k)} ${r1(y - r)} ${r1(x)} ${r1(y - r)} C ${r1(x + k)} ${r1(y - r)} ${r1(x + r)} ${r1(y - k)} ${r1(x + r)} ${r1(y)} Z`; };

// ---- follow: the label keeps its offset from the target ----
const tmGroups = (s: Scene) => Object.values(s.nodes).filter((n) => n.kind === "group" && calloutOf(n)?.follow && calloutOf(n)?.target);
// put every following label at base + (target now - target at base); labels with their own position keys, or changed in `skip`, stay
export function applyFollow(s: Scene, skip?: Scene): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const g of tmGroups(s)) {
    const c = calloutOf(g)!; if (!c.base || s.anim?.tracks[g.id]?.["t.x"] || s.anim?.tracks[g.id]?.["t.y"]) continue;
    if (skip && skip.nodes[g.id] && (skip.nodes[g.id].t.x !== g.t.x || skip.nodes[g.id].t.y !== g.t.y)) continue;      // being dragged right now
    const A = targetPoint(s, c), x = c.base.x + (A[0] - c.base.ax), y = c.base.y + (A[1] - c.base.ay);
    if (Math.abs(x - g.t.x) > 1e-6 || Math.abs(y - g.t.y) > 1e-6) { nodes ??= { ...s.nodes }; nodes[g.id] = { ...g, t: { ...g.t, x, y } }; }
  }
  return nodes ? { ...s, nodes } : s;
}
// after an edit: a label the user moved gets a new base (here, against the target here); then labels follow moved targets
export function rebaseFollow(before: Scene, after: Scene): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const g of tmGroups(after)) {
    const b = before.nodes[g.id], c = calloutOf(g)!;
    if (!c.base || !b || b.t.x !== g.t.x || b.t.y !== g.t.y) {      // moved by the user (or new): base = now
      const A = targetPoint(after, c), tm = tmOf(g)! as TMSpec & { callout: Callout };
      nodes ??= { ...after.nodes }; nodes[g.id] = { ...g, extra: { ...(g.extra ?? {}), tm: { ...tm, callout: { ...c, base: { x: g.t.x, y: g.t.y, ax: A[0], ay: A[1] } } } } } as SceneNode;
    }
  }
  return applyFollow(nodes ? { ...after, nodes } : after);
}

// ---- draw-on for any open path (routes, underlines) ----
export interface DrawOn { at: number; dur: number; reverse?: boolean }
export const drawOnOf = (n: SceneNode | undefined): DrawOn | null => ((n?.extra as { drawOn?: DrawOn } | undefined)?.drawOn ?? null);
function flat(sp: SubPath): [number, number][] {
  const out: [number, number][] = []; const ns = sp.nodes, m = sp.closed ? ns.length : ns.length - 1;
  if (ns.length) out.push([ns[0].x, ns[0].y]);
  for (let i = 0; i < m; i++) { const a = ns[i], b = ns[(i + 1) % ns.length], straight = !a.ox && !a.oy && !b.ix && !b.iy;
    if (straight) { out.push([b.x, b.y]); continue; }
    for (let k = 1; k <= 12; k++) { const t = k / 12, u = 1 - t, p1 = [a.x + a.ox, a.y + a.oy], p2 = [b.x + b.ix, b.y + b.iy]; out.push([u * u * u * a.x + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * b.y]); } }
  return out;
}
// the shape drawn up to fraction p (its stroke only; open)
export function drawOnGeom(n: ShapeNode, p: number): Geom {
  const pts = geomToPaths(n.geom).map(flat), d = drawOnOf(n);
  return { type: "path", d: pts.map((q) => polyD(trimPoints(d?.reverse ? [...q].reverse() : q, p))).join(" ") };
}
