// Geometry shared by the main thread and the raster workers: affine maths, local bounds, Path2D building, content hashes.
import type { Geom, Paint, Scene, SceneNode, Stroke, Transform } from "./types";

export type Aff = [number, number, number, number, number, number];      // x' = a x + c y + e, y' = b x + d y + f
export const affOf = (t: Transform): Aff => {
  const r = (t.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c * t.sx, s * t.sx, -s * t.sy, c * t.sy, t.x, t.y];
};
export const affMul = (m: Aff, n: Aff): Aff => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const affInv = (m: Aff): Aff => {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
};
export const affApply = (m: Aff, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const affScale = (m: Aff) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

// world matrix of a node (parents first)
export function worldAff(scene: Scene, n: SceneNode): Aff {
  let m = affOf(n.t), p = n.parent ? scene.nodes[n.parent] : undefined;
  while (p) { m = affMul(affOf(p.t), m); p = p.parent ? scene.nodes[p.parent] : undefined; }
  return m;
}

// ---- local bounds (geometry is centred on the node origin) -------------------
export interface Box { x0: number; y0: number; x1: number; y1: number }
const pathBox = new Map<string, Box>();
function boxOfPath(d: string): Box {
  const hit = pathBox.get(d);
  if (hit) return hit;
  const nums = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) { x0 = Math.min(x0, nums[i]); x1 = Math.max(x1, nums[i]); y0 = Math.min(y0, nums[i + 1]); y1 = Math.max(y1, nums[i + 1]); }
  const b = x1 >= x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 0, y1: 0 };
  pathBox.set(d, b);
  return b;
}
export function geomBox(g: Geom): Box {
  switch (g.type) {
    case "rect": return { x0: -g.w / 2, y0: -g.h / 2, x1: g.w / 2, y1: g.h / 2 };
    case "ellipse": return { x0: -g.rx, y0: -g.ry, x1: g.rx, y1: g.ry };
    case "polygon": return { x0: -g.radius, y0: -g.radius, x1: g.radius, y1: g.radius };
    case "path": return boxOfPath(g.d);
  }
}
export const strokePad = (s: Stroke | null) => (s && s.width > 0 ? s.width / 2 + 1 : 1);

// ---- drawing -----------------------------------------------------------------
type P2D = { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void; ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number): void; roundRect?(x: number, y: number, w: number, h: number, r: number): void; rect(x: number, y: number, w: number, h: number): void };
export function tracePath(p: P2D, g: Geom) {
  switch (g.type) {
    case "rect": if (g.r && p.roundRect) p.roundRect(-g.w / 2, -g.h / 2, g.w, g.h, Math.min(g.r, g.w / 2, g.h / 2)); else p.rect(-g.w / 2, -g.h / 2, g.w, g.h); break;
    case "ellipse": p.ellipse(0, 0, Math.max(0, g.rx), Math.max(0, g.ry), 0, 0, Math.PI * 2); break;
    case "polygon": {
      const n = Math.max(3, Math.round(g.sides)), star = g.star && g.star > 0 && g.star < 1, k = star ? n * 2 : n;
      for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / k, r = star && i % 2 ? g.radius * g.star! : g.radius; if (i) p.lineTo(Math.cos(a) * r, Math.sin(a) * r); else p.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      p.closePath();
      break;
    }
    case "path": break;      // built from the path data (see pathOf)
  }
}
export function pathOf(g: Geom): Path2D {
  if (g.type === "path") return new Path2D(g.d);
  const p = new Path2D();
  tracePath(p as unknown as P2D, g);
  return p;
}
// paint the shape into a 2D context whose transform already maps local units to pixels
export function paintShape(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, g: Geom, fill: Paint | null, stroke: Stroke | null) {
  const p = pathOf(g);
  if (fill) { ctx.fillStyle = fill.color; ctx.fill(p); }
  if (stroke && stroke.width > 0) { ctx.strokeStyle = stroke.color; ctx.lineWidth = stroke.width; ctx.lineJoin = "round"; ctx.stroke(p); }
}

// ---- content hash (what the raster depends on) ---------------------------------
export function hashStr(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}
export const contentKey = (g: Geom, fill: Paint | null, stroke: Stroke | null) => hashStr(JSON.stringify([g, fill, stroke]));
