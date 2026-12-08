// Character views studio (owner 2026-12-02): draw a character's views. Every shape of a character keeps a drawing per view slot (front,
// 3/4, side, 3/4 back, back - ShapeDraw.views); between two slots a shape MORPHS when both drawings have the same points (start a view
// from its neighbour: same points), else it swaps half way. These helpers work per PART (a direct child of the character: a shape or a
// group of shapes) and per slot: the state, start from the nearest drawn view, hide, back to inherited, new strokes into a part, thumbnails
// and the SVG view sheet.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, subtree, uid } from "./doc";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "./geom";
import { geomToPaths, mapPaths, toD } from "./paths";
import { isSpriteSlot } from "./sprites";
import { mapPaintPts } from "./paintPts";
import { SLOTS, autoBindPart, autoTurned, drawOf, frontOnly, geomAt, morphGeom, poseBones, rigOf, setRig, viewRig, viewSide, withPins, type Slot, type ViewClip, type Views } from "./rig";

export const shapesOf = (s: Scene, partId: Id): ShapeNode[] => subtree(s, partId, []).map((q) => s.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape" && !isSpriteSlot(q));      // (not a sprite's shapes: the rig draws those)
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
// A shape drawn only from the front that the auto turn shows turned (S1: feet / hands / head / body) starts from what you see: the turned
// drawing (the far-side details stay hidden) - s must be posed in that view (the document is).
export function startFromNearest(s: Scene, partIds: Id[], slot: Slot): Scene {
  let out = s;
  for (const p of partIds) for (const n of shapesOf(out, p)) {
    const d = drawOf(n), v = d?.views ?? { 0: n.geom }, turned = slot !== 0 && frontOnly(d);
    const g = turned && autoTurned(n.geom) ? n.geom : turned && !n.visible ? null : nearestDrawn(v, slot) ?? geomAt(v, slot) ?? n.geom;
    out = putViews(out, n, { ...v, [slot]: g });
  }
  return out;
}
// Reshape (Views studio ✥ FFD): the shapes bent through a lattice field laid over a box in WORLD space (as they are drawn in this view);
// the new outlines go into the view the character shows (the rig keeps an edit on its view slot). F(u, v) = the move in box units.
// owner 2026-12-08 "FFD on a box": a rectangle has only 4 corners, so each edge is cut into pieces first - the lattice bends it smoothly
export const RESHAPE_SUBDIV = 8;
export function reshapeShapes(s: Scene, ids: Id[], B: { x0: number; y0: number; x1: number; y1: number }, F: (u: number, v: number) => [number, number], paint = false): Scene {      // paint = the fill's points bend too (gradients / freeform follow the shape)
  const nodes = { ...s.nodes }, w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1; let hit = false;
  for (const id of ids) {
    const n = s.nodes[id]; if (!n || n.kind !== "shape") continue;
    const W = worldAff(s, n), Wi = affInv(W);
    const f = (x: number, y: number): [number, number] => { const [X, Y] = affApply(W, x, y), d = F((X - B.x0) / w, (Y - B.y0) / h); return affApply(Wi, X + d[0] * w, Y + d[1] * h); };
    const ev = n.geom.type === "path" && n.geom.evenodd;
    nodes[id] = { ...n, geom: { type: "path", d: toD(mapPaths(geomToPaths(n.geom), f, RESHAPE_SUBDIV)), ...(ev ? { evenodd: true } : {}) }, ...(paint ? { fill: mapPaintPts(n.fill, f) } : {}) }; hit = true;
  }
  return hit ? { ...s, nodes } : s;
}
// the world box of some shapes as drawn now
export function shapesBox(s: Scene, ids: Id[]): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) { const n = s.nodes[id]; if (!n || n.kind !== "shape" || !n.visible) continue; const b = geomBox(n.geom), W = worldAff(s, n);
    for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(W, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } }
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}
// Clip in a view (Views studio ✂): ids (parts or shapes of the character) show only inside `by` (out = only outside it: an arm cut where the
// body covers it) in these view slots; by null = no clip there
export function setClip(s: Scene, charId: Id, ids: Id[], slots: readonly Slot[], by: Id | null, out = false): Scene {
  return setRig(s, charId, (r) => {
    const clip: NonNullable<typeof r.clip> = { ...(r.clip ?? {}) };
    for (const q of slots) { const m: Record<Id, ViewClip> = { ...(clip[q] ?? {}) }; for (const id of ids) { if (by && by !== id) m[id] = { by, ...(out ? { out: true } : {}) }; else delete m[id]; } if (Object.keys(m).length) clip[q] = m; else delete clip[q]; }
    return { ...r, clip };      // kept (even empty) so the rig clears the masks it set
  });
}
export const clipOf = (s: Scene, charId: Id, id: Id, slot: Slot): ViewClip | null => rigOf(s.nodes[charId])?.clip?.[slot]?.[id] ?? null;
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
// a one-shape part wrapped into a group (same place, same bone, keys / order / shape set moved to the group)
export function partGroup(s: Scene, charId: Id, pid: Id): { scene: Scene; part: Id } {
  const out = s; if (out.nodes[pid]?.kind !== "shape") return { scene: s, part: pid };
    const P = out.nodes[pid] as ShapeNode, gid = uid("pg"), kids = (out.nodes[charId] as { children: Id[] }).children, at = kids.indexOf(pid);
    const G: SceneNode = { id: gid, kind: "group", name: P.name, parent: charId, visible: true, locked: false, opacity: 1, depth: P.depth, t: P.t, children: [pid] };
    const nodes = { ...out.nodes, [gid]: G, [pid]: { ...P, parent: gid, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } }, [charId]: { ...out.nodes[charId], children: kids.map((k, i) => (i === at ? gid : k)) } as SceneNode };
    const rr = rigOf(nodes[charId])!, ren = (k: Id) => (k === pid ? gid : k);
    const nr = { ...rr, parts: rr.parts.map((q) => (q.node === pid ? { ...q, node: gid } : q)), order: rr.order ? Object.fromEntries(Object.entries(rr.order).map(([k, l]) => [k, (l ?? []).map(ren)])) : rr.order, shape: rr.shape?.[pid] !== undefined ? { ...rr.shape, [gid]: rr.shape[pid] } : rr.shape };
    nodes[charId] = { ...nodes[charId], extra: { ...(nodes[charId].extra as object), rig: nr } as never };
    return { scene: { ...out, nodes }, part: gid };
}
export function adoptStrokes(s: Scene, charId: Id, partId: Id | null, ids: Id[], slot: Slot): { scene: Scene; part: Id | null } {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || !r || !ids.length) return { scene: s, part: partId };
  let out = s, pid = partId;
  const hiddenElsewhere = (g: Geom): Views => Object.fromEntries(SLOTS.map((q) => [q, q === slot ? g : null])) as Views;
  if (pid && out.nodes[pid]?.kind === "shape") { const w = partGroup(out, charId, pid); out = w.scene; pid = w.part; }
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

