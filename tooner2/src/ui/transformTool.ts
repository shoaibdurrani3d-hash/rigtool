// Free transform (Q): a box around the selection with handles. Modes: Free (corners scale, edges stretch, just outside a corner rotates;
// Ctrl+corner = distort, Ctrl+Shift+corner = perspective, Ctrl+edge = skew), or a fixed mode: Scale / Rotate / Skew / Distort / Perspective / Warp.
// Inside the box = move. Shift keeps proportions / snaps angles to 15 degrees, Alt scales from the centre.
// Move / scale / rotate keep a shape's geometry (it stays a rectangle, ellipse...); skew that cannot be kept, distort, perspective and warp
// bake the shape into an editable path (Edit points tool, D). Generated items (trees...) take move / scale / rotate as their generator edits.
import { affApply, affInv, affMul, camAff, camOf, worldAff, type Aff } from "../core/geom";
import { homography, mapPaths, toD, geomToPaths, warpFn, type WarpStyle } from "../core/paths";
import type { Id, Paint, Scene, SceneNode, ShapeNode } from "../core/types";
import { hitTest, worldBox } from "./hit";
import { clickTarget } from "../core/doc";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { detachItems, regenerate } from "../gen/generate";

export type XMode = "free" | "scale" | "rotate" | "skew" | "distort" | "perspective" | "warp";
export const xform = { mode: "free" as XMode, warp: "arc" as WarpStyle, bend: 0.5, vertical: false, detail: 8 };      // detail = pieces per segment for curved maps (warp / distort / perspective)
const S = () => useApp.getState();
type Map2 = { kind: "affine"; m: Aff } | { kind: "curve"; f: (x: number, y: number) => [number, number]; subdiv: number };
interface Box { x0: number; y0: number; x1: number; y1: number }

// the shapes a transform acts on (groups -> their shapes); generated items grouped per generator item
function targets(s: Scene, ids: Id[]) {
  const shapes = new Set<Id>(), items = new Map<Id, Set<number>>();
  const add = (id: Id) => {
    const n = s.nodes[id]; if (!n || n.locked) return;
    if (n.kind === "group") { if (n.gen) { for (const c of n.children) { const q = s.nodes[c] as ShapeNode; if (q?.gi !== undefined) { if (!items.has(n.id)) items.set(n.id, new Set()); items.get(n.id)!.add(q.gi); } } } else n.children.forEach(add); return; }
    const g = n.parent ? s.nodes[n.parent] : undefined;
    if (n.gi !== undefined && g?.kind === "group" && g.gen) { if (!items.has(g.id)) items.set(g.id, new Set()); items.get(g.id)!.add(n.gi); return; }
    shapes.add(id);
  };
  ids.forEach(add);
  return { shapes: [...shapes].map((id) => s.nodes[id] as ShapeNode), items };
}
export function selectionBox(s: Scene, ids: Id[]): Box | null {
  const { shapes, items } = targets(s, ids);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (n: ShapeNode) => { const b = worldBox(s, n); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); };
  shapes.forEach(eat);
  for (const [gid, gis] of items) for (const c of (s.nodes[gid] as { children: Id[] }).children) { const q = s.nodes[c] as ShapeNode; if (q?.gi !== undefined && gis.has(q.gi) && !q.name.endsWith("cast shadow")) eat(q); }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
