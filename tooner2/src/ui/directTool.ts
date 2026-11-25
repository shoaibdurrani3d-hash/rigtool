// Edit points (D): edit the anchors of a shape or of a path-scatter path. Click a shape to edit it; drag an anchor (its handles follow), drag a
// handle (the opposite one stays in line; Alt = break the line), Alt+click on the outline adds a point, Delete removes the selected point.
// A path-scatter generator: its drawn path shows; moving its points re-flows the items along it. A rectangle / ellipse / star becomes a path
// on the first edit.
import { affApply, affInv, worldAff } from "../core/geom";
import { geomToPaths, nearestSeg, splitSeg, toD, type SubPath } from "../core/paths";
import type { Id, Scene, ShapeNode } from "../core/types";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { genOf, regenerate } from "../gen/generate";

const S = () => useApp.getState();
type Target = { kind: "shape"; id: Id } | { kind: "gen"; id: Id };
type Grab = { kind: "anchor" | "in" | "out"; si: number; i: number };
export function directTool(): ToolHandler {
  let raf = 0, pending: Ptr | null = null;
  let target: Target | null = null, sel: { si: number; i: number } | null = null, base: Scene | null = null, grab: Grab | null = null, hover: Ptr | null = null;
  const find = (s: ReturnType<typeof S>): Target | null => {
    const id = s.selection[0]; if (!id) return null;
    const g = genOf(s.doc.scene, id);
    if (g?.gen?.mode === "path" && g.gen.path) return { kind: "gen", id: g.id };
    const n = s.doc.scene.nodes[id];
    if (n?.kind === "shape" && n.gi === undefined) return { kind: "shape", id };
    return null;
  };
  // the target's sub-paths in world (view) units + a writer
  const read = (sc: Scene, t: Target): { sp: SubPath[]; write: (sp: SubPath[]) => Scene } | null => {
    if (t.kind === "gen") {
      const g = sc.nodes[t.id]; if (!g || g.kind !== "group" || !g.gen?.path) return null;
      const closed = g.gen.pathMode === "fill" || g.gen.asset === "water";
      return { sp: [{ closed, nodes: g.gen.path.map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 })) }], write: (sp) => regenerate(sc, t.id, { path: sp[0].nodes.map((q) => [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10] as [number, number]) }) };
    }
    const n = sc.nodes[t.id] as ShapeNode | undefined; if (!n || n.kind !== "shape") return null;
    const W = worldAff(sc, n), Wi = affInv(W), sp = geomToPaths(n.geom).map((s) => ({ closed: s.closed, nodes: s.nodes.map((q) => { const [x, y] = affApply(W, q.x, q.y), [ax, ay] = affApply(W, q.x + q.ix, q.y + q.iy), [bx, by] = affApply(W, q.x + q.ox, q.y + q.oy); return { x, y, ix: ax - x, iy: ay - y, ox: bx - x, oy: by - y }; }) }));
    const write = (sp2: SubPath[]) => { const loc = sp2.map((s) => ({ closed: s.closed, nodes: s.nodes.map((q) => { const [x, y] = affApply(Wi, q.x, q.y), [ax, ay] = affApply(Wi, q.x + q.ix, q.y + q.iy), [bx, by] = affApply(Wi, q.x + q.ox, q.y + q.oy); return { x, y, ix: ax - x, iy: ay - y, ox: bx - x, oy: by - y }; }) })); return { ...sc, nodes: { ...sc.nodes, [n.id]: { ...n, geom: { type: "path" as const, d: toD(loc) } } } }; };
    return { sp, write };
  };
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
      if (grab) { sel = { si: (grab as Grab).si, i: (grab as Grab).i }; base = S().doc.scene; return; }
      const near = nearestSeg(r.sp, p.wx, p.wy);
      if (near.d < T && p.alt) {      // Alt+click on the outline: a new point there
        const sp = r.sp.map((q, k) => (k === near.si ? splitSeg(q, near.i, near.t) : q));
        base = S().doc.scene; S().preview(r.write(sp)); S().commitFrom(base, "Add point"); base = null; sel = { si: near.si, i: near.i + 1 }; return;
      }
      if (near.d > T) { const id = hitTest(S().doc.scene, p.wx, p.wy, 4 / p.zoom); if (id && id !== S().selection[0]) { S().select([id]); target = find(S()); sel = null; } else if (!id) { sel = null; } }
    },
    move(p) {
      hover = p;
      if (!base || !grab || !target || !p.buttons) return;
      pending = p; if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending) apply(pending); });      // at most one update per screen frame
    },
    up() { if (raf) { cancelAnimationFrame(raf); raf = 0; if (pending) apply(pending); } pending = null; if (base) { S().commitFrom(base, "Edit points"); base = null; } grab = null; },
    key(e) { return keyDown(e); },
    overlay(x, px) { drawOverlay(x, px); },
    busy: () => true,
    cancel() { if (base) S().preview(base); base = null; grab = null; },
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
      if ((e.key === "Delete" || e.key === "Backspace") && sel && target) {
        const s = S(), r = read(s.doc.scene, target); if (!r) return false;
        const sp = r.sp.map((q, k) => (k === sel!.si ? { closed: q.closed, nodes: q.nodes.filter((_, i) => i !== sel!.i) } : q));
        if (sp[sel.si].nodes.length < 2) { s.say("A path needs at least 2 points"); return true; }
        const b = s.doc.scene; s.preview(r.write(sp)); s.commitFrom(b, "Delete point"); sel = null; return true;
      }
      return false;
  }
  function drawOverlay(x: CanvasRenderingContext2D, px: number) {
      const s = S(), t = target && read(s.doc.scene, target) ? target : find(s); if (!t) { if (hover) { x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("click a shape or a path-scatter path", hover.wx + 12 * px, hover.wy - 8 * px); } return; }
      const r = read(s.doc.scene, t); if (!r) return;
      x.save(); x.lineWidth = 1.2 * px;
      for (const sp of r.sp) {      // the outline, then the handles of the selected point, then the anchors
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
}
