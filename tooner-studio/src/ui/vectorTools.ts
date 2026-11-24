// Vector editing tools for the viewport: pen, shape tools, direct selection
// (nodes + handles), width tool, plus the editing overlay.
import { cameraStateAt, makeProjector, unprojectToPlane, type Projector } from "../engine/camera";
import { shapeScreenPaths } from "../engine/render";
import { localToWorld, newShapeLayer, worldToLocal } from "../engine/shapes";
import { shapeAt } from "../engine/vectorLayers";
import type { Project, ShapeLayer } from "../engine/types";
import { cornerInfo, ellipsePath, flatten, insertNode, linePath, maxCornerR, nearest, node, polygonPath, rectPath, starPath, tracePath, type VPath } from "../vector/geom";
import { widthAt, type StrokeStyle } from "../vector/stroke";
import type { Tool } from "./store";

export function camOf(p: Project, t: number): Projector { return makeProjector(cameraStateAt(p.camera, t), p.width, p.height); }
export function planePoint(p: Project, t: number, sx: number, sy: number, z: number): [number, number] | null {
  const w = unprojectToPlane(camOf(p, t), p.width, p.height, sx, sy, z);
  return w ? [w[0], w[1]] : null;
}
export function shapeOf(p: Project, id: string | null): ShapeLayer | null {
  const l = p.layers.find((x) => x.id === id);
  return l && l.kind === "shape" ? l : null;
}
export function screenPaths(p: Project, t: number, l: ShapeLayer) { return shapeScreenPaths(shapeAt(l, p, t), camOf(p, t)); }   // 14E: as placed at t (keys, depth, shape keys)

let probe: CanvasRenderingContext2D | null = null;
function probeCtx() { if (!probe) probe = document.createElement("canvas").getContext("2d"); return probe!; }
// is a screen point on this shape (inside fill or near its outline)?
export function hitShape(paths: VPath[], x: number, y: number, tol: number): boolean {
  const ctx = probeCtx();
  const p2 = new Path2D();
  for (const p of paths) tracePath(p2, p);
  ctx.lineWidth = tol * 2;
  return (paths.some((p) => p.closed) && ctx.isPointInPath(p2, x, y)) || ctx.isPointInStroke(p2, x, y);
}

export function activeStrokeIndex(l: ShapeLayer, active: number): number {
  const it = l.appearance.items;
  if (active >= 0 && active < it.length && it[active].kind === "stroke") return active;
  for (let i = it.length - 1; i >= 0; i--) if (it[i].kind === "stroke") return i;
  return -1;
}