export const mapPaint = (p: Paint | null, f: (x: number, y: number) => [number, number], k: number): Paint | null => {
  if (!p) return p;
  if (p.type === "linear") { const a = f(p.x0, p.y0), b = f(p.x1, p.y1); return { ...p, x0: a[0], y0: a[1], x1: b[0], y1: b[1] }; }
  if (p.type === "radial") { const c = f(p.cx, p.cy); return { ...p, cx: c[0], cy: c[1], r: p.r * k }; }
  if (p.type === "freeform") return { ...p, points: p.points.map((q) => { const c = f(q.x, q.y); return { ...q, x: c[0], y: c[1] }; }) };
  if (p.type === "texture") { const c = f(p.ox, p.oy); return { ...p, ox: c[0], oy: c[1], scale: p.scale * k }; }
  if (p.type === "pattern") return { ...p, scale: p.scale * k };
  return p;
};
// apply a mapping (in view / world units) to the selection; returns the new scene + how many generated items could not take it
export function applyMap(base: Scene, ids: Id[], map: Map2): { scene: Scene; skipped: number; sel?: Id[] } {
  const t0 = targets(base, ids);
  if (map.kind === "curve" && t0.items.size) {      // distort / perspective / warp of generated items (trees...): they become plain shapes first, then bend like any shape
    let sc = base; const sel = t0.shapes.map((n) => n.id), groups: Id[] = [];
    for (const [gid, gis] of t0.items) { const r = detachItems(sc, gid, gis); sc = r.scene; sel.push(...r.shapes); groups.push(...r.groups); }
    return { ...applyMap(sc, sel, map), sel: [...t0.shapes.map((n) => n.id), ...groups] };
  }
  const { shapes, items } = t0, nodes = { ...base.nodes };
  const fw = base.frame.w, fh = base.frame.h;
  for (const n of shapes) {
    const Wc = worldAff(base, n, true), par = n.parent ? base.nodes[n.parent] : undefined, Pc = affMul(camAff(camOf(base), fw, fh, n.depth), par ? worldAff(base, par, false) : [1, 0, 0, 1, 0, 0]), Pi = affInv(Pc);
    if (map.kind === "affine") {      // keep the geometry when the result has no skew
      const L = affMul(Pi, affMul(map.m, Wc)), sx = Math.hypot(L[0], L[1]), sy = (L[0] * L[3] - L[1] * L[2]) / (sx || 1), skew = Math.abs(L[0] * L[2] + L[1] * L[3]) / Math.max(1e-9, sx * Math.abs(sy));
      if (skew < 1e-4 && sx > 1e-6) { nodes[n.id] = { ...n, t: { x: L[4], y: L[5], rot: (Math.atan2(L[1], L[0]) * 180) / Math.PI, sx, sy } } as SceneNode; continue; }
    }
    // bake: local -> world -> mapped -> parent space; the new path is centred on its own box
    const f0 = (x: number, y: number): [number, number] => { const w = affApply(Wc, x, y), m = map.kind === "affine" ? affApply(map.m, w[0], w[1]) : map.f(w[0], w[1]); return affApply(Pi, m[0], m[1]); };
    const sp = mapPaths(geomToPaths(n.geom), f0, map.kind === "curve" ? map.subdiv : 1);
    if (!sp.every((q) => q.nodes.every((v) => Number.isFinite(v.x + v.y + v.ix + v.iy + v.ox + v.oy) && Math.abs(v.x) < 1e6 && Math.abs(v.y) < 1e6))) continue;      // a broken map (corner dragged too far): keep the shape as it was
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const s of sp) for (const q of s.nodes) { bx0 = Math.min(bx0, q.x); bx1 = Math.max(bx1, q.x); by0 = Math.min(by0, q.y); by1 = Math.max(by1, q.y); }
    const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, f = (x: number, y: number): [number, number] => { const q = f0(x, y); return [q[0] - cx, q[1] - cy]; };
    const centred = sp.map((s) => ({ closed: s.closed, nodes: s.nodes.map((q) => ({ ...q, x: q.x - cx, y: q.y - cy })) }));
    const k = Math.sqrt(Math.abs((Wc[0] * Wc[3] - Wc[1] * Wc[2]))) || 1;
    nodes[n.id] = { ...n, t: { x: cx, y: cy, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: toD(centred), ...(n.geom.type === "path" && n.geom.evenodd ? { evenodd: true } : {}) }, fill: mapPaint(n.fill, f, k), stroke: n.stroke ? { ...n.stroke, width: n.stroke.width * k } : null } as SceneNode;
  }
  let scene: Scene = { ...base, nodes }, skipped = 0;
  for (const [gid, gis] of items) {      // generated items: move / scale / rotate become the generator's item edits
    const g = base.nodes[gid]; if (!g || g.kind !== "group" || !g.gen) continue;
    if (map.kind !== "affine") { skipped += gis.size; continue; }
    const m = map.m, ang = (Math.atan2(m[1], m[0]) * 180) / Math.PI, sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), edits = { ...(g.gen.edits ?? {}) };
    for (const gi of gis) {
      const parts = g.children.map((c) => base.nodes[c] as ShapeNode).filter((q) => q?.gi === gi && !q.name.endsWith("cast shadow")); if (!parts.length) continue;
      let x0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of parts) { const b = worldBox(base, q); x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
      const bx = (x0 + x1) / 2, [nx, ny] = affApply(m, bx, y1), e = { ...(edits[gi] ?? {}) };
      e.dx = (e.dx ?? 0) + nx - bx; e.dy = (e.dy ?? 0) + ny - y1; if (Math.abs(sc - 1) > 1e-4) e.s = (e.s ?? 1) * sc; if (Math.abs(ang) > 1e-3) e.rot = (((e.rot ?? 0) + ang + 540) % 360) - 180;
      edits[gi] = e;
    }
    scene = regenerate(scene, gid, { edits });
  }
  return { scene, skipped };
}
// the selection as plain shapes you can reshape (groups -> their shapes; generated items -> their own groups of plain shapes)
export function editableShapes(base: Scene, ids: Id[]): { scene: Scene; shapes: Id[]; sel: Id[] | null } {
  const t0 = targets(base, ids); let sc = base; const shapes = t0.shapes.map((n) => n.id), groups: Id[] = [];
  for (const [gid, gis] of t0.items) { const r = detachItems(sc, gid, gis); sc = r.scene; shapes.push(...r.shapes); groups.push(...r.groups); }
  return { scene: sc, shapes, sel: groups.length ? [...t0.shapes.map((n) => n.id), ...groups] : null };
}
const T = (x: number, y: number): Aff => [1, 0, 0, 1, x, y];
const about = (m: Aff, x: number, y: number): Aff => affMul(T(x, y), affMul(m, T(-x, -y)));
export function warpSelection(base: Scene, ids: Id[]) {
  const b = selectionBox(base, ids); if (!b) return { scene: base, skipped: 0 };
  return applyMap(base, ids, { kind: "curve", f: warpFn(xform.warp, xform.bend, b, xform.vertical), subdiv: Math.max(1, Math.round(xform.detail)) });
}

