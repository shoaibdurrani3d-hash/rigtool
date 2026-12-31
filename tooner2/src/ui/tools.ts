// Interactive tools. A tool handler gets pointer input in world units (with pen pressure and coalesced samples for tablets) and draws its own
// live preview on the overlay; the document only changes when the tool commits (one undo step).
// Tools: drag-to-create shapes (live shape + frame + size, like Illustrator), Pen (click = corner, drag = smooth handles), Curve pen (smooth curve
// through the clicks, Alt = corner), Freehand (pressure ribbon / line / closed shape, fitted to smooth curves), Gradient (edit fills on the canvas).
import { addNodes, makeShape, updateNodes } from "../core/doc";
import { affApply, affInv, eachSeg, paintShape, recentre, worldAff, type Aff } from "../core/geom";
import { fitPath, ribbon, sampleNodes, smoothThrough } from "../core/fit";
import type { BNode, Paint, Scene, ShapeNode } from "../core/types";
import { kitOf } from "../core/looks";
import { useApp } from "./store";
import { detachTarget, drawPoints, editPoint, findTarget, pointHit, readTarget, targetAt, type PointHit, type Target } from "./directTool";
import { splitSeg, type SubPath } from "../core/paths";
import { hitTest } from "./hit";

export interface Ptr { wx: number; wy: number; shift: boolean; alt: boolean; ctrl?: boolean; pressure: number; pen: boolean; detail: number; zoom: number; buttons: number; tilt?: number; twist?: number; wheel?: number }      // tilt 0..1 (upright .. flat), twist 0..1 (pen rotation), wheel 0..1 (airbrush wheel) - BR1 brush Controls
export interface ToolHandler {
  down(p: Ptr): void;
  move(p: Ptr, samples: Ptr[]): void;      // also hover (buttons = 0); samples = coalesced pointer events (tablets send many per frame)
  up(p: Ptr): void;
  key?(e: KeyboardEvent): boolean;          // true = handled (the global shortcut is not run)
  overlay(x: CanvasRenderingContext2D, px: number): void;
  busy(): boolean;
  hovers?(): boolean;      // the overlay shows something while idle too (the Curvature pen lights the point / edge under the pointer)
  cancel(): void;
  finish?(): boolean;      // P1 (owner 2026-12-09): right-click / Enter = finish what is being drawn (a pen path, a bone chain...); true = something was finished
  hint?(): string | null;  // a line shown at the bottom of the canvas while the tool has something to say (how to finish...)
  spaceDown?(p: Ptr): boolean;      // P3: Space held + press: true = the tool takes this drag (Bone Editor: try a bone live), false = the canvas pans as usual
  context?(p: Ptr, cx: number, cy: number): boolean;      // P3: right-click with nothing to finish: true = the tool opened its own menu (a bone's menu)
  wheel?(p: Ptr, dy: number): boolean;      // H3: true = the tool used the wheel (the camera tool zooms the camera), false = the canvas zooms
  dropFiles?(files: File[], p: Ptr): boolean;      // P3: files dropped on the canvas: true = the tool took them (an image dropped on a bone)
}
export const penOptions = { width: 6, smooth: 0.5, pressure: true, taper: true, closeShapes: true, brush: "ribbon" as "ribbon" | "line" };

const S = () => useApp.getState();
const fillColor = () => S().fillColor;
// a new shape gets the style kit's outline / corner rounding
export function styled(n: ShapeNode): ShapeNode {
  const kit = kitOf(S().doc.scene.look.kit);
  if (kit.outline && !n.stroke) n.stroke = { ...kit.outline };
  if (n.geom.type === "rect" && kit.corner && !n.geom.r) n.geom = { ...n.geom, r: kit.corner };
  return n;
}
function commitShape(n: ShapeNode, label: string) {
  const s = S();
  s.setScene(addNodes(s.doc.scene, [n]), label);
  s.select([n.id]);
}
const drawNode = (x: CanvasRenderingContext2D, n: ShapeNode) => { x.save(); const t = n.t, r = (t.rot * Math.PI) / 180; x.translate(t.x, t.y); x.rotate(r); x.scale(t.sx, t.sy); paintShape(x, n.geom, n.fill, n.stroke); x.restore(); };
function frameBox(x: CanvasRenderingContext2D, px: number, x0: number, y0: number, x1: number, y1: number, label?: string) {
  x.save(); x.setLineDash([4 * px, 3 * px]); x.strokeStyle = "#4da3ff"; x.lineWidth = px; x.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); x.setLineDash([]);
  x.fillStyle = "#4da3ff"; for (const [a, b] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) x.fillRect(a - 3 * px, b - 3 * px, 6 * px, 6 * px);
  if (label) { x.font = `${12 * px}px system-ui, sans-serif`; const tw = x.measureText(label).width; const lx = Math.max(x0, x1) + 8 * px, ly = Math.max(y0, y1) + 18 * px; x.fillStyle = "rgba(20,30,50,0.85)"; x.fillRect(lx - 4 * px, ly - 13 * px, tw + 8 * px, 18 * px); x.fillStyle = "#fff"; x.fillText(label, lx, ly); }
  x.restore();
}