// ---- K3: copy a view, paste it into another (the parts' drawings as they show in that view: their own, or the in-between) ----
export type ViewCopy = { slot: Slot; shapes: Record<Id, Geom | null> };
export function copyView(s: Scene, partIds: Id[], slot: Slot, shown?: Slot): ViewCopy {
  const out: Record<Id, Geom | null> = {};
  for (const p of partIds) for (const n of shapesOf(s, p)) { const v = drawOf(n)?.views ?? { 0: n.geom }; out[n.id] = slot in v ? v[slot]! : slot === shown ? n.geom : geomAt(v, slot) ?? n.geom; }
  return { slot, shapes: out };
}
// the copied drawings into view `slot` (only these parts' shapes when given); returns how many shapes took it
export function pasteView(s: Scene, c: ViewCopy, slot: Slot, partIds?: Id[]): { scene: Scene; n: number } {
  let out = s, k = 0; const only = partIds ? new Set(partIds.flatMap((p) => shapesOf(s, p).map((q) => q.id))) : null;
  for (const [id, g] of Object.entries(c.shapes)) { const n = out.nodes[id]; if (!n || n.kind !== "shape" || (only && !only.has(id))) continue; const v = drawOf(n)?.views ?? { 0: n.geom }; out = putViews(out, n, { ...v, [slot]: g }); k++; }
  return { scene: out, n: k };
}
// ---- K3: a reference picture per view (behind the character while its views are drawn; kept with the character) ----
export interface ViewRef { tex: Id; x: number; y: number; w: number; h: number; op: number }      // the picture's box on the page
export const viewRefsOf = (s: Scene, charId: Id): Partial<Record<Slot, ViewRef>> => ((s.nodes[charId]?.extra as { viewRefs?: Partial<Record<Slot, ViewRef>> } | undefined)?.viewRefs ?? {});
export function setViewRef(s: Scene, charId: Id, slot: Slot, r: ViewRef | null): Scene {
  const n = s.nodes[charId]; if (!n) return s; const refs = { ...viewRefsOf(s, charId) }; if (r) refs[slot] = r; else delete refs[slot];
  return { ...s, nodes: { ...s.nodes, [charId]: { ...n, extra: { ...n.extra, viewRefs: refs } } } };
}
// the picture as a shape (display only): a rectangle filled with the picture, one tile exactly
export function refNode(r: ViewRef, id = "viewref"): ShapeNode {
  return { id, kind: "shape", name: "Reference", parent: null, visible: true, locked: true, opacity: r.op, depth: 1, t: { x: r.x + r.w / 2, y: r.y + r.h / 2, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: r.w, h: r.h },
    fill: { type: "texture", tex: r.tex, scale: r.w, angle: 0, ox: -r.w / 2, oy: -r.h / 2, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null };
}
