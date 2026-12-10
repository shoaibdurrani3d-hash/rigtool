// Parent / child links (owner 2026-12-10: "object child parent options so I can easily connect the bone animated objects or image to some
// object or image that has no bones but some manual animation to move from one point to another" - Cartoon Animator's Link). The child
// follows the parent's moves (position / rotation / scale keys) from where it is now; its own bones, springs and keys keep working.
// How: the parent and its linked children sit in a link group ("🔗 <parent>") that carries the parent's transform and its keys; a child
// keeps its world place at the frame it was linked (its transform made relative to the parent, or - when it has keys of its own - an
// offset holder round it, so its animation is untouched). Clicking the parent selects the link group (moving it moves them all);
// clicking a child selects the child alone (doc.clickTarget).
import type { GroupNode, Id, Scene, SceneNode } from "./types";
import { affInv, affMul, type Aff } from "./geom";
import { uid } from "./doc";
import { worldAt } from "./freeBones";

const ID: SceneNode["t"] = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
const tOfAff = (m: Aff) => { const sx = Math.hypot(m[0], m[1]) || 1e-9; return { x: m[4], y: m[5], rot: (Math.atan2(m[1], m[0]) * 180) / Math.PI, sx, sy: (m[0] * m[3] - m[1] * m[2]) / sx }; };
export const isLinkHolder = (n: SceneNode | undefined) => n?.kind === "group" && !!(n.extra as { linkOff?: boolean } | undefined)?.linkOff;
export const isLinkWrap = (n: SceneNode | undefined): n is GroupNode => n?.kind === "group" && !!(n.extra as { link?: string } | undefined)?.link;
export const linkParentOf = (n: GroupNode): Id => (n.extra as { link: string }).link;
const isOffset = (n: SceneNode | undefined) => n?.kind === "group" && !!(n.extra as { linkOff?: boolean } | undefined)?.linkOff;
const tTracks = (s: Scene, id: Id) => Object.keys(s.anim?.tracks[id] ?? {}).filter((k) => k.startsWith("t.") && s.anim!.tracks[id][k].length);
const listOf = (s: Scene, par: Id | null) => (par ? (s.nodes[par] as GroupNode).children : s.root);
function setList(s: Scene, par: Id | null, list: Id[], nodes: Record<Id, SceneNode>): Scene { if (par) { nodes[par] = { ...(nodes[par] as GroupNode), children: list }; return { ...s, nodes }; } return { ...s, nodes, root: list }; }
const inside = (s: Scene, id: Id, anc: Id) => { for (let n = s.nodes[id]; n; n = n.parent ? s.nodes[n.parent] : undefined!) if (n.id === anc) return true; return false; };