// ---- drag to create (rectangle, ellipse, polygon, star) ----------------------------------------------------
export function createTool(make: (x0: number, y0: number, x1: number, y1: number, shift: boolean) => ShapeNode | null, fromCentre = false): () => ToolHandler {
  return () => {
    let a: Ptr | null = null, b: Ptr | null = null;
    const node = (p: Ptr) => { const tiny = Math.hypot(p.wx - a!.wx, p.wy - a!.wy) * p.zoom < 4; return make(a!.wx, a!.wy, tiny ? a!.wx + (fromCentre ? 80 : 160) : p.wx, tiny ? a!.wy + (fromCentre ? 0 : 120) : p.wy, p.shift); };
    return {
      down(p) { a = p; b = p; },
      move(p) { if (a) b = p; },
      up(p) { if (!a) return; const n = node(p); a = b = null; if (n) commitShape(styled(n), "Add " + n.name); },
      overlay(x, px) {
        if (!a || !b || Math.hypot(b.wx - a.wx, b.wy - a.wy) * b.zoom < 4) return;
        const n = make(a.wx, a.wy, b.wx, b.wy, b.shift);
        if (!n) return;
        x.globalAlpha = 0.9; drawNode(x, styled(n)); x.globalAlpha = 1;
        const r = Math.hypot(b.wx - a.wx, b.wy - a.wy);
        if (fromCentre) frameBox(x, px, a.wx - r, a.wy - r, a.wx + r, a.wy + r, `r ${Math.round(r)}`);
        else { const w = Math.abs(b.wx - a.wx), h = Math.abs(b.wy - a.wy), s = b.shift ? Math.max(w, h) : 0; frameBox(x, px, a.wx, a.wy, s ? a.wx + Math.sign(b.wx - a.wx || 1) * s : b.wx, s ? a.wy + Math.sign(b.wy - a.wy || 1) * s : b.wy, `${Math.round(s || w)} × ${Math.round(s || h)}`); }
      },
      busy: () => !!a,
      cancel() { a = b = null; },
    };
  };
}

// ---- pen paths ------------------------------------------------------------------------------------------------
function finishPath(nodes: BNode[], closed: boolean, name: string) {
  if (nodes.length < 2) return;
  const r = recentre(nodes, closed), c = fillColor();
  const n = makeShape({ type: "bezier", nodes: r.nodes, closed }, r.cx, r.cy, c, name);
  if (!closed) { n.fill = null; n.stroke = { color: c, width: penOptions.width }; }
  commitShape(closed ? styled(n) : n, "Add " + name);
}
function drawPath(x: CanvasRenderingContext2D, px: number, nodes: BNode[], closed: boolean) {
  if (!nodes.length) return;
  x.beginPath(); x.moveTo(nodes[0].x, nodes[0].y);
  eachSeg(nodes, closed, (_a, c1, c2, p1) => x.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p1[0], p1[1]));
  if (closed) x.closePath();
  x.strokeStyle = "#4da3ff"; x.lineWidth = 1.5 * px; x.stroke();
}
const dot = (x: CanvasRenderingContext2D, px: number, X: number, Y: number, fill: string, r = 3.5) => { x.fillStyle = fill; x.strokeStyle = "#4da3ff"; x.lineWidth = px; x.fillRect(X - r * px, Y - r * px, 2 * r * px, 2 * r * px); x.strokeRect(X - r * px, Y - r * px, 2 * r * px, 2 * r * px); };
const near = (p: Ptr, x: number, y: number, r = 8) => Math.hypot(p.wx - x, p.wy - y) * p.zoom <= r;
const penKeys = (busy: () => boolean, finish: () => void, back: () => void, cancel: () => void) => (e: KeyboardEvent) => {
  if (!busy()) return false;
  if (e.key === "Enter") { finish(); return true; }
  if (e.key === "Escape") { finish(); cancel(); return true; }
  if (e.key === "Backspace" || e.key === "Delete") { back(); return true; }
  return false;
};

