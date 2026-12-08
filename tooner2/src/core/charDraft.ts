// K2a (TOONER2_FEATURE_PLAN.md "K plan"): the Character Editor's Create step works on a DRAFT: a plain group ("New character",
// extra.draft) holding one group per body part (Head, Body, arm_L ... foot_R: the names bind the parts to the bones later, as an SVG's
// group names do). Strokes drawn while it is open go into the chosen part. Symmetry: shapes left of the axis are shown mirrored on the
// right (live, lighter) into the same part (Body, Head) or the other side's part (arm_L -> arm_R); "Make real" adds them as shapes.
// Next: the draft's parts become a rigged character (modes/character.tsx rigSelection).
import { addNodes, deleteNodes, subtree, uid } from "./doc";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "./geom";
import { mapPaths, parseD, toD } from "./paths";
import type { BNode, Geom, GroupNode, Id, Scene, SceneNode, ShapeNode, Transform } from "./types";

export const DRAFT_PARTS = ["leg_R", "foot_R", "leg_L", "foot_L", "Body", "Head", "arm_L", "arm_R", "hand_R", "hand_L"];      // back to front (as the base character)
export const NEEDED = ["Head", "Body", "arm_L", "arm_R", "hand_L", "hand_R", "leg_L", "leg_R", "foot_L", "foot_R"];
export interface DraftInfo { axis: number; sym: boolean }
export const draftOf = (n: SceneNode | undefined): DraftInfo | null => ((n?.extra as { draft?: DraftInfo } | undefined)?.draft ?? null);
const grp = (name: string, extra?: Record<string, unknown>): GroupNode => ({ id: uid("g"), kind: "group", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [], ...(extra ? { extra } : {}) });
export function newDraft(s: Scene, axis: number, name = "New character"): { scene: Scene; id: Id } {
  const d = grp(name, { draft: { axis, sym: true } as DraftInfo });
  let out = addNodes(s, [d]);
  out = addNodes(out, DRAFT_PARTS.map((p) => grp(p)), d.id);
  return { scene: out, id: d.id };
}
export const draftParts = (s: Scene, id: Id): Id[] => { const n = s.nodes[id]; return n && n.kind === "group" ? n.children.filter((c) => s.nodes[c]?.kind === "group") : []; };
export const setDraft = (s: Scene, id: Id, f: (d: DraftInfo) => DraftInfo): Scene => { const n = s.nodes[id], d = draftOf(n); return d ? { ...s, nodes: { ...s.nodes, [id]: { ...n, extra: { ...n.extra, draft: f(d) } } } } : s; };
// which needed parts have art (case-insensitive names)
export function partStatus(s: Scene, id: Id): { name: string; id: Id | null; shapes: number }[] {
  const kids = draftParts(s, id).map((c) => s.nodes[c]);
  return NEEDED.map((nm) => { const g = kids.find((k) => k.name.toLowerCase() === nm.toLowerCase()); return { name: nm, id: g?.id ?? null, shapes: g ? subtree(s, g.id, []).filter((q) => s.nodes[q]?.kind === "shape").length : 0 }; });
}

// ---- moving shapes into a part (the same place on the page) ----
const tOfAff = (m: Aff): Transform => { const sx = Math.hypot(m[0], m[1]) || 1e-9; return { x: m[4], y: m[5], rot: (Math.atan2(m[1], m[0]) * 180) / Math.PI, sx, sy: (m[0] * m[3] - m[1] * m[2]) / sx }; };
export function moveInto(s: Scene, ids: Id[], parent: Id, index?: number): Scene {
  const P = s.nodes[parent]; if (!P || P.kind !== "group") return s;
  const Pi = affInv(worldAff(s, P, false)); let out = s;
  const keep = ids.filter((id) => s.nodes[id] && id !== parent && !subtree(s, id, []).includes(parent));
  const local = new Map(keep.map((id) => [id, tOfAff(affMul(Pi, worldAff(s, s.nodes[id], false)))]));
  out = { ...out, root: out.root.filter((r) => !keep.includes(r)), nodes: { ...out.nodes } };
  for (const id of keep) { const n = out.nodes[id]; if (n.parent && out.nodes[n.parent]?.kind === "group") { const g = out.nodes[n.parent] as GroupNode; out.nodes[n.parent] = { ...g, children: g.children.filter((c) => c !== id) }; } }
  return addNodes(out, keep.map((id) => ({ ...out.nodes[id], t: { ...local.get(id)!, k: out.nodes[id].t.k } })), parent, index === undefined ? undefined : Math.min(index, ((out.nodes[parent] as GroupNode).children.length)));
}