export const SHAPE_TOOLS: Tool[] = ["rect", "ellipse", "polygon", "star", "line"];
export function shapeFromDrag(tool: Tool, x0: number, y0: number, x1: number, y1: number, shift: boolean): { cx: number; cy: number; path: VPath } {
  let w = x1 - x0, h = y1 - y0;
  if (shift && tool !== "line") { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
  const cx = x0 + w / 2, cy = y0 + h / 2, aw = Math.abs(w), ah = Math.abs(h), r = Math.max(aw, ah) / 2;
  if (tool === "rect") return { cx, cy, path: rectPath(-aw / 2, -ah / 2, aw, ah) };
  if (tool === "ellipse") return { cx, cy, path: ellipsePath(0, 0, aw / 2, ah / 2) };
  if (tool === "polygon") return { cx: x0, cy: y0, path: polygonPath(0, 0, Math.hypot(w, h), 6) };
  if (tool === "star") return { cx: x0, cy: y0, path: starPath(0, 0, Math.hypot(w, h), 5) };
  return { cx, cy, path: linePath(-w / 2, -h / 2, w / 2, h / 2) };
  void r;
}
export function makeShapeLayer(tool: Tool, p: Project, wx0: number, wy0: number, wx1: number, wy1: number, z: number, shift: boolean): ShapeLayer {
  const s = shapeFromDrag(tool, wx0, wy0, wx1, wy1, shift);
  const names: Record<string, string> = { rect: "Rectangle", ellipse: "Ellipse", polygon: "Polygon", star: "Star", line: "Line", pen: "Path" };
  const n = p.layers.filter((l) => l.kind === "shape").length + 1;
  return newShapeLayer((names[tool] || "Shape") + " " + n, s.cx, s.cy, z, [s.path]);
}

// ----------------------------------------------------------- node picking
export interface NodeHit { pi: number; ni: number; part: "node" | "in" | "out" }
export function pickNode(sp: VPath[], x: number, y: number, tol: number, selected: string[]): NodeHit | null {
  // handles of selected nodes first
  for (const key of selected) {
    const [pi, ni] = key.split(":").map(Number);
    const n = sp[pi]?.nodes[ni];
    if (!n) continue;
    if ((n.ox || n.oy) && Math.hypot(n.x + n.ox - x, n.y + n.oy - y) < tol) return { pi, ni, part: "out" };
    if ((n.ix || n.iy) && Math.hypot(n.x + n.ix - x, n.y + n.iy - y) < tol) return { pi, ni, part: "in" };
  }
  for (let pi = 0; pi < sp.length; pi++) for (let ni = 0; ni < sp[pi].nodes.length; ni++) {
    const n = sp[pi].nodes[ni];
    if (Math.hypot(n.x - x, n.y - y) < tol) return { pi, ni, part: "node" };
  }
  return null;
}
export function pickSegment(sp: VPath[], x: number, y: number, tol: number): { pi: number; seg: number; t: number } | null {
  for (let pi = 0; pi < sp.length; pi++) {
    const nr = nearest(flatten(sp[pi], 0.5), x, y);
    if (nr.dist < tol) return { pi, seg: nr.seg, t: nr.t };
  }
  return null;
}

// edit operations in local coordinates
export function moveNodes(l: ShapeLayer, keys: string[], dx: number, dy: number) {
  for (const k of keys) { const [pi, ni] = k.split(":").map(Number); const n = l.paths[pi]?.nodes[ni]; if (n) { n.x += dx; n.y += dy; } }
}
export function setHandle(l: ShapeLayer, h: NodeHit, lx: number, ly: number, breakIt: boolean) {
  const n = l.paths[h.pi].nodes[h.ni];
  const hx = lx - n.x, hy = ly - n.y;
  if (h.part === "out") { n.ox = hx; n.oy = hy; } else { n.ix = hx; n.iy = hy; }
  if (breakIt) n.smooth = false;
  if (n.smooth) {
    // keep the opposite handle collinear, preserving its length
    const len = h.part === "out" ? Math.hypot(n.ix, n.iy) : Math.hypot(n.ox, n.oy);
    const L = Math.hypot(hx, hy) || 1;
    const use = len || L;
    if (h.part === "out") { n.ix = (-hx / L) * use; n.iy = (-hy / L) * use; } else { n.ox = (-hx / L) * use; n.oy = (-hy / L) * use; }
  }
}
export function toggleSmooth(l: ShapeLayer, pi: number, ni: number) {
  const p = l.paths[pi], n = p.nodes[ni], N = p.nodes.length;
  if (n.smooth || n.ix || n.iy || n.ox || n.oy) { n.ix = n.iy = n.ox = n.oy = 0; n.smooth = false; return; }
  const a = p.nodes[(ni - 1 + N) % N], b = p.nodes[(ni + 1) % N];
  const tx = (b.x - a.x) / 4, ty = (b.y - a.y) / 4;
  n.ix = -tx; n.iy = -ty; n.ox = tx; n.oy = ty; n.smooth = true;
}
export function deleteNodes(l: ShapeLayer, keys: string[]) {
  const byPath = new Map<number, number[]>();
  for (const k of keys) { const [pi, ni] = k.split(":").map(Number); byPath.set(pi, [...(byPath.get(pi) || []), ni]); }
  const kept = l.paths.map((p, pi) => ({ ...p, nodes: p.nodes.filter((_, ni) => !(byPath.get(pi) || []).includes(ni)) }));
  if (l.pathLook) l.pathLook = l.pathLook.filter((_, pi) => (kept[pi]?.nodes.length || 0) >= 2);   // 14E: each remaining path keeps its own look
  l.paths = kept.filter((p) => p.nodes.length >= 2);
}
export function addNodeAt(l: ShapeLayer, pi: number, seg: number, t: number) { l.paths[pi] = insertNode(l.paths[pi], seg, t); }
export function appendPenNode(l: ShapeLayer, lx: number, ly: number) { l.paths[l.paths.length - 1].nodes.push(node(lx, ly)); }

// ------------------------------------------------------------- width tool
export function widthHit(sp: VPath[], st: StrokeStyle, s: number, x: number, y: number): { u: number; dist: number; side: number; idx: number } | null {
  if (!sp.length) return null;
  const f = flatten(sp[0], 0.5);
  const nr = nearest(f, x, y);
  const [hl] = widthAt(st.widths, nr.u);
  const tol = Math.max(10, (st.width * s * Math.max(hl, 0.5)) / 2 + 6);
  if (nr.dist > tol) return null;
  const idx = st.widths.findIndex((w) => Math.abs(w.u - nr.u) < 0.03);
  // side of the path (for asymmetric edits)
  const i = Math.max(1, f.pts.findIndex((q) => q.d >= nr.u * f.length));
  const a = f.pts[i - 1], b = f.pts[Math.min(f.pts.length - 1, i)];
  const side = Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) || 1;
  return { u: nr.u, dist: nr.dist, side, idx };
}