// Pen: click = corner point, click-drag = smooth point (Alt while dragging = only the out handle: a cusp), click the first point = close, Enter / double-click = finish.
// Over the selected shape (before starting a path): click its outline = add a point, click an anchor = delete it (Shift = always a new path).
// Generated trees / rocks become plain shapes on the first point edit.
// owner 2026-12-08: the Pen on a shape behaves like Illustrator's Pen with the same hover states as the Curvature pen - near a point it
// lights up with a "−" (click = delete it), drag = move it (no delete), Alt+click = a corner (straight), Alt+drag = pull out handles;
// near an edge it lights up with a "+" (click = a new point there); works on unselected shapes and brush strokes too.
export function penTool(): ToolHandler {
  let nodes: BNode[] = [], dragging = false, hover: Ptr | null = null;
  let ed: { base: Scene; t: Target; si: number; i: number; p0: Ptr; moved: boolean; alt: boolean; q0: BNode } | null = null;
  const reset = () => { nodes = []; dragging = false; ed = null; };
  const editDown = (p: Ptr): boolean => {
    const s = S(), ct = curveTarget(p); if (!ct?.h) return false;
    if (!ct.selected) s.select([ct.t.id]);
    if (ct.h.kind === "seg") { return editPoint(p, "add") || true; }      // an edge: a new point there
    const d = detachTarget(s.doc.scene, ct.t), r = readTarget(d.scene, d.t); if (!r) return false;
    ed = { base: s.doc.scene, t: d.t, si: ct.h.si, i: ct.h.i, p0: p, moved: false, alt: p.alt, q0: { ...r.sp[ct.h.si].nodes[ct.h.i] } }; s.preview(d.scene); return true;
  };
  const finish = (closed = false) => { finishPath(nodes, closed, closed ? "Pen shape" : "Pen path"); reset(); };
  return {
    down(p) {
      if (!nodes.length && !p.shift && editDown(p)) return;
      if (nodes.length >= 2 && near(p, nodes[0].x, nodes[0].y)) { finish(true); return; }
      if (p.detail >= 2 && nodes.length >= 2) { finish(false); return; }
      nodes.push({ x: p.wx, y: p.wy, ix: 0, iy: 0, ox: 0, oy: 0 }); dragging = true;
    },
    move(p) {
      hover = p;
      if (ed && p.buttons) {      // drag a point: move it (handles along) - Alt: pull out its handles (smooth, both sides)
        const e = ed; if (!e.moved && Math.hypot(p.wx - e.p0.wx, p.wy - e.p0.wy) * p.zoom < 3) return; e.moved = true;
        const s = S(), r = readTarget(s.doc.scene, e.t); if (!r) return;
        const sp = r.sp.map((x, k) => (k !== e.si ? x : { ...x, nodes: x.nodes.map((v, i) => { if (i !== e.i) return v; if (e.alt) { const hx = p.wx - e.q0.x, hy = p.wy - e.q0.y; return { ...e.q0, ox: hx, oy: hy, ix: -hx, iy: -hy }; } return { ...e.q0, x: e.q0.x + p.wx - e.p0.wx, y: e.q0.y + p.wy - e.p0.wy }; }) }));
        s.preview(r.write(sp)); return;
      }
      if (!dragging || !nodes.length) return;
      const n = nodes[nodes.length - 1], ox = p.wx - n.x, oy = p.wy - n.y;
      nodes[nodes.length - 1] = p.alt ? { ...n, ox, oy } : { ...n, ox, oy, ix: -ox, iy: -oy };
    },
    up() {
      dragging = false; if (!ed) return; const e = ed; ed = null; const s = S(); if (e.t.kind === "shape") s.select([e.t.id]);
      if (e.moved) { s.commitFrom(e.base, e.alt ? "Pen: point handles" : "Pen: move point"); return; }
      const r = readTarget(s.doc.scene, e.t); if (!r) { s.preview(e.base); return; }
      if (e.alt) { const sp = r.sp.map((x, k) => (k !== e.si ? x : { ...x, nodes: x.nodes.map((v, i) => (i === e.i ? { ...v, ix: 0, iy: 0, ox: 0, oy: 0 } : v)) })); s.preview(r.write(sp)); s.commitFrom(e.base, "Pen: corner point"); return; }      // Alt+click = straight corner
      const sub = r.sp[e.si]; if (sub.nodes.length <= 2) { s.preview(e.base); s.say("A path needs at least 2 points"); return; }
      const sp = r.sp.map((x, k) => (k !== e.si ? x : { ...x, nodes: x.nodes.filter((_, i) => i !== e.i) })); s.preview(r.write(sp)); s.commitFrom(e.base, "Pen: delete point");      // a click (no drag) = delete
    },
    key: (e) => penKeys(() => nodes.length > 0, () => finish(false), () => { nodes.pop(); }, reset)(e),
    finish: () => { if (!nodes.length) return false; finish(false); return true; },
    hint: () => (nodes.length ? "Pen: click = a point (drag = smooth) · click the first point = close · Enter or right-click = finish · Backspace = undo a point" : null),
    overlay(x, px) {
      if (!nodes.length) {      // the shape being worked on (its outline + points) and what is under the pointer (as the Curvature pen)
        const sc = S().doc.scene, sel = findTarget(S()), ct = hover && !hover.shift && !ed ? curveTarget(hover) : null;
        if (sel) drawPoints(x, px, sc, sel, ed ? { si: ed.si, i: ed.i } : null);
        if (ed) { const r = readTarget(sc, ed.t), q = r?.sp[ed.si]?.nodes[ed.i]; if (q) { x.save(); x.beginPath(); x.arc(q.x, q.y, 9 * px, 0, Math.PI * 2); x.strokeStyle = "#ffd84d"; x.lineWidth = 2 * px; x.stroke(); x.restore(); } return; }
        if (ct && hover) { if (ct.selected && ct.t.id !== sel?.id) drawPoints(x, px, sc, ct.t, null); drawHover(x, px, sc, ct, hover, true); }
        return;
      }
      drawPath(x, px, nodes, false);
      const last = nodes[nodes.length - 1];
      if (hover && !dragging) {      // rubber band to the cursor
        x.beginPath(); x.moveTo(last.x, last.y); x.bezierCurveTo(last.x + last.ox, last.y + last.oy, hover.wx, hover.wy, hover.wx, hover.wy);
        x.setLineDash([4 * px, 3 * px]); x.strokeStyle = "#4da3ff"; x.lineWidth = px; x.stroke(); x.setLineDash([]);
      }
      for (const n of [last]) if (n.ox || n.oy) { x.beginPath(); x.moveTo(n.x + n.ix, n.y + n.iy); x.lineTo(n.x + n.ox, n.y + n.oy); x.strokeStyle = "#9fd0ff"; x.lineWidth = px; x.stroke(); for (const [a, b] of [[n.ix, n.iy], [n.ox, n.oy]]) { x.beginPath(); x.arc(n.x + a, n.y + b, 3 * px, 0, Math.PI * 2); x.fillStyle = "#9fd0ff"; x.fill(); } }
      nodes.forEach((n, i) => dot(x, px, n.x, n.y, i === 0 && hover && nodes.length >= 2 && near(hover, n.x, n.y) ? "#ffd84d" : i === nodes.length - 1 ? "#4da3ff" : "#ffffff"));
    },
    busy: () => nodes.length > 0 || !!ed,
    hovers: () => !!hover,
    cancel: () => { if (ed) S().preview(ed.base); reset(); },
  };
}

