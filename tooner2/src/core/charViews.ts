// Character views studio (owner 2026-12-02): draw a character's views. Every shape of a character keeps a drawing per view slot (front,
// 3/4, side, 3/4 back, back - ShapeDraw.views); between two slots a shape MORPHS when both drawings have the same points (start a view
// from its neighbour: same points), else it swaps half way. These helpers work per PART (a direct child of the character: a shape or a
// group of shapes) and per slot: the state, start from the nearest drawn view, hide, back to inherited, new strokes into a part, thumbnails
// and the SVG view sheet.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, subtree, uid } from "./doc";
import { affInv, affMul, geomBox, worldAff, type Aff } from "./geom";
import { SLOTS, autoBindPart, drawOf, geomAt, morphGeom, poseBones, rigOf, setRig, viewRig, viewSide, withPins, type Slot, type Views } from "./rig";

export const shapesOf = (s: Scene, partId: Id): ShapeNode[] => subtree(s, partId, []).map((q) => s.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape");
export const partsOf = (s: Scene, charId: Id): Id[] => { const n = s.nodes[charId]; return n && n.kind === "group" ? n.children.filter((c) => !!s.nodes[c]) : []; };
const putViews = (s: Scene, n: ShapeNode, v: Views): Scene => ({ ...s, nodes: { ...s.nodes, [n.id]: { ...n, extra: { ...(n.extra as object), views: v } as never } } });

// every shape of the character gets drawings per view (its present drawing = the front, where the art was rigged): from now on an edit made
// on a view slot stays in that view only
export function ensureViews(s: Scene, charId: Id): Scene {
  let out = s;
  for (const p of partsOf(s, charId)) for (const n of shapesOf(out, p)) if (!drawOf(n)) out = putViews(out, n, { 0: n.geom });
  return out;
}
// a part's state in a view: drawn here, inherited (from the neighbours: the in-between), hidden here, or some of each
export type PartState = "drawn" | "inherited" | "hidden" | "mixed" | "none";
export function partState(s: Scene, partId: Id, slot: Slot): PartState {
  const st = new Set<PartState>();
  for (const n of shapesOf(s, partId)) { const v = drawOf(n)?.views; st.add(!v ? "inherited" : !(slot in v) ? "inherited" : v[slot] === null ? "hidden" : "drawn"); }
  return st.size === 0 ? "none" : st.size === 1 ? [...st][0] : "mixed";
}
// how many parts are drawn in each view (the strip on top)
export function viewProgress(s: Scene, charId: Id): Record<number, { drawn: number; total: number }> {
  const ps = partsOf(s, charId), out: Record<number, { drawn: number; total: number }> = {};
  for (const q of SLOTS) out[q] = { drawn: ps.filter((p) => { const st = partState(s, p, q); return st === "drawn" || st === "hidden"; }).length, total: ps.length };
  return out;
}
// the nearest OTHER slot where a shape has a real drawing
function nearestDrawn(v: Views, slot: Slot): Geom | null {
  const order = SLOTS.filter((q) => q !== slot && v[q]).sort((a, b) => Math.abs(a - slot) - Math.abs(b - slot));
  return order.length ? v[order[0]]! : null;
}
// start this view from the nearest drawn view (the same points: turning between them morphs); then edit its points / liquify it
export function startFromNearest(s: Scene, partIds: Id[], slot: Slot): Scene {
  let out = s;
  for (const p of partIds) for (const n of shapesOf(out, p)) { const v = drawOf(n)?.views ?? { 0: n.geom }, g = nearestDrawn(v, slot) ?? geomAt(v, slot) ?? n.geom; out = putViews(out, n, { ...v, [slot]: g }); }
  return out;
}
export function hideIn(s: Scene, partIds: Id[], slot: Slot): Scene {
  let out = s; for (const p of partIds) for (const n of shapesOf(out, p)) out = putViews(out, n, { ...(drawOf(n)?.views ?? { 0: n.geom }), [slot]: null }); return out;
}
// back to the in-between of its neighbours (this view's own drawing removed)
export function clearIn(s: Scene, partIds: Id[], slot: Slot): Scene {
  let out = s;
  for (const p of partIds) for (const n of shapesOf(out, p)) { const v = drawOf(n)?.views; if (!v || !(slot in v)) continue; const nv = { ...v }; delete nv[slot]; if (!Object.keys(nv).length) nv[0] = n.geom; out = putViews(out, n, nv); }
  return out;
}
// does the part morph between two slots (same points in every shape) or swap at the middle?
export function morphsBetween(s: Scene, partId: Id, a: Slot, b: Slot): "morph" | "swap" | "same" {
  let kind: "morph" | "swap" | "same" = "same";
  for (const n of shapesOf(s, partId)) {
    const v = drawOf(n)?.views; if (!v) continue; const g0 = geomAt(v, a), g1 = geomAt(v, b);
    if (!g0 || !g1) { if (g0 !== g1) kind = "swap"; continue; }
    if (g0 === g1) continue;
    const m = morphGeom(g0, g1, 0.5); if (m === g0 || m === g1) return "swap"; kind = "morph";
  }
  return kind;
}
const decomp = (m: Aff) => { const sx = Math.hypot(m[0], m[1]) || 1, rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI, sy = (m[0] * m[3] - m[1] * m[2]) / sx; return { x: m[4], y: m[5], rot, sx, sy }; };
// new strokes (top-level shapes just drawn) go into a part, drawn only in this view (hidden in the others). A part that is one shape
// becomes a group first (same place, same bone). No part given: a NEW part on the bone nearest to the strokes
export function adoptStrokes(s: Scene, charId: Id, partId: Id | null, ids: Id[], slot: Slot): { scene: Scene; part: Id | null } {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || !r || !ids.length) return { scene: s, part: partId };
  let out = s, pid = partId;
  const hiddenElsewhere = (g: Geom): Views => Object.fromEntries(SLOTS.map((q) => [q, q === slot ? g : null])) as Views;
  if (pid && out.nodes[pid]?.kind === "shape") {      // wrap the one-shape part into a group
    const P = out.nodes[pid] as ShapeNode, gid = uid("pg"), kids = (out.nodes[charId] as { children: Id[] }).children, at = kids.indexOf(pid);
    const G: SceneNode = { id: gid, kind: "group", name: P.name, parent: charId, visible: true, locked: false, opacity: 1, depth: P.depth, t: P.t, children: [pid] };
    const nodes = { ...out.nodes, [gid]: G, [pid]: { ...P, parent: gid, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } }, [charId]: { ...out.nodes[charId], children: kids.map((k, i) => (i === at ? gid : k)) } as SceneNode };
    const rr = rigOf(nodes[charId])!, ren = (k: Id) => (k === pid ? gid : k);
    const nr = { ...rr, parts: rr.parts.map((q) => (q.node === pid ? { ...q, node: gid } : q)), order: rr.order ? Object.fromEntries(Object.entries(rr.order).map(([k, l]) => [k, (l ?? []).map(ren)])) : rr.order, shape: rr.shape?.[pid] !== undefined ? { ...rr.shape, [gid]: rr.shape[pid] } : rr.shape };
    nodes[charId] = { ...nodes[charId], extra: { ...(nodes[charId].extra as object), rig: nr } as never };
    out = { ...out, nodes }; pid = gid;
  }
  if (!pid) {      // a new part: a group bound to the nearest bone (where it is now)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const Ci = affInv(worldAff(out, ch, false));
    for (const id of ids) { const n = out.nodes[id] as ShapeNode; const b = geomBox(n.geom), W = affMul(Ci, worldAff(out, n, false)); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1]]) { const px = W[0] * x + W[2] * y + W[4], py = W[1] * x + W[3] * y + W[5]; x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); } }
    const { a } = viewSide(r.view), vr = withPins(viewRig(r), a), bone = autoBindPart(vr, "drawing", (x0 + x1) / 2, (y0 + y1) / 2); if (!bone) return { scene: s, part: partId };
    const gid = uid("pg"), G: SceneNode = { id: gid, kind: "group", name: "Drawing", parent: charId, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [] };
    out = addNodes(out, [G], charId);
    const bm = poseBones(vr, a).get(bone)!, flip = viewSide(r.view).mirror;
    const rr = rigOf(out.nodes[charId])!, bind = affMul(affInv(bm), flip ? [-1, 0, 0, 1, 0, 0] : [1, 0, 0, 1, 0, 0]);
    out = { ...out, nodes: { ...out.nodes, [charId]: { ...out.nodes[charId], extra: { ...(out.nodes[charId].extra as object), rig: { ...rr, parts: [...rr.parts, { node: gid, bone, bind }] } } as never } } };
    out = setRig(out, charId, (q) => q); pid = gid;
  }
  const Gi = affInv(worldAff(out, out.nodes[pid], false)), moved: ShapeNode[] = [];
  for (const id of ids) { const n = out.nodes[id] as ShapeNode | undefined; if (!n || n.kind !== "shape") continue; moved.push({ ...n, t: decomp(affMul(Gi, worldAff(out, n, false))), extra: { ...(n.extra as object), views: hiddenElsewhere(n.geom) } as never }); }
  const gone = new Set(moved.map((m) => m.id));
  out = { ...out, root: out.root.filter((q) => !gone.has(q)), nodes: Object.fromEntries(Object.entries(out.nodes).filter(([k]) => !gone.has(k))) };
  out = addNodes(out, moved, pid);
  return { scene: setRig(out, charId, (q) => q), part: pid };
}