// ---- symmetry ----
const otherSide = (name: string): string | null => { const m = /^(.*?)([_\- ]?)(l|r|left|right)$/i.exec(name); if (!m || !m[2] && m[3].length === 1) return null; const sd = m[3], to = /^l(eft)?$/i.test(sd) ? (sd.length > 1 ? "right" : "r") : sd.length > 1 ? "left" : "l"; const cased = sd[0] === sd[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to; return m[1] + m[2] + cased; };
const flipGeom = (g: Geom): Geom => {
  if (g.type === "bezier") return { ...g, nodes: g.nodes.map((q: BNode) => ({ ...q, x: -q.x, ix: -q.ix, ox: -q.ox })) };
  if (g.type === "path") return { ...g, d: toD(mapPaths(parseD(g.d), (x, y) => [-x, y])) };
  return g;      // rect, ellipse, polygon, star: the same flipped
};
const mirrored = (s: Scene, n: ShapeNode, axis: number, target: Id, op: number, id: Id): ShapeNode => {      // reflected about x = axis: world = R * W * Fx with the shape's own x flipped (so no negative scale)
  const R: Aff = [-1, 0, 0, 1, 2 * axis, 0], Fx: Aff = [-1, 0, 0, 1, 0, 0], M = affMul(affMul(R, worldAff(s, n, false)), Fx), Pi = affInv(worldAff(s, s.nodes[target], false));
  if ((n.extra as { paint?: unknown } | undefined)?.paint) return { ...n, id, parent: target, opacity: n.opacity * op, t: { ...tOfAff(affMul(Pi, affMul(R, worldAff(s, n, false)))), k: n.t.k }, extra: { ...n.extra, mirrorOf: n.id } };      // BR3 Paint layer: reflected by its transform (its picture can't flip with the geometry)
  return { ...n, id, parent: target, geom: flipGeom(n.geom), opacity: n.opacity * op, t: { ...tOfAff(affMul(Pi, M)), k: n.t.k ? -n.t.k : n.t.k }, extra: { ...n.extra, mirrorOf: n.id } };
};
// the shapes to mirror: left of the axis (their box centre more than 1 % of the draft's width left), not mirrors, no mirror made yet
export function mirrorPlan(s: Scene, id: Id): { src: ShapeNode; target: Id | null; targetName: string }[] {
  const d = draftOf(s.nodes[id]); if (!d) return [];
  const all = subtree(s, id, []).map((q) => s.nodes[q]).filter((q): q is ShapeNode => q?.kind === "shape");
  const done = new Set(all.map((q) => (q.extra as { mirrorOf?: Id } | undefined)?.mirrorOf).filter(Boolean) as Id[]);
  let x0 = Infinity, x1 = -Infinity; const cx = new Map<Id, number>();
  for (const q of all) { const b = geomBox(q.geom), W = worldAff(s, q, false), xs = [affApply(W, b.x0, b.y0)[0], affApply(W, b.x1, b.y1)[0], affApply(W, b.x0, b.y1)[0], affApply(W, b.x1, b.y0)[0]]; const a = Math.min(...xs), c = Math.max(...xs); x0 = Math.min(x0, a); x1 = Math.max(x1, c); cx.set(q.id, (a + c) / 2); }
  const eps = Math.max(1, (x1 - x0) * 0.01), parts = draftParts(s, id);
  const partOfShape = (q: Id): Id | null => { for (let n = s.nodes[q]; n && n.parent; n = s.nodes[n.parent]) if (parts.includes(n.parent)) return n.parent; return null; };
  const out: { src: ShapeNode; target: Id | null; targetName: string }[] = [];
  for (const q of all) {
    if ((q.extra as { mirrorOf?: Id } | undefined)?.mirrorOf || done.has(q.id) || !(cx.get(q.id)! < d.axis - eps)) continue;
    const p = partOfShape(q.id); if (!p) continue;
    const nm = s.nodes[p].name, on = otherSide(nm), tg = on ? parts.find((c) => s.nodes[c].name.toLowerCase() === on.toLowerCase()) ?? null : p;
    out.push({ src: q, target: tg, targetName: on ?? nm });
  }
  return out;
}
// display only: the live mirror (lighter), nothing changes in the scene
export function withMirror(s: Scene, id: Id, op = 0.5): Scene {
  const d = draftOf(s.nodes[id]); if (!d?.sym) return s;
  let out = s;
  for (const m of mirrorPlan(s, id)) if (m.target) out = addNodes(out, [mirrored(s, m.src, d.axis, m.target, op, "mir:" + m.src.id)], m.target);
  return out;
}
// the mirror made real (parts for the other side are made when missing)
export function makeMirrorReal(s: Scene, id: Id): Scene {
  const d = draftOf(s.nodes[id]); if (!d) return s; let out = s;
  for (const m of mirrorPlan(s, id)) {
    let tg = m.target ?? draftParts(out, id).find((c) => out.nodes[c].name.toLowerCase() === m.targetName.toLowerCase()) ?? null;
    if (!tg) { const g = grp(m.targetName); out = addNodes(out, [g], id); tg = g.id; }
    out = addNodes(out, [mirrored(out, m.src, d.axis, tg, 1, uid("s"))], tg);
  }
  return out;
}
// the draft -> loose part groups at the top (the mirror made real when on, empty parts dropped): ready for rigSelection
export function draftToParts(s: Scene, id: Id): { scene: Scene; parts: Id[] } {
  const d = draftOf(s.nodes[id]); if (!d) return { scene: s, parts: [] };
  let out = d.sym ? makeMirrorReal(s, id) : s;
  const parts = draftParts(out, id), empty = parts.filter((p) => !subtree(out, p, []).some((q) => out.nodes[q]?.kind === "shape")), keep = parts.filter((p) => !empty.includes(p));
  out = deleteNodes(out, empty);
  const at = out.root.indexOf(id), nodes = { ...out.nodes };
  for (const p of keep) { const n = nodes[p]; nodes[p] = { ...n, parent: null, t: { ...tOfAff(worldAff(out, n, false)), k: n.t.k } }; }      // the same place on the page, now at the top
  out = { ...out, nodes: { ...nodes, [id]: { ...(nodes[id] as GroupNode), children: [] } }, root: [...out.root.slice(0, at), ...keep, ...out.root.slice(at + 1)] };
  delete out.nodes[id];
  return { scene: out, parts: keep };
}
// strokes the tools made at the top level (not in the draft) -> into the chosen part
export const freshShapes = (s: Scene, known: Set<Id>) => s.root.filter((id) => !known.has(id) && s.nodes[id]?.kind === "shape");