// Curve pen: every click adds a point and the curve stays smooth through all of them (Alt+click = corner point); drag right after a click moves that point
// K2a: the Curvature pen (Illustrator's Curvature tool): click = smooth points, Alt+click = a corner; double-click = end the line,
// click the first point = close it. On a selected shape (no line in progress): hover a point = it lights up, drag it = it moves and the
// curve stays smooth through it; drag an edge = a new smooth point there; double-click a point = corner <-> smooth.
const isCorner = (q: BNode) => !q.ix && !q.iy && !q.ox && !q.oy;
export function resmooth(sp: SubPath, idx: number[]): SubPath {      // smooth points get their handles from their neighbours again (as when drawn)
  const N = sp.nodes, n = N.length, nodes = N.slice();
  for (const i of new Set(idx)) {
    if (i < 0 || i >= n || isCorner(N[i]) && !idx.includes(-1 - i)) continue;
    const p = N[i], open = !sp.closed, prev = N[open ? Math.max(0, i - 1) : (i - 1 + n) % n], next = N[open ? Math.min(n - 1, i + 1) : (i + 1) % n];
    if (open && (i === 0 || i === n - 1)) { const o = i === 0 ? [next.x - p.x, next.y - p.y] : [prev.x - p.x, prev.y - p.y], h = [o[0] / 6, o[1] / 6]; nodes[i] = i === 0 ? { ...p, ix: 0, iy: 0, ox: h[0], oy: h[1] } : { ...p, ix: h[0], iy: h[1], ox: 0, oy: 0 }; continue; }
    const tx = (next.x - prev.x) / 6, ty = (next.y - prev.y) / 6; nodes[i] = { ...p, ix: -tx, iy: -ty, ox: tx, oy: ty };
  }
  return { ...sp, nodes };
}
// owner 2026-12-08: "when go near a point it picks it and clearly shows hover, same for edge; highlight what part we are working with".
// The path under the pointer: a point / edge of the selected shape (or a shape inside the selected group), else any shape whose outline
// or fill is under the pointer (Create: only the drawing) - it can be edited straight away, like Illustrator's Curvature tool.
const PICK = 10;      // px: a point / an edge this close is picked (magnet)
function curveTarget(p: Ptr): { t: Target; h: PointHit | null; selected: boolean } | null {
  const s = S(), sc = s.doc.scene, t0 = targetAt(s, p);
  if (t0) { const h = pointHit(sc, t0, p, PICK); if (h) return { t: t0, h, selected: true }; }
  const id = hitTest(sc, p.wx, p.wy, PICK / p.zoom), n = id ? sc.nodes[id] : undefined;
  if (n?.kind === "shape" && !n.locked) { const t: Target = n.gi === undefined ? { kind: "shape", id: n.id } : { kind: "item", id: n.id }; return { t, h: pointHit(sc, t, p, PICK), selected: s.selection.includes(n.id) }; }
  return t0 ? { t: t0, h: null, selected: true } : null;
}
const bez = (a: BNode, b: BNode, u: number): [number, number] => { const v = 1 - u, A = v * v * v, B = 3 * v * v * u, C = 3 * v * u * u, D = u * u * u; return [A * a.x + B * (a.x + a.ox) + C * (b.x + b.ix) + D * b.x, A * a.y + B * (a.y + a.oy) + C * (b.y + b.iy) + D * b.y]; };
function drawHover(x: CanvasRenderingContext2D, px: number, sc: Scene, ct: { t: Target; h: PointHit | null; selected: boolean }, p: Ptr, pen = false) {
  const r = readTarget(sc, ct.t); if (!r) return;
  x.save(); x.lineJoin = "round"; x.lineCap = "round";
  if (!ct.selected) {      // the shape that a click will edit: its whole outline lit
    for (const sp of r.sp) { const N = sp.nodes; x.beginPath(); N.forEach((q, i) => { if (!i) { x.moveTo(q.x, q.y); return; } const a = N[i - 1]; x.bezierCurveTo(a.x + a.ox, a.y + a.oy, q.x + q.ix, q.y + q.iy, q.x, q.y); }); if (sp.closed && N.length > 1) { const a = N[N.length - 1], q = N[0]; x.bezierCurveTo(a.x + a.ox, a.y + a.oy, q.x + q.ix, q.y + q.iy, q.x, q.y); } x.strokeStyle = "rgba(77,163,255,0.95)"; x.lineWidth = 2.5 * px; x.stroke(); }
    for (const sp of r.sp) for (const q of sp.nodes) { x.fillStyle = "#ffffff"; x.fillRect(q.x - 3 * px, q.y - 3 * px, 6 * px, 6 * px); x.strokeStyle = "#1a4f8f"; x.lineWidth = px; x.strokeRect(q.x - 3 * px, q.y - 3 * px, 6 * px, 6 * px); }
  }
  const h = ct.h;
  if (h?.kind === "anchor") {      // the point under the pointer: a big ring + a filled square
    const q = r.sp[h.si].nodes[h.i];
    x.beginPath(); x.arc(q.x, q.y, 9 * px, 0, Math.PI * 2); x.strokeStyle = "#ffd84d"; x.lineWidth = 2 * px; x.stroke();
    x.fillStyle = "#ffd84d"; x.fillRect(q.x - 4.5 * px, q.y - 4.5 * px, 9 * px, 9 * px); x.strokeStyle = "#1a1a1a"; x.lineWidth = px; x.strokeRect(q.x - 4.5 * px, q.y - 4.5 * px, 9 * px, 9 * px);
    x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = pen ? "#ff8a7a" : "#ffd84d"; x.fillText(pen ? "− click = delete · drag = move · Alt = corner / drag handles" : isCorner(q) ? "drag = move · double-click = smooth" : "drag = move · double-click = corner", q.x + 13 * px, q.y - 10 * px);
    if (pen) { x.strokeStyle = "#ff8a7a"; x.lineWidth = 2 * px; x.beginPath(); x.moveTo(q.x + 12 * px, q.y + 12 * px); x.lineTo(q.x + 20 * px, q.y + 12 * px); x.stroke(); }      // the "remove point" sign
  } else if (h?.kind === "seg") {      // the edge under the pointer: drawn thick, and where the new point will go
    const sp = r.sp[h.si], N = sp.nodes, a = N[h.i], b = N[(h.i + 1) % N.length];
    x.beginPath(); x.moveTo(a.x, a.y); x.bezierCurveTo(a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy, b.x, b.y); x.strokeStyle = "#ffd84d"; x.lineWidth = 3.5 * px; x.stroke();
    const [cx, cy] = bez(a, b, h.t);
    x.beginPath(); x.arc(cx, cy, 5 * px, 0, Math.PI * 2); x.fillStyle = "#ffffff"; x.fill(); x.strokeStyle = "#ffd84d"; x.lineWidth = 2 * px; x.stroke();
    x.font = `${14 * px}px system-ui, sans-serif`; x.fillStyle = "#ffd84d"; x.fillText("+", p.wx + 10 * px, p.wy - 6 * px);
  }
  x.restore();
}
export function curvePenTool(): ToolHandler {
  let pts: [number, number][] = [], corner: boolean[] = [], dragging = false, hover: Ptr | null = null;
  let ed: { base: Scene; t: Target; si: number; i: number; smooth: boolean; moved: boolean } | null = null;
  const reset = () => { pts = []; corner = []; dragging = false; ed = null; };
  const finish = (closed = false) => { if (pts.length >= 2) finishPath(smoothThrough(pts, corner, closed), closed, closed ? "Curve shape" : "Curve path"); reset(); };
  const editAt = (p: Ptr): boolean => {      // a point / an edge of the selected shape under the pointer
    const s = S(), ct = curveTarget(p); if (!ct?.h) return false; const t = ct.t, h = ct.h;
    if (!ct.selected) s.select([t.id]);      // an unselected shape: picked and edited in one go
    const b = s.doc.scene, d = detachTarget(b, t), r = readTarget(d.scene, d.t); if (!r) return false;
    if (h.kind === "anchor") {
      const q = r.sp[h.si].nodes[h.i];
      if (p.detail >= 2) { const sp = r.sp.map((x, k) => (k !== h.si ? x : isCorner(q) ? resmooth(x, [h.i, -1 - h.i]) : { ...x, nodes: x.nodes.map((v, i) => (i === h.i ? { ...v, ix: 0, iy: 0, ox: 0, oy: 0 } : v)) })); s.preview(r.write(sp)); s.commitFrom(b, isCorner(q) ? "Smooth point" : "Corner point"); return true; }
      ed = { base: b, t: d.t, si: h.si, i: h.i, smooth: !isCorner(q), moved: false }; s.preview(d.scene); return true;
    }
    const sp = r.sp.map((x, k) => (k === h.si ? resmooth(splitSeg(x, h.i, h.t), [h.i + 1, -2 - h.i]) : x));      // a new smooth point on the edge
    s.preview(r.write(sp)); ed = { base: b, t: d.t, si: h.si, i: h.i + 1, smooth: true, moved: true }; return true;
  };
  return {
    down(p) {
      if (!pts.length && !p.shift && editAt(p)) return;
      if (pts.length >= 3 && near(p, pts[0][0], pts[0][1])) { finish(true); return; }
      if (p.detail >= 2 && pts.length >= 2) { finish(false); return; }
      pts.push([p.wx, p.wy]); corner.push(p.alt); dragging = true;
    },
    move(p) {
      hover = p;
      if (ed && p.buttons) {
        const s = S(), r = readTarget(s.doc.scene, ed.t); if (!r) return; const e = ed;
        const sp = r.sp.map((x, k) => { if (k !== e.si) return x; const nodes = x.nodes.map((v, i) => (i === e.i ? { ...v, x: p.wx, y: p.wy } : v)); const n = nodes.length, nb = [e.i - 1, e.i + 1].map((i) => (x.closed ? (i + n) % n : i)); return resmooth({ ...x, nodes }, e.smooth ? [e.i, ...nb] : nb); });
        s.preview(r.write(sp)); e.moved = true; return;
      }
      if (dragging && pts.length) pts[pts.length - 1] = [p.wx, p.wy];
    },
    up() { if (ed) { if (ed.moved) S().commitFrom(ed.base, "Curvature: shape the curve"); ed = null; } dragging = false; },
    key: (e) => penKeys(() => pts.length > 0, () => finish(false), () => { pts.pop(); corner.pop(); }, reset)(e),
    finish: () => { if (!pts.length) return false; finish(false); return true; },
    hint: () => (pts.length ? "Curvature pen: click = a point (Alt = corner) · click the first point = close · Enter or right-click = finish · Backspace = undo a point" : null),
    overlay(x, px) {
      if (!pts.length) {      // the selected shape's points; + on an edge = a new point there
        const sc = S().doc.scene, sel = findTarget(S()), ct = hover && !hover.shift && !ed ? curveTarget(hover) : null;
        if (sel) drawPoints(x, px, sc, sel, ed ? { si: ed.si, i: ed.i } : null);      // the shape being worked on: its outline + points
        if (ed) { const r = readTarget(sc, ed.t), q = r?.sp[ed.si]?.nodes[ed.i]; if (q) { x.save(); x.beginPath(); x.arc(q.x, q.y, 9 * px, 0, Math.PI * 2); x.strokeStyle = "#ffd84d"; x.lineWidth = 2 * px; x.stroke(); x.restore(); } return; }
        if (ct && hover) { if (ct.selected && ct.t.id !== sel?.id) drawPoints(x, px, sc, ct.t, null); drawHover(x, px, sc, ct, hover); }
        return;
      }
      const withHover = hover && !dragging ? [...pts, [hover.wx, hover.wy] as [number, number]] : pts;
      drawPath(x, px, smoothThrough(withHover, [...corner, false], false), false);
      pts.forEach((q, i) => { x.beginPath(); x.arc(q[0], q[1], 4 * px, 0, Math.PI * 2); x.fillStyle = corner[i] ? "#ffffff" : i === 0 && hover && pts.length >= 3 && near(hover, q[0], q[1]) ? "#ffd84d" : "#4da3ff"; x.fill(); x.strokeStyle = "#ffffff"; x.lineWidth = px; x.stroke(); });
    },
    busy: () => pts.length > 0 || !!ed,
    hovers: () => !!hover,
    cancel: () => { if (ed) S().preview(ed.base); reset(); },
  };
}

