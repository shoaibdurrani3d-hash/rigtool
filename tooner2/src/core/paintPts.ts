// A fill's control points (owner 2026-12-08: "gradient / freeform not working with FFD, liquify, warp"): the points that place a fill in
// its shape - freeform colour points, linear gradient ends, radial centre (+ a point on its rim), a picture / pattern tile origin - so a
// tool that bends the outline (FFD reshape, Liquify) moves them the same way and the colours follow the shape.
import type { Paint } from "./types";

type P2 = [number, number];
export function paintPoints(p: Paint | null | undefined): P2[] {
  if (!p) return [];
  if (p.type === "freeform") return p.points.map((q) => [q.x, q.y]);
  if (p.type === "linear") return [[p.x0, p.y0], [p.x1, p.y1]];
  if (p.type === "radial") return [[p.cx, p.cy], [p.cx + p.r, p.cy]];
  if (p.type === "texture") return [[p.ox, p.oy], [p.ox + p.scale, p.oy]];
  return [];
}
export function withPaintPoints(p: Paint | null, pts: P2[]): Paint | null {
  if (!p || pts.length !== paintPoints(p).length) return p;
  if (p.type === "freeform") return { ...p, points: p.points.map((q, i) => ({ ...q, x: pts[i][0], y: pts[i][1] })) };
  if (p.type === "linear") return { ...p, x0: pts[0][0], y0: pts[0][1], x1: pts[1][0], y1: pts[1][1] };
  if (p.type === "radial") return { ...p, cx: pts[0][0], cy: pts[0][1], r: Math.max(0.5, Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])) };
  if (p.type === "texture") return { ...p, ox: pts[0][0], oy: pts[0][1], scale: Math.max(0.5, Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])) };
  return p;
}
export const mapPaintPts = (p: Paint | null, f: (x: number, y: number) => P2): Paint | null => withPaintPoints(p, paintPoints(p).map(([x, y]) => f(x, y)));
