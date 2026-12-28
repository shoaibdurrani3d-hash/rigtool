// Picking: the exact shape under a world point (topmost first, fill or stroke), and the shapes touching a marquee box.
import { affApply, geomBox, pathOf, strokePad, worldAff, type Box } from "../core/geom";
import { drawOrder, isLocked } from "../core/doc";
import type { Id, Scene, ShapeNode } from "../core/types";
import { inCreate } from "./createState";
import { emitOf } from "../core/particles";
import { sfxOf } from "../core/shaderFx";
import { guideOf } from "../core/fxArea";

// VFX mode: an effect has no drawing to click on, so its ✦ mark picks it (on = the mode is open)
export const fxMarks = { on: false };

let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
const c2d = () => (ctx ??= typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d")! : document.createElement("canvas").getContext("2d")!);
const paths = new Map<string, Path2D>();
const pathFor = (n: ShapeNode) => { const k = JSON.stringify(n.geom); let p = paths.get(k); if (!p) { if (paths.size > 4000) paths.clear(); p = pathOf(n.geom); paths.set(k, p); } return p; };

export function worldBox(s: Scene, n: ShapeNode): Box {
  const m = worldAff(s, n), b = geomBox(n.geom), pad = strokePad(n.stroke);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of [[b.x0 - pad, b.y0 - pad], [b.x1 + pad, b.y0 - pad], [b.x0 - pad, b.y1 + pad], [b.x1 + pad, b.y1 + pad]]) { const q = affApply(m, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  return { x0, y0, x1, y1 };
}

// tol = extra world units around strokes / thin shapes (a few screen px)
export function hitTest(s: Scene, x: number, y: number, tol = 0): Id | null {
  const list = drawOrder(s), c = c2d();
  for (let i = list.length - 1; i >= 0; i--) {
    const n = list[i];
    if (isLocked(s, n.id) || !inCreate(s, n.id)) continue;
    if (guideOf(n) && !fxMarks.on) continue;      // areas and grounds exist only in VFX mode
    if (fxMarks.on && (emitOf(n) || sfxOf(n)?.hide)) { const q = worldAff(s, n); if (Math.hypot(x - q[4], y - q[5]) <= tol * 3) return n.id; }
    const b = worldBox(s, n);
    if (x < b.x0 - tol || x > b.x1 + tol || y < b.y0 - tol || y > b.y1 + tol) continue;
    const m = worldAff(s, n), p = pathFor(n);
    c.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    if (n.fill && c.isPointInPath(p, x, y)) return n.id;
    c.lineWidth = Math.max(n.stroke?.width ?? 0, (tol * 2) / Math.max(1e-6, Math.hypot(m[0], m[1])));
    if (c.isPointInStroke(p, x, y)) return n.id;
  }
  return null;
}

export function inBox(s: Scene, box: Box): Id[] {
  const x0 = Math.min(box.x0, box.x1), x1 = Math.max(box.x0, box.x1), y0 = Math.min(box.y0, box.y1), y1 = Math.max(box.y0, box.y1);
  return drawOrder(s).filter((n) => { if (isLocked(s, n.id) || !inCreate(s, n.id) || (guideOf(n) && !fxMarks.on)) return false; const b = worldBox(s, n); return b.x1 >= x0 && b.x0 <= x1 && b.y1 >= y0 && b.y0 <= y1; }).map((n) => n.id);
}