// Freehand: draw with mouse or tablet; on release the stroke is fitted to smooth curves (Smoothing), the pen pressure sets the width (ribbon)
export function freehandTool(): ToolHandler {
  let pts: Ptr[] = [];
  const width = (q: Ptr) => penOptions.width * (penOptions.pressure && q.pen ? Math.max(0.08, q.pressure) : 1);
  return {
    down(p) { pts = [p]; },
    move(_p, samples) { if (!pts.length) return; for (const q of samples) { const l = pts[pts.length - 1]; if (q.buttons && Math.hypot(q.wx - l.wx, q.wy - l.wy) * q.zoom > 0.75) pts.push(q); } },
    up(p) {
      const P = pts; pts = [];
      if (P.length < 2) return;
      const z = p.zoom, err = (0.4 + penOptions.smooth * 5) / z, raw = P.map((q) => [q.wx, q.wy] as [number, number]);
      let length = 0; for (let i = 1; i < raw.length; i++) length += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
      const closed = penOptions.closeShapes && P.length > 8 && Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) * z < 16 && length * z > 80;
      if (closed) { finishPath(fitPath(raw, err, true), true, "Freehand shape"); return; }
      const centre = fitPath(raw, err);
      if (penOptions.brush === "line") { finishPath(centre, false, "Freehand line"); return; }
      // ribbon: width along the fitted centre line from the pressure samples (by arc length), optional tapered ends
      const samp = sampleNodes(centre, false, 10), cum = [0];
      for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
      let s = 0;
      const ws = samp.map((q, i) => {
        if (i) s += Math.hypot(q[0] - samp[i - 1][0], q[1] - samp[i - 1][1]);
        const u = Math.min(1, s / Math.max(1e-6, length)), at = u * cum[cum.length - 1];
        let j = 0; while (j < cum.length - 1 && cum[j + 1] < at) j++;
        const f = cum[j + 1] > cum[j] ? (at - cum[j]) / (cum[j + 1] - cum[j]) : 0, w = width(P[j]) * (1 - f) + width(P[Math.min(P.length - 1, j + 1)]) * f;
        const taper = penOptions.taper ? Math.min(1, 0.35 + Math.min(u, 1 - u) * 6.5) : 1;
        return w * taper;
      });
      finishPath(fitPath(ribbon(samp, ws), err * 0.35, true), true, "Brush stroke");
    },
    overlay(x) {
      if (pts.length < 2) return;
      x.strokeStyle = fillColor(); x.lineCap = "round"; x.lineJoin = "round";
      for (let i = 1; i < pts.length; i++) { x.beginPath(); x.lineWidth = penOptions.brush === "line" ? penOptions.width : width(pts[i]); x.moveTo(pts[i - 1].wx, pts[i - 1].wy); x.lineTo(pts[i].wx, pts[i].wy); x.stroke(); }
    },
    busy: () => pts.length > 0,
    cancel() { pts = []; },
  };
}