type Handle = { kind: "move" } | { kind: "corner"; k: number } | { kind: "edge"; k: number } | { kind: "rotate" } | { kind: "warp" };
export function transformTool(): ToolHandler {
  let base: Scene | null = null, box: Box | null = null, h: Handle | null = null, start: Ptr | null = null, map: Map2 | null = null, hover: Ptr | null = null, bend0 = 0;
  const corners = (b: Box): [number, number][] => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
  const edges = (b: Box): [number, number][] => [[(b.x0 + b.x1) / 2, b.y0], [b.x1, (b.y0 + b.y1) / 2], [(b.x0 + b.x1) / 2, b.y1], [b.x0, (b.y0 + b.y1) / 2]];
  const pick = (b: Box, p: Ptr): Handle | null => {
    const tol = 8 / p.zoom, near = (q: [number, number]) => Math.hypot(p.wx - q[0], p.wy - q[1]) < tol;
    if (xform.mode === "warp") { const tm = edges(b)[0]; if (Math.hypot(p.wx - tm[0], p.wy - (tm[1] - 24 / p.zoom)) < tol * 1.5 || near(tm)) return { kind: "warp" }; }
    const c = corners(b).findIndex(near); if (c >= 0) return xform.mode === "rotate" ? { kind: "rotate" } : { kind: "corner", k: c };
    const e = edges(b).findIndex(near); if (e >= 0) return xform.mode === "rotate" ? { kind: "rotate" } : { kind: "edge", k: e };
    const inside = p.wx > b.x0 && p.wx < b.x1 && p.wy > b.y0 && p.wy < b.y1;
    if (inside) return { kind: "move" };
    if (xform.mode === "rotate") return { kind: "rotate" };
    if (corners(b).some((q) => Math.hypot(p.wx - q[0], p.wy - q[1]) < tol * 4)) return { kind: "rotate" };      // just outside a corner
    return null;
  };
  const compute = (p: Ptr): Map2 | null => {
    if (!box || !h || !start) return null;
    const b = box, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, dx = p.wx - start.wx, dy = p.wy - start.wy, w = b.x1 - b.x0 || 1, hh = b.y1 - b.y0 || 1;
    const mode = xform.mode === "free" ? (h.kind === "corner" && p.shift && p.ctrl ? "perspective" : h.kind === "corner" && p.ctrl ? "distort" : h.kind === "edge" && p.ctrl ? "skew" : "scale") : xform.mode;
    if (h.kind === "move") return { kind: "affine", m: T(dx, dy) };
    if (h.kind === "rotate") { let a = Math.atan2(p.wy - cy, p.wx - cx) - Math.atan2(start.wy - cy, start.wx - cx); if (p.shift) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); const c = Math.cos(a), s = Math.sin(a); return { kind: "affine", m: about([c, s, -s, c, 0, 0], cx, cy) }; }
    if (h.kind === "warp") { xform.bend = Math.max(-1, Math.min(1, bend0 - dy / (hh / 2))); return { kind: "curve", f: warpFn(xform.warp, xform.bend, b, xform.vertical), subdiv: Math.max(1, Math.round(xform.detail)) }; }
    const C = corners(b);
    if (h.kind === "corner") {
      if (mode === "distort" || mode === "perspective") {
        const Q = C.map((q) => [...q] as [number, number]); Q[h.k] = [C[h.k][0] + dx, C[h.k][1] + dy];
        if (mode === "perspective") { if (Math.abs(dx) >= Math.abs(dy)) { const o = [1, 0, 3, 2][h.k]; Q[h.k] = [C[h.k][0] + dx, C[h.k][1]]; Q[o] = [C[o][0] - dx, C[o][1]]; } else { const o = [3, 2, 1, 0][h.k]; Q[h.k] = [C[h.k][0], C[h.k][1] + dy]; Q[o] = [C[o][0], C[o][1] - dy]; } }
        const H = homography(Q); return { kind: "curve", f: (x, y) => H((x - b.x0) / w, (y - b.y0) / hh), subdiv: 4 };
      }
      if (mode === "skew") return null;
      const ax = p.alt ? cx : C[(h.k + 2) % 4][0], ay = p.alt ? cy : C[(h.k + 2) % 4][1];
      let sx = (C[h.k][0] + dx - ax) / ((C[h.k][0] - ax) || 1), sy = (C[h.k][1] + dy - ay) / ((C[h.k][1] - ay) || 1);
      if (p.shift) { const s = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx || 1) * s; sy = Math.sign(sy || 1) * s; }
      return { kind: "affine", m: about([sx, 0, 0, sy, 0, 0], ax, ay) };
    }
    if (h.kind === "edge") {
      const E = edges(b), horiz = h.k === 0 || h.k === 2;
      if (mode === "skew") { if (horiz) { const ya = h.k === 0 ? b.y1 : b.y0, sh = dx / ((E[h.k][1] - ya) || 1); return { kind: "affine", m: [1, 0, sh, 1, -sh * ya, 0] }; } const xa = h.k === 1 ? b.x0 : b.x1, sh = dy / ((E[h.k][0] - xa) || 1); return { kind: "affine", m: [1, sh, 0, 1, 0, -sh * xa] }; }
      if (mode === "distort" || mode === "perspective") return null;
      const opp = E[(h.k + 2) % 4], a = p.alt ? [cx, cy] : opp;
      if (horiz) { let s = (E[h.k][1] + dy - a[1]) / ((E[h.k][1] - a[1]) || 1); if (p.shift) return { kind: "affine", m: about([s, 0, 0, s, 0, 0], cx, a[1]) }; return { kind: "affine", m: about([1, 0, 0, s, 0, 0], a[0], a[1]) }; }
      let s = (E[h.k][0] + dx - a[0]) / ((E[h.k][0] - a[0]) || 1); if (p.shift) return { kind: "affine", m: about([s, 0, 0, s, 0, 0], a[0], cy) }; return { kind: "affine", m: about([s, 0, 0, 1, 0, 0], a[0], a[1]) };
    }
    return null;
  };
  let memo: { scene: Scene | null; sel: unknown; box: Box | null } = { scene: null, sel: null, box: null };
  const cur = (): Box | null => { const s = S(); if (memo.scene === s.doc.scene && memo.sel === s.selection) return memo.box; memo = { scene: s.doc.scene, sel: s.selection, box: s.selection.length ? selectionBox(s.doc.scene, s.selection) : null }; return memo.box; };      // once per change, not per hover
  let raf = 0, last: Ptr | null = null;
  const frame = () => { raf = 0; if (!base || !last) return; map = compute(last); if (map) S().preview(applyMap(base, S().selection, map).scene); };      // at most one update per screen frame
  return {
    down(p) {
      const s = S(), b = cur(), hd0 = b ? pick(b, p) : null;
      if (!hd0) {      // a click on a shape (outside the current box) selects it, like Illustrator's free transform
        const id = hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom);
        if (id) { s.select(clickTarget(s.doc.scene, id, p.ctrl)); return; }
        if (!b) s.say("Free transform: click a shape, then drag the box handles");
        return;
      }
      const hd = hd0;
      base = s.doc.scene; box = b; h = hd; start = p; bend0 = xform.bend; map = null;
      if (hd.kind === "warp") { map = compute(p); if (map) s.preview(applyMap(base, s.selection, map).scene); }
    },
    move(p) {
      hover = p;
      if (!base || !p.buttons) return;
      last = p; if (!raf) raf = requestAnimationFrame(frame);
    },
    up() {
      if (!base) return;
      if (raf) { cancelAnimationFrame(raf); raf = 0; if (last) map = compute(last); }
      const s = S(), b = base; base = null;
      if (map) { const r = applyMap(b, s.selection, map); s.preview(r.scene); s.commitFrom(b, "Transform"); if (r.sel) { s.select(r.sel); s.say("Generated items became editable shapes (their own groups) to take this transform"); } }
      h = null; map = null; start = null;
    },
    key(e) { if (e.key === "Escape" && base) { S().preview(base); base = null; return true; } return false; },
    overlay(x, px) {
      const b = base && box ? box : cur(); if (!b) return;
      const shown: [number, number][] = [];      // the box after the transform (curved maps: sampled edges)
      const C = corners(b), mp = map, f = (q: [number, number]): [number, number] => (!mp ? q : mp.kind === "affine" ? affApply(mp.m, q[0], q[1]) : mp.f(q[0], q[1]));
      for (let i = 0; i < 4; i++) { const a = C[i], c = C[(i + 1) % 4]; for (let k = 0; k < 12; k++) shown.push(f([a[0] + ((c[0] - a[0]) * k) / 12, a[1] + ((c[1] - a[1]) * k) / 12])); }
      x.save(); x.strokeStyle = "#4da3ff"; x.lineWidth = 1.5 * px; x.beginPath(); shown.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.stroke();
      const sq = (q: [number, number], fill: string) => { x.fillStyle = fill; x.fillRect(q[0] - 4.5 * px, q[1] - 4.5 * px, 9 * px, 9 * px); x.strokeStyle = "#1a4f8f"; x.lineWidth = px; x.strokeRect(q[0] - 4.5 * px, q[1] - 4.5 * px, 9 * px, 9 * px); };
      if (!map) { C.forEach((q) => sq(q, "#ffffff")); edges(b).forEach((q) => sq(q, "#cfe3ff")); }
      if (xform.mode === "warp") { const tm = edges(b)[0]; x.beginPath(); x.arc(tm[0], tm[1] - 24 * px, 6 * px, 0, Math.PI * 2); x.fillStyle = "#ffd27a"; x.fill(); x.stroke(); }
      const label = { free: "Free: corners scale · outside a corner rotates · Ctrl+corner distort · Ctrl+Shift perspective · Ctrl+edge skew", scale: "Scale (Shift = proportional, Alt = from centre)", rotate: "Rotate (Shift = 15°)", skew: "Skew: drag an edge", distort: "Distort: drag any corner", perspective: "Perspective: drag a corner", warp: `Warp ${xform.warp}: drag the yellow dot (bend ${xform.bend.toFixed(2)})` }[xform.mode];
      x.font = `${12 * px}px system-ui, sans-serif`; const tw = x.measureText(label).width; x.fillStyle = "rgba(20,30,50,0.85)"; x.fillRect(b.x0, b.y1 + 10 * px, tw + 10 * px, 18 * px); x.fillStyle = "#fff"; x.fillText(label, b.x0 + 5 * px, b.y1 + 23 * px);
      if (hover && !base) { const hd = pick(b, hover); if (hd?.kind === "rotate") { x.beginPath(); x.arc(hover.wx, hover.wy, 9 * px, -2.4, 1.6); x.strokeStyle = "#ffd27a"; x.lineWidth = 2 * px; x.stroke(); } }
      x.restore();
    },
    busy: () => true,
    cancel() { if (base) S().preview(base); base = null; map = null; h = null; },
  };
}
