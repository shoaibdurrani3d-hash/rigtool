// Edit points (D): edit the anchors of a shape or of a path-scatter path. Click a shape to edit it; drag an anchor (its handles follow), drag a
// handle (the opposite one stays in line; Alt = break the line), Alt+click on the outline adds a point, Delete removes the selected point.
// A path-scatter generator: its drawn path shows; moving its points re-flows the items along it. A rectangle / ellipse / star becomes a path
// on the first edit.
import { affApply, affInv, worldAff } from "../core/geom";
import { geomToPaths, nearestSeg, splitSeg, toD, type SubPath } from "../core/paths";
import type { Id, Scene, ShapeNode } from "../core/types";
import { drawOrder } from "../core/doc";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { detachItems, genOf, regenerate } from "../gen/generate";

const S = () => useApp.getState();
// item = a part of a generated tree / rock / house: its whole item becomes plain shapes (their own group) on the first edit
export type Target = { kind: "shape"; id: Id } | { kind: "gen"; id: Id } | { kind: "item"; id: Id };
type Grab = { kind: "anchor" | "in" | "out"; si: number; i: number };
export function findTarget(s: ReturnType<typeof S>): Target | null {
  const id = s.selection[0]; if (!id) return null;
  const g = genOf(s.doc.scene, id);
  if (g?.gen?.mode === "path" && g.gen.path) return { kind: "gen", id: g.id };
  const n = s.doc.scene.nodes[id];
  if (n?.kind === "shape") return n.gi === undefined ? { kind: "shape", id } : { kind: "item", id };
  return null;
}
// the target's sub-paths in world (view) units + a writer
export function readTarget(sc: Scene, t: Target): { sp: SubPath[]; write: (sp: SubPath[]) => Scene } | null {
  if (t.kind === "gen") {
    const g = sc.nodes[t.id]; if (!g || g.kind !== "group" || !g.gen?.path) return null;
    const closed = g.gen.pathMode === "fill" || g.gen.asset === "water";
    return { sp: [{ closed, nodes: g.gen.path.map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 })) }], write: (sp) => regenerate(sc, t.id, { path: sp[0].nodes.map((q) => [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10] as [number, number]) }) };
  }
  const n = sc.nodes[t.id] as ShapeNode | undefined; if (!n || n.kind !== "shape") return null;
  const W = worldAff(sc, n), Wi = affInv(W), sp = geomToPaths(n.geom).map((s) => ({ closed: s.closed, nodes: s.nodes.map((q) => { const [x, y] = affApply(W, q.x, q.y), [ax, ay] = affApply(W, q.x + q.ix, q.y + q.iy), [bx, by] = affApply(W, q.x + q.ox, q.y + q.oy); return { x, y, ix: ax - x, iy: ay - y, ox: bx - x, oy: by - y }; }) }));
  const write = (sp2: SubPath[]) => { const loc = sp2.map((s) => ({ closed: s.closed, nodes: s.nodes.map((q) => { const [x, y] = affApply(Wi, q.x, q.y), [ax, ay] = affApply(Wi, q.x + q.ix, q.y + q.iy), [bx, by] = affApply(Wi, q.x + q.ox, q.y + q.oy); return { x, y, ix: ax - x, iy: ay - y, ox: bx - x, oy: by - y }; }) })); return { ...sc, nodes: { ...sc.nodes, [n.id]: { ...n, geom: { type: "path" as const, d: toD(loc), ...(n.geom.type === "path" && n.geom.evenodd ? { evenodd: true } : {}) } } } }; };
  return { sp, write };
}
// a generated part -> a plain shape (its whole item detached so it stays together)
export function detachTarget(sc: Scene, t: Target): { scene: Scene; t: Target } {
  if (t.kind !== "item") return { scene: sc, t };
  const n = sc.nodes[t.id] as ShapeNode | undefined; if (!n || n.gi === undefined || !n.parent) return { scene: sc, t: { kind: "shape", id: t.id } };
  const r = detachItems(sc, n.parent, [n.gi]), id = r.from[t.id];
  return id ? { scene: r.scene, t: { kind: "shape", id } } : { scene: sc, t };
}
export type PointHit = { kind: "anchor"; si: number; i: number } | { kind: "seg"; si: number; i: number; t: number };
export function pointHit(sc: Scene, t: Target, p: Ptr, tol = 7): PointHit | null {
  const r = readTarget(sc, t); if (!r) return null;
  const T = tol / p.zoom;
  for (let si = 0; si < r.sp.length; si++) for (let i = 0; i < r.sp[si].nodes.length; i++) { const q = r.sp[si].nodes[i]; if (Math.hypot(p.wx - q.x, p.wy - q.y) < T) return { kind: "anchor", si, i }; }
  const near = nearestSeg(r.sp, p.wx, p.wy);
  return near.d < T ? { kind: "seg", si: near.si, i: near.i, t: near.t } : null;
}
// the shape under the pointer among the selection: the selected shape itself, or (Illustrator-like) any shape inside a selected group /
// imported SVG / generated item whose outline is under the pointer (topmost first)
export function targetAt(s: ReturnType<typeof S>, p: Ptr): Target | null {
  const sc = s.doc.scene, t0 = findTarget(s);
  if (t0 && pointHit(sc, t0, p)) return t0;
  const shapes: ShapeNode[] = [], seen = new Set<Id>();
  const eat = (id: Id) => { if (seen.has(id)) return; seen.add(id); const n = sc.nodes[id]; if (!n) return; if (n.kind === "shape") shapes.push(n); else n.children.forEach(eat); };
  s.selection.forEach(eat);
  const order = new Map(drawOrder(sc).map((n, i) => [n.id, i]));
  shapes.sort((a, b) => (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0));
  for (const n of shapes) { if (n.name.endsWith("cast shadow")) continue; const t: Target = n.gi === undefined ? { kind: "shape", id: n.id } : { kind: "item", id: n.id }; if (pointHit(sc, t, p)) return t; }
  return t0;
}
// a smooth point <-> a corner (Alt+click with the Pen): a corner gets handles along its neighbours' direction, a smooth point loses them
function convertPoint(q: SubPath, i: number): SubPath {
  const N = q.nodes, a = N[i], hasH = a.ix || a.iy || a.ox || a.oy;
  if (hasH) return { ...q, nodes: N.map((v, k) => (k === i ? { ...v, ix: 0, iy: 0, ox: 0, oy: 0 } : v)) };
  const prev = N[(i - 1 + N.length) % N.length], next = N[(i + 1) % N.length], dx = next.x - prev.x, dy = next.y - prev.y, L = Math.hypot(dx, dy) || 1;
  const lp = Math.hypot(a.x - prev.x, a.y - prev.y) / 3, ln = Math.hypot(next.x - a.x, next.y - a.y) / 3;
  return { ...q, nodes: N.map((v, k) => (k === i ? { ...v, ix: (-dx / L) * lp, iy: (-dy / L) * lp, ox: (dx / L) * ln, oy: (dy / L) * ln } : v)) };
}
// add / delete an anchor of the selected shape at the pointer (pen tool, add / delete point tools, Alt+click in Edit points); true = done
export function editPoint(p: Ptr, how: "add" | "delete" | "auto"): boolean {
  const s = S(), t = targetAt(s, p); if (!t) return false;
  const h = pointHit(s.doc.scene, t, p); if (!h) return false;
  if (h.kind === "anchor" && how === "add") return false;
  if (h.kind === "seg" && how === "delete") return false;
  const b = s.doc.scene, d = detachTarget(b, t), r = readTarget(d.scene, d.t); if (!r) return false;
  let sp: SubPath[];
  if (h.kind === "seg") sp = r.sp.map((q, k) => (k === h.si ? splitSeg(q, h.i, h.t) : q));
  else if (how === "auto" && p.alt) { sp = r.sp.map((q, k) => (k === h.si ? convertPoint(q, h.i) : q)); s.preview(r.write(sp)); s.commitFrom(b, "Convert point"); if (d.t.id !== t.id) s.select([d.t.id]); return true; }
  else { if (r.sp[h.si].nodes.length <= 2) { s.say("A path needs at least 2 points"); return true; } sp = r.sp.map((q, k) => (k === h.si ? { closed: q.closed, nodes: q.nodes.filter((_, i) => i !== h.i) } : q)); }
  s.preview(r.write(sp)); s.commitFrom(b, h.kind === "seg" ? "Add point" : "Delete point");
  if (d.t.id !== t.id) s.select([d.t.id]);
  return true;
}
// Add / Delete anchor point tools (like Illustrator's + / - pens): click the outline / an anchor of the selected shape; a click elsewhere selects
export function anchorTool(how: "add" | "delete"): () => ToolHandler {
  return () => {
    let hover: Ptr | null = null;
    return {
      down(p) {
        if (editPoint(p, how)) return;
        const s = S(), id = hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom);
        if (id) s.select([id]); else s.say(how === "add" ? "Add point: click on the outline of the selected shape" : "Delete point: click an anchor of the selected shape");
      },
      move(p) { hover = p; },
      up() { /* one click = one edit */ },
      overlay(x, px) { const t = findTarget(S()); if (t) drawPoints(x, px, S().doc.scene, t, null); if (hover) { const h = t ? pointHit(S().doc.scene, t, hover) : null; x.save(); x.font = `${14 * px}px system-ui, sans-serif`; x.fillStyle = (how === "add" ? h?.kind === "seg" : h?.kind === "anchor") ? "#ffd84d" : "#ffffff"; x.fillText(how === "add" ? "+" : "−", hover.wx + 10 * px, hover.wy - 6 * px); x.restore(); } },
      busy: () => false,
      cancel() { /* nothing pending */ },
    };
  };
}
// the outline, the handles of the selected point, then the anchors
export function drawPoints(x: CanvasRenderingContext2D, px: number, sc: Scene, t: Target, sel: { si: number; i: number } | null) {
  const r = readTarget(sc, t); if (!r) return;
  x.save(); x.lineWidth = 1.2 * px;
  for (const sp of r.sp) {
    x.beginPath(); const N = sp.nodes;
    N.forEach((q, i) => { if (!i) { x.moveTo(q.x, q.y); return; } const a = N[i - 1]; x.bezierCurveTo(a.x + a.ox, a.y + a.oy, q.x + q.ix, q.y + q.iy, q.x, q.y); });
    if (sp.closed && N.length > 1) { const a = N[N.length - 1], q = N[0]; x.bezierCurveTo(a.x + a.ox, a.y + a.oy, q.x + q.ix, q.y + q.iy, q.x, q.y); }
    x.strokeStyle = "#4da3ff"; x.stroke();
  }
  r.sp.forEach((sp, si) => sp.nodes.forEach((q, i) => {
    const on = sel && sel.si === si && sel.i === i;
    if (on) for (const [hx, hy] of [[q.ix, q.iy], [q.ox, q.oy]]) { if (!hx && !hy) continue; x.beginPath(); x.moveTo(q.x, q.y); x.lineTo(q.x + hx, q.y + hy); x.strokeStyle = "#ffffff"; x.stroke(); x.beginPath(); x.arc(q.x + hx, q.y + hy, 4 * px, 0, Math.PI * 2); x.fillStyle = "#4da3ff"; x.fill(); }
    x.fillStyle = on ? "#4da3ff" : "#ffffff"; x.fillRect(q.x - 4 * px, q.y - 4 * px, 8 * px, 8 * px); x.strokeStyle = "#1a4f8f"; x.strokeRect(q.x - 4 * px, q.y - 4 * px, 8 * px, 8 * px);
  }));
  x.restore();
}
export function directTool(): ToolHandler {
  let raf = 0, pending: Ptr | null = null, orig: Scene | null = null;
  let target: Target | null = null, sel: { si: number; i: number } | null = null, base: Scene | null = null, grab: Grab | null = null, hover: Ptr | null = null;
  const find = findTarget, read = readTarget;
  const tol = (p: Ptr) => 7 / p.zoom;
  return {
    down(p) {
      const s = S();
      target = find(s);
      if (!target || !read(s.doc.scene, target)) {      // click a shape to edit its points
        const id = hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom);
        if (id) { s.select([id]); target = find(S()); sel = null; }
        if (!target) { if (!id) s.say("Edit points: click a shape, or a path-scatter generator"); return; }
      }
      const r = read(S().doc.scene, target)!, T = tol(p);
      grab = null;
      r.sp.forEach((sp, si) => sp.nodes.forEach((q, i) => {
        if (grab) return;
        if (Math.hypot(p.wx - q.x, p.wy - q.y) < T) grab = { kind: "anchor", si, i };
        else if (sel && sel.si === si && sel.i === i && (q.ix || q.iy) && Math.hypot(p.wx - q.x - q.ix, p.wy - q.y - q.iy) < T) grab = { kind: "in", si, i };
        else if (sel && sel.si === si && sel.i === i && (q.ox || q.oy) && Math.hypot(p.wx - q.x - q.ox, p.wy - q.y - q.oy) < T) grab = { kind: "out", si, i };
      }));
      if (grab) { sel = { si: (grab as Grab).si, i: (grab as Grab).i }; orig = S().doc.scene; const d = detachTarget(orig, target); target = d.t; base = d.scene; if (base !== orig) { S().preview(base); S().select([target.id]); } return; }
      const near = nearestSeg(r.sp, p.wx, p.wy);
      if (near.d < T && p.alt) { if (editPoint(p, "add")) { target = find(S()); sel = { si: near.si, i: near.i + 1 }; } return; }      // Alt+click on the outline: a new point there
      if (near.d > T) { const id = hitTest(S().doc.scene, p.wx, p.wy, 4 / p.zoom); if (id && id !== S().selection[0]) { S().select([id]); target = find(S()); sel = null; } else if (!id) { sel = null; } }
    },
    move(p) {
      hover = p;
      if (!base || !grab || !target || !p.buttons) return;
      pending = p; if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending) apply(pending); });      // at most one update per screen frame
    },
    up() { if (raf) { cancelAnimationFrame(raf); raf = 0; if (pending) apply(pending); } pending = null; if (base) { S().commitFrom(orig ?? base, "Edit points"); base = null; orig = null; } grab = null; },
    key(e) { return keyDown(e); },
    overlay(x, px) { drawOverlay(x, px); },
    busy: () => true,
    cancel() { if (base) S().preview(orig ?? base); base = null; orig = null; grab = null; },
  };
  function apply(p: Ptr) {
      if (!base || !grab || !target) return;
      const r = read(base, target); if (!r) return;
      const g = grab, sp = r.sp.map((s) => ({ closed: s.closed, nodes: s.nodes.map((q) => ({ ...q })) })), q = sp[g.si].nodes[g.i];
      if (g.kind === "anchor") { q.x = p.wx; q.y = p.wy; }
      else {
        const hx = p.wx - q.x, hy = p.wy - q.y;
        if (g.kind === "in") { q.ix = hx; q.iy = hy; } else { q.ox = hx; q.oy = hy; }
        if (!p.alt) { const L = g.kind === "in" ? Math.hypot(q.ox, q.oy) : Math.hypot(q.ix, q.iy), l = Math.hypot(hx, hy) || 1; if (L > 0) { if (g.kind === "in") { q.ox = (-hx / l) * L; q.oy = (-hy / l) * L; } else { q.ix = (-hx / l) * L; q.iy = (-hy / l) * L; } } }      // smooth point: the other handle stays in line
      }
      S().preview(r.write(sp));
  }
  function keyDown(e: KeyboardEvent): boolean {
      if (e.key === "Escape") { sel = null; return false; }      // Esc: drop the point and (global Esc) go back to Select
      if ((e.key === "Delete" || e.key === "Backspace") && sel && target) {
        const s = S(), b = s.doc.scene, d = detachTarget(b, target), r = read(d.scene, d.t); if (!r) return false;
        const sp = r.sp.map((q, k) => (k === sel!.si ? { closed: q.closed, nodes: q.nodes.filter((_, i) => i !== sel!.i) } : q));
        if (sp[sel.si].nodes.length < 2) { s.say("A path needs at least 2 points"); return true; }
        s.preview(r.write(sp)); s.commitFrom(b, "Delete point"); if (d.t.id !== target.id) s.select([d.t.id]); target = d.t; sel = null; return true;
      }
      return false;
  }
  function drawOverlay(x: CanvasRenderingContext2D, px: number) {
      const s = S(), t = target && read(s.doc.scene, target) ? target : find(s); if (!t) { if (hover) { x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("click a shape or a path-scatter path", hover.wx + 12 * px, hover.wy - 8 * px); } return; }
      drawPoints(x, px, s.doc.scene, t, sel);
  }
}