// ---------------------------------------------------------------- overlay
export function drawOverlay(ctx: CanvasRenderingContext2D, p: Project, t: number, tool: Tool, sel: string | null, multi: string[], nodeSel: string[], active: number, sc: number) {
  const px = 1 / sc;
  for (const id of multi) {
    const l = shapeOf(p, id);
    const sp = l && screenPaths(p, t, l);
    if (!sp) continue;
    ctx.save(); ctx.strokeStyle = "#3d9bff"; ctx.lineWidth = 1.5 * px; ctx.setLineDash([5 * px, 4 * px]);
    ctx.beginPath(); for (const q of sp.paths) tracePath(ctx, q); ctx.stroke(); ctx.restore();
  }
  const l = shapeOf(p, sel);
  if (!l) return;
  const sp = screenPaths(p, t, l);
  if (!sp) return;
  ctx.save();
  ctx.strokeStyle = "#3d9bff"; ctx.lineWidth = 1 * px;
  ctx.beginPath(); for (const q of sp.paths) tracePath(ctx, q); ctx.stroke();
  if (tool === "direct" || tool === "pen") {
    for (let pi = 0; pi < sp.paths.length; pi++) sp.paths[pi].nodes.forEach((n, ni) => {
      const on = nodeSel.includes(pi + ":" + ni);
      if (on || tool === "pen") {
        for (const [hx, hy] of [[n.ix, n.iy], [n.ox, n.oy]]) if (hx || hy) {
          ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(n.x + hx, n.y + hy); ctx.stroke();
          ctx.beginPath(); ctx.arc(n.x + hx, n.y + hy, 3.5 * px, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.stroke();
        }
      }
      const r = 4 * px;
      ctx.fillStyle = on ? "#3d9bff" : "#fff";
      ctx.fillRect(n.x - r, n.y - r, 2 * r, 2 * r); ctx.strokeRect(n.x - r, n.y - r, 2 * r, 2 * r);
    });
    // live corner widgets on the selected corners: drag to round them
    if (tool === "direct") for (const w of cornerWidgets(l, sp, nodeSel, sc)) {
      ctx.beginPath(); ctx.arc(w.x, w.y, 5 * px, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#3d9bff"; ctx.lineWidth = 1.5 * px; ctx.stroke();
      ctx.beginPath(); ctx.arc(w.x, w.y, 2 * px, 0, Math.PI * 2); ctx.fillStyle = "#3d9bff"; ctx.fill();
    }
  }
  if (tool === "width") {
    const si = activeStrokeIndex(l, active);
    const st = si >= 0 ? (l.appearance.items[si] as StrokeStyle) : null;
    if (st && sp.paths[0]) {
      const f = flatten(sp.paths[0], 0.5);
      for (const w of st.widths) {
        const i = Math.max(1, f.pts.findIndex((q) => q.d >= w.u * f.length));
        const a = f.pts[i - 1], b = f.pts[Math.min(f.pts.length - 1, i)], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len, hw = (st.width * sp.s) / 2;
        const cx = a.x, cy = a.y;
        ctx.strokeStyle = "#ff7a3d"; ctx.lineWidth = 1.5 * px;
        ctx.beginPath(); ctx.moveTo(cx + nx * hw * w.l, cy + ny * hw * w.l); ctx.lineTo(cx - nx * hw * w.r, cy - ny * hw * w.r); ctx.stroke();
        for (const [k, m] of [[1, w.l], [-1, w.r]]) { ctx.beginPath(); ctx.arc(cx + nx * hw * m * k, cy + ny * hw * m * k, 3.5 * px, 0, Math.PI * 2); ctx.fillStyle = "#ff7a3d"; ctx.fill(); }
        ctx.beginPath(); ctx.arc(cx, cy, 3 * px, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.stroke();
      }
    }
  }
  ctx.restore();
  void localToWorld; void worldToLocal;
}

// where the round-corner widgets of the selected corners sit (screen), and the inward direction
export function cornerWidgets(l: ShapeLayer, sp: { paths: VPath[]; s: number }, nodeSel: string[], sc: number): { pi: number; ni: number; x: number; y: number; w: [number, number]; th: number }[] {
  const out: { pi: number; ni: number; x: number; y: number; w: [number, number]; th: number }[] = [];
  for (const key of nodeSel) {
    const [pi, ni] = key.split(":").map(Number);
    const q = sp.paths[pi], c = q ? cornerInfo(q, ni) : null;
    if (!c) continue;
    const wx = c.u[0] + c.v[0], wy = c.u[1] + c.v[1], wl = Math.hypot(wx, wy) || 1;
    const r = l.paths[pi]?.nodes[ni]?.r || 0, rs = Math.min(r * sp.s, maxCornerR(q, ni));
    const dist = Math.max(16 / sc, rs / Math.sin(c.theta / 2) + 8 / sc);
    const n = q.nodes[ni];
    out.push({ pi, ni, x: n.x + (wx / wl) * dist, y: n.y + (wy / wl) * dist, w: [wx / wl, wy / wl], th: c.theta });
  }
  return out;
}
