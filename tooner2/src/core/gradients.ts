// Gradients over several objects (owner round 6 phase 3): one gradient ACROSS a whole selection (each shape shows its part of it) or the
// same gradient on EACH object, at an angle. Also the generator gradient tint: every item's colours mixed toward a gradient across the
// whole generator or within each item.
import type { Id, Paint, Scene, ShapeNode, Stop } from "./types";
import { affApply, affInv, affScale, geomBox, worldAff } from "./geom";

type Box = { x0: number; y0: number; x1: number; y1: number };
export function worldBox(s: Scene, n: ShapeNode): Box {
  const b = geomBox(n.geom), W = worldAff(s, n, false); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]) { const q = affApply(W, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  return { x0, y0, x1, y1 };
}
const union = (bs: Box[]): Box => bs.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
// the gradient line through a box's centre at an angle (0 = left -> right, 90 = top -> bottom), long enough to cover the box
function line(b: Box, angle: number): [number, number, number, number] {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, h = Math.abs(((b.x1 - b.x0) / 2) * c) + Math.abs(((b.y1 - b.y0) / 2) * s);
  return [cx - c * h, cy - s * h, cx + c * h, cy + s * h];
}
// the stops to use: the first gradient among the shapes, else their solid colour -> white
export function stopsOf(shapes: ShapeNode[]): Stop[] {
  for (const n of shapes) if (n.fill && "stops" in n.fill && n.fill.stops.length) return n.fill.stops;
  const c = shapes.find((n) => n.fill?.type === "solid")?.fill as { color: string } | undefined;
  return [{ at: 0, color: c?.color ?? "#4a7bc0" }, { at: 1, color: "#e9f0ff" }];
}
// linear (or radial) gradient across all the shapes (mode "all") or on each one (mode "each"), at an angle; the stops are shared
export function gradientAcross(s: Scene, ids: Id[], angle: number, mode: "all" | "each", kind: "linear" | "radial" = "linear", stops?: Stop[]): Scene {
  const shapes = ids.map((id) => s.nodes[id]).filter((n): n is ShapeNode => !!n && n.kind === "shape");
  if (!shapes.length) return s;
  const st = stops ?? stopsOf(shapes), all = union(shapes.map((n) => worldBox(s, n))), nodes = { ...s.nodes };
  for (const n of shapes) {
    const Wi = affInv(worldAff(s, n, false)), b = mode === "all" ? all : worldBox(s, n);
    let fill: Paint;
    if (kind === "radial") { const [cx, cy] = affApply(Wi, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), r = (Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2) * affScale(Wi); fill = { type: "radial", cx, cy, r, stops: st }; }
    else { const [ax, ay, bx, by] = line(b, angle), p = affApply(Wi, ax, ay), q = affApply(Wi, bx, by); fill = { type: "linear", x0: p[0], y0: p[1], x1: q[0], y1: q[1], stops: st }; }
    nodes[n.id] = { ...n, fill };
  }
  return { ...s, nodes };
}
// the angle of a linear gradient in world space (for the angle field)
export function angleOf(s: Scene, n: ShapeNode): number | null {
  if (n.fill?.type !== "linear") return null;
  const W = worldAff(s, n, false), p = affApply(W, n.fill.x0, n.fill.y0), q = affApply(W, n.fill.x1, n.fill.y1);
  return Math.round(((Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI + 360) % 360);
}

// ---- generator gradient tint ----
export interface GenGrad { on: boolean; mode: "all" | "each"; angle: number; stops: Stop[]; amount: number }
export const defaultGrad = (): GenGrad => ({ on: true, mode: "all", angle: 90, stops: [{ at: 0, color: "#ffd9a0" }, { at: 1, color: "#203060" }], amount: 0.45 });
const hx = (c: string): [number, number, number, string] => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?/i.exec(c.trim()); const v = m ? parseInt(m[1], 16) : 0; return [(v >> 16) & 255, (v >> 8) & 255, v & 255, m?.[2] ?? ""]; };
export function mixHex(a: string, b: string, t: number): string { const p = hx(a), q = hx(b); return "#" + ([0, 1, 2] as const).map((i) => Math.round(p[i] + (q[i] - p[i]) * t).toString(16).padStart(2, "0")).join("") + p[3]; }
export function stopAt(stops: Stop[], u: number): string {
  const S = [...stops].sort((a, b) => a.at - b.at); if (!S.length) return "#ffffff";
  if (u <= S[0].at) return S[0].color; if (u >= S[S.length - 1].at) return S[S.length - 1].color;
  let i = 1; while (S[i].at < u) i++; const a = S[i - 1], b = S[i]; return mixHex(a.color, b.color, (u - a.at) / (b.at - a.at || 1));
}
export function tintPaint(p: Paint | null, c: string, t: number): Paint | null {
  if (!p || t <= 0) return p;
  if (p.type === "solid") return { ...p, color: mixHex(p.color, c, t) };
  if ("stops" in p) return { ...p, stops: p.stops.map((q) => ({ ...q, color: mixHex(q.color, c, t) })) };
  return p;
}
// u (0..1) of a point along the gradient direction inside a box
export function along(b: Box, angle: number, x: number, y: number): number {
  const [ax, ay, bx, by] = line(b, angle), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
  return Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
}