// what a node is in a link: the link group holding it (and whether it is the parent or a child), the children of a link group
export function linkInfo(s: Scene, id: Id): { wrap: GroupNode; parent: Id; children: Id[]; role: "parent" | "child" | "group" } | null {
  const n = s.nodes[id]; if (!n) return null;
  const wrapOf = (w: GroupNode) => { const par = linkParentOf(w); return { wrap: w, parent: par, children: w.children.filter((c) => c !== par).map((c) => (isOffset(s.nodes[c]) ? (s.nodes[c] as GroupNode).children[0] : c)).filter(Boolean) }; };
  if (isLinkWrap(n)) return { ...wrapOf(n), role: "group" };
  let p = n.parent ? s.nodes[n.parent] : undefined; if (isOffset(p)) p = p!.parent ? s.nodes[p!.parent] : undefined;
  if (isLinkWrap(p)) { const w = wrapOf(p); return { ...w, role: w.parent === id ? "parent" : "child" }; }
  return null;
}
// link child -> parent at frame f (the child stays where it is now)
export function linkTo(s: Scene, child: Id, parent: Id, f: number): Scene | null {
  if (child === parent || !s.nodes[child] || !s.nodes[parent] || inside(s, parent, child) || inside(s, child, parent)) return null;
  const li = linkInfo(s, child); let out = li && li.role === "child" ? unlink(s, child, f) : s;      // linked elsewhere: unlinked first
  const P = out.nodes[parent]; let W: GroupNode; const nodes = { ...out.nodes };
  const pw = P.parent ? out.nodes[P.parent] : undefined;
  if (isLinkWrap(pw) && linkParentOf(pw) === parent) W = pw;
  else {      // a new link group in the parent's place, carrying the parent's transform and its motion keys
    const wid = uid("g"); W = { id: wid, kind: "group", name: "🔗 " + P.name, parent: P.parent, visible: true, locked: false, opacity: 1, depth: P.depth, t: { ...P.t }, children: [parent], extra: { link: parent } } as GroupNode;
    const list = [...listOf(out, P.parent)]; list[list.indexOf(parent)] = wid; nodes[wid] = W; nodes[parent] = { ...P, parent: wid, t: { ...ID } }; out = setList(out, P.parent, list, nodes);
    const tr = out.anim?.tracks[parent]; if (tr) { const keep: typeof tr = {}, move: typeof tr = {}; for (const k in tr) (k.startsWith("t.") ? move : keep)[k] = tr[k]; out = { ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [parent]: keep, [wid]: { ...(out.anim!.tracks[wid] ?? {}), ...move } } } }; }
  }
  // the child: out of where it was, into the link group, the same place on the page at frame f
  const C = out.nodes[child], cw = worldAt(out, child, f), Ww = worldAt(out, W.id, f), keyed = tTracks(out, child).length > 0, n2 = { ...out.nodes };
  const oldPar = C.parent; out = setList(out, oldPar, listOf(out, oldPar).filter((q) => q !== child), n2);
  const op = oldPar ? n2[oldPar] : undefined; if (op && isOffset(op) && !(op as GroupNode).children.length && !isLinkWrap(op.parent ? n2[op.parent] : undefined)) { out = setList(out, op.parent, listOf(out, op.parent).filter((q) => q !== op.id), n2); delete n2[op.id]; }      // the holder it was left in after an unlink
  const wl = [...(out.nodes[W.id] as GroupNode).children];      // the child drawn above its parent
  if (!keyed) { n2[child] = { ...C, parent: W.id, t: { ...C.t, ...tOfAff(affMul(affInv(Ww), cw)) } }; wl.push(child); }
  else {      // its own keys: an offset holder keeps them as they are (they stay relative to where it was)
    const oid = uid("g"), P0 = oldPar ? worldAt(out, oldPar, f) : ([1, 0, 0, 1, 0, 0] as Aff);
    n2[oid] = { id: oid, kind: "group", name: "↳ " + C.name, parent: W.id, visible: true, locked: false, opacity: 1, depth: C.depth, t: tOfAff(affMul(affInv(Ww), P0)), children: [child], extra: { linkOff: true } } as GroupNode;
    n2[child] = { ...C, parent: oid }; wl.push(oid);
  }
  return setList(out, W.id, wl, n2);
}
// unlink: the child back beside the link group, where it is now (frame f); a link group left with only its parent goes away
export function unlink(s: Scene, child: Id, f: number): Scene {
  const li = linkInfo(s, child); if (!li || li.role !== "child") return s;
  const W = li.wrap, C = s.nodes[child], holder = isOffset(s.nodes[C.parent!]) ? s.nodes[C.parent!] as GroupNode : null, mov = holder ? holder.id : child;
  const into = W.parent, Pi = into ? affInv(worldAt(s, into, f)) : ([1, 0, 0, 1, 0, 0] as Aff), nodes = { ...s.nodes };
  let out = setList(s, W.id, W.children.filter((q) => q !== mov), nodes);
  if (holder && !tTracks(s, child).length) { nodes[child] = { ...C, parent: into, t: { ...C.t, ...tOfAff(affMul(Pi, worldAt(s, child, f))) } }; delete nodes[holder.id]; }
  else if (holder) nodes[holder.id] = { ...holder, parent: into, t: tOfAff(affMul(Pi, worldAt(s, holder.id, f))) };
  else nodes[child] = { ...C, parent: into, t: { ...C.t, ...tOfAff(affMul(Pi, worldAt(s, child, f))) } };
  const id = holder && tTracks(s, child).length ? holder.id : child, list = [...listOf(out, into)]; list.splice(list.indexOf(W.id) + 1, 0, id); out = setList(out, into, list, nodes);
  // the link group with only its parent left: the parent takes its transform and keys back
  const W2 = out.nodes[W.id] as GroupNode, P = out.nodes[li.parent];
  const plain = (t: SceneNode["t"]) => Math.abs(t.x) < 1e-6 && Math.abs(t.y) < 1e-6 && Math.abs(t.rot) < 1e-6 && Math.abs(t.sx - 1) < 1e-6 && Math.abs(t.sy - 1) < 1e-6;
  if (W2.children.length === 1 && P && plain(P.t) && !tTracks(out, P.id).length) {
    const n3 = { ...out.nodes }, l2 = [...listOf(out, into)]; l2[l2.indexOf(W.id)] = P.id; n3[P.id] = { ...P, parent: into, t: { ...W2.t } }; delete n3[W.id];
    out = setList(out, into, l2, n3); const tr = out.anim?.tracks[W.id];
    if (out.anim) { const tracks = { ...out.anim.tracks }; if (tr) tracks[P.id] = { ...(tracks[P.id] ?? {}), ...tr }; delete tracks[W.id]; out = { ...out, anim: { ...out.anim, tracks } }; }
  }
  return out;
}
// the objects a node may link to: every top-level object except itself (a link group = its parent)
export function linkTargets(s: Scene, child: Id): { id: Id; name: string }[] {
  return s.root.map((r) => s.nodes[r]).filter(Boolean).map((n) => (isLinkWrap(n) ? s.nodes[linkParentOf(n)] : n)).filter((n): n is SceneNode => !!n && n.id !== child && !inside(s, n.id, child) && !inside(s, child, n.id) && !(n.extra as { null?: boolean } | undefined)?.null).map((n) => ({ id: n.id, name: n.name }));
}