// ---- gradient tool: edit the selected shape's gradient on the canvas ---------------------------------------
type GDrag = { kind: "p0" | "p1" | "c" | "r" | "pt"; i: number };
export function gradientTool(): ToolHandler {
  let base: Scene | null = null, drag: GDrag | null = null, id: string | null = null;
  const target = (): { n: ShapeNode; m: Aff; inv: Aff } | null => {
    const s = S(), n = s.selection.length === 1 ? s.doc.scene.nodes[s.selection[0]] : undefined;
    if (!n || n.kind !== "shape") return null;
    const m = worldAff(s.doc.scene, n);
    return { n, m, inv: affInv(m) };
  };
  const setPaint = (f: (p: Paint, n: ShapeNode) => Paint) => { const s = S(); if (!id) return; s.preview(updateNodes(s.doc.scene, [id], (n) => (n.kind === "shape" && n.fill ? { ...n, fill: f(n.fill, n) } : n))); };
  return {
    down(p) {
      const t = target();
      if (!t) { S().say("Gradient tool: select one shape first"); return; }
      const f = t.n.fill, L = affApply(t.inv, p.wx, p.wy), W = (x: number, y: number) => affApply(t.m, x, y);
      base = S().doc.scene; id = t.n.id; drag = null;
      if (f?.type === "linear") { if (near(p, ...W(f.x0, f.y0))) drag = { kind: "p0", i: 0 }; else if (near(p, ...W(f.x1, f.y1))) drag = { kind: "p1", i: 0 }; }
      if (f?.type === "radial") { if (near(p, ...W(f.cx, f.cy))) drag = { kind: "c", i: 0 }; else if (near(p, ...W(f.cx + f.r, f.cy))) drag = { kind: "r", i: 0 }; }
      if (f?.type === "freeform") {
        const i = f.points.findIndex((q) => near(p, ...W(q.x, q.y)));
        if (i >= 0 && p.alt) { setPaint((q) => (q.type === "freeform" ? { ...q, points: q.points.filter((_, k) => k !== i) } : q)); return; }
        if (i >= 0) drag = { kind: "pt", i };
        else { const c = fillColor(); setPaint((q) => (q.type === "freeform" ? { ...q, points: [...q.points, { x: L[0], y: L[1], color: c }] } : q)); drag = { kind: "pt", i: f.points.length }; }
        return;
      }
      if (drag) return;
      if (f?.type === "radial") { setPaint((q) => (q.type === "radial" ? { ...q, cx: L[0], cy: L[1], r: 1 } : q)); drag = { kind: "r", i: 0 }; return; }
      if (f?.type === "pattern") return;
      // solid or linear: drag out a new linear gradient (a solid fill becomes colour -> palette colour)
      const c0 = f?.type === "solid" ? f.color : fillColor(), stops = f?.type === "linear" ? f.stops : [{ at: 0, color: c0 }, { at: 1, color: fillColor() === c0 ? "#ffffff" : fillColor() }];
      setPaint(() => ({ type: "linear", x0: L[0], y0: L[1], x1: L[0] + 1, y1: L[1], stops }));
      drag = { kind: "p1", i: 0 };
    },
    move(p) {
      if (!drag || !id || !p.buttons) return;
      const s = S(), n = s.doc.scene.nodes[id];
      if (!n) return;
      const L = affApply(affInv(worldAff(s.doc.scene, n)), p.wx, p.wy), d = drag;
      setPaint((q) => {
        if (q.type === "linear") return d.kind === "p0" ? { ...q, x0: L[0], y0: L[1] } : { ...q, x1: L[0], y1: L[1] };
        if (q.type === "radial") return d.kind === "c" ? { ...q, cx: L[0], cy: L[1] } : { ...q, r: Math.max(0.5, Math.hypot(L[0] - q.cx, L[1] - q.cy)) };
        if (q.type === "freeform") return { ...q, points: q.points.map((pt, k) => (k === d.i ? { ...pt, x: L[0], y: L[1] } : pt)) };
        return q;
      });
    },
    up() { if (base) S().commitFrom(base, "Edit gradient"); base = null; drag = null; },
    overlay(x, px) {
      const t = target();
      if (!t || !t.n.fill) return;
      const f = t.n.fill, W = (a: number, b: number) => affApply(t.m, a, b);
      const ring = (X: number, Y: number, fill: string) => { x.beginPath(); x.arc(X, Y, 6 * px, 0, Math.PI * 2); x.fillStyle = fill; x.fill(); x.lineWidth = 2 * px; x.strokeStyle = "#ffffff"; x.stroke(); x.lineWidth = px; x.strokeStyle = "#000000"; x.stroke(); };
      if (f.type === "linear") { const a = W(f.x0, f.y0), b = W(f.x1, f.y1); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.strokeStyle = "#ffffff"; x.lineWidth = 1.5 * px; x.stroke(); for (const s of f.stops) { const q = [a[0] + (b[0] - a[0]) * s.at, a[1] + (b[1] - a[1]) * s.at]; x.fillStyle = s.color; x.fillRect(q[0] - 3 * px, q[1] - 3 * px, 6 * px, 6 * px); } ring(...a, f.stops[0]?.color ?? "#fff"); ring(...b, f.stops[f.stops.length - 1]?.color ?? "#fff"); }
      if (f.type === "radial") { const c = W(f.cx, f.cy), r = W(f.cx + f.r, f.cy); x.beginPath(); x.arc(c[0], c[1], Math.hypot(r[0] - c[0], r[1] - c[1]), 0, Math.PI * 2); x.setLineDash([4 * px, 3 * px]); x.strokeStyle = "#ffffff"; x.lineWidth = px; x.stroke(); x.setLineDash([]); ring(...c, f.stops[0]?.color ?? "#fff"); ring(...r, f.stops[f.stops.length - 1]?.color ?? "#fff"); }
      if (f.type === "freeform") for (const q of f.points) ring(...W(q.x, q.y), q.color);
    },
    busy: () => true,
    cancel() { base = null; drag = null; },
  };
}
