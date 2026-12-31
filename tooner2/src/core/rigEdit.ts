// Phase 0.5 (owner 2026-12-20 "edit anything at any time"): edits made on a rigged character's PARTS are kept on the rig, so the rig never
// writes over them. The rig works a part's matrix out from its bone every frame (core/rig.ts applyRigs) - a part moved / turned / sized
// by hand (G / R / S, the Select tool, the Properties fields) used to snap back on the next frame. Now:
//   * part transform: the change, as a matrix in the part's own space, goes into its rig part (RigPart.adj); applyRigs multiplies it in
//     last, so the part keeps the change relative to its bone in every pose, frame and view (and undo / save carry it - it is rig data);
//   * part order: a new order of a character's parts goes into the rig's per-view order (every view, the moved parts placed after the same
//     neighbours), so the view orders do not put it back;
//   * a sprite / bone hand (its slot shapes are drawn again every frame): a recolour / outline edit / delete of a slot shape goes into the
//     part's extra.sprEd (core/sprites.ts), a shape drawn into the hand is marked sprKeep (stays over the drawn hand).
// Only edits that leave the character node itself alone are folded (a tool that rebinds parts changes the rig in the same step).
import type { Id, Scene, SceneNode } from "./types";
import { affInv, affMul, affOf, type Aff } from "./geom";
import { foldDrawings, partDelta, partMode } from "./partOps";
import { applyRigs, rigOf, setRig, type Rig } from "./rig";
import { isSpriteSlot, slotItem, numsOfD, type SprEd } from "./sprites";
import type { Geom } from "./types";

const E = 1e-6;
const tDiff = (a: SceneNode["t"], b: SceneNode["t"]) => Math.abs(a.x - b.x) > 1e-4 || Math.abs(a.y - b.y) > 1e-4 || Math.abs(a.rot - b.rot) > 1e-4 || Math.abs(a.sx - b.sx) > E || Math.abs(a.sy - b.sy) > E || Math.abs((a.k ?? 0) - (b.k ?? 0)) > E;
// place `moved` ids in list `l` after the same neighbours they have in `want`
function reorderLike(l: Id[], want: Id[], moved: Set<Id>): Id[] {
  const out = l.filter((q) => !moved.has(q));
  for (let i = 0; i < want.length; i++) { const q = want[i]; if (!moved.has(q)) continue; let j = i - 1; while (j >= 0 && !out.includes(want[j])) j--; const at = j < 0 ? 0 : out.indexOf(want[j]) + 1; out.splice(at, 0, q); }
  for (const q of l) if (moved.has(q) && !out.includes(q)) out.push(q);
  return out;
}
// what a part moved by hand changes on the rig (Animate)
const MOVES = ["pa", "pt", "bs", "ls", "mv", "pose", "fw", "root", "flip"] as const;
// the same rig except for the parts' hand adjustments (a drag's previews: each is built from the start of the drag)
function sameRigBut(a: Rig | null | undefined, b: Rig | null | undefined): boolean {
  if (a === b) return true; if (!a || !b) return false;
  const ka = Object.keys(a).filter((k) => !MOVES.includes(k as never)), kb = Object.keys(b).filter((k) => !MOVES.includes(k as never)); if (ka.length !== kb.length) return false;
  for (const k of ka) { if (k === "parts") continue; if ((a as unknown as Record<string, unknown>)[k] !== (b as unknown as Record<string, unknown>)[k]) return false; }
  return a.parts.length === b.parts.length && a.parts.every((p, i) => { const q = b.parts[i]; return p === q || (p.node === q.node && p.bone === q.bone && p.bind === q.bind && p.skin === q.skin && p.fit === q.fit); });
}
// (the same parts; their order may differ: a pose can put an arm behind the body, and a drag's previews are each built from its start)
const sameKids = (a: Id[], b: Id[]) => a === b || (a.length === b.length && (() => { const S = new Set(a); return b.every((q) => S.has(q)); })());
const sameNodeBut = (a: SceneNode | undefined, b: SceneNode | undefined) => !!a && !!b && (a === b || (a.kind === "group" && b.kind === "group" && sameKids(a.children, b.children) && sameRigBut(rigOf(a), rigOf(b))));
// animate = Animate (keys): a part move goes into its keyable values (rig.pa -> keys at the playhead) instead of the base (adj)
export function foldRigEdits(prev: Scene, next: Scene, animate = false): Scene {
  if (prev === next) return next;
  let out = next;
  for (const id in next.nodes) {
    const ch = next.nodes[id], r = rigOf(ch); if (!r || ch.kind !== "group" || !sameNodeBut(prev.nodes[id], ch)) continue;      // the rig itself untouched (part adjustments aside)
    let evaluated: Scene | null = null;
    // 1) parts moved / turned / sized by hand
    // (a part is edited when its matrix is not where the rig puts it - compared with the rig's own placing, not with the last preview: a drag
    // rebuilds every preview from its start, so the last preview can hold the very same values)
    const cand: { i: number; node: Id }[] = [];
    r.parts.forEach((p, i) => { const a = next.nodes[p.node], b = prev.nodes[p.node]; if (a && b && a !== b && a.parent === id) cand.push({ i, node: p.node }); });
    let edits: { i: number; node: Id }[] = [];
    if (cand.length) {
      evaluated = applyRigs({ ...next, nodes: { ...next.nodes, ...Object.fromEntries(cand.map((q) => [q.node, prev.nodes[q.node]])) } });      // where the rig puts them without the edit
      edits = cand.filter((q) => { const ev = evaluated!.nodes[q.node]; return !!ev && tDiff(next.nodes[q.node].t, ev.t); });
    }
    if (edits.length && evaluated) {
      let rr: Rig = r; const parts = r.parts.slice();
      if (animate && partMode.whole && edits.length > 1) { const up = new Map(r.bones.map((b) => [b.id, b.parent])), on = new Set(edits.map((q) => parts[q.i].bone)), hangs = (b: string) => { for (let p = up.get(b), k = 0; p && k < 99; p = up.get(p), k++) if (on.has(p)) return true; return false; }; edits = edits.filter((q) => !hangs(parts[q.i].bone)); }      // (an arm and its hand picked together: the hand comes along with the arm)
      for (const q of edits) { const ev = evaluated.nodes[q.node], want = next.nodes[q.node]; if (!ev) continue; const p = parts[q.i];
        if (animate) { rr = partDelta(next, id, rr, q.node, affOf(ev.t), affOf(want.t)); continue; }      // keys at the playhead (core/partOps.ts): round the joint, with or without what hangs on it
        const D = affMul(affInv(affOf(ev.t)), affOf(want.t)); parts[q.i] = { ...p, adj: p.adj ? affMul(p.adj, D) : D }; }
      out = setRig(out, id, (q) => (animate ? { ...q, ...Object.fromEntries(MOVES.map((k) => [k, rr[k]])) } : { ...q, parts }));
    }
  }
  // 2) a new order of the character's parts (the character node changes: its children list - only the order)
  for (const id in next.nodes) {
    const ch = next.nodes[id], p0 = prev.nodes[id], r = rigOf(ch); if (!r || !p0 || ch === p0 || ch.kind !== "group" || p0.kind !== "group") continue;
    const r0 = rigOf(p0); if (r0 !== r) continue;      // the rig object itself unchanged: a plain children re-order
    const a = ch.children, b = p0.children; if (a.length !== b.length || a.every((q, i) => q === b[i]) || !a.every((q) => b.includes(q))) continue;
    const moved = new Set(a.filter((q, i) => { const before = a.slice(0, i), was = b.slice(0, b.indexOf(q)); return before.length !== was.length || before.some((x) => !was.includes(x)); }));
    if (!moved.size || !r.order) continue;
    const order: Rig["order"] = {}; for (const [k, l] of Object.entries(r.order)) if (l) (order as Record<string, Id[]>)[k] = reorderLike(l, a, moved);
    out = setRig(out, id, (rr) => ({ ...rr, order }));
  }
  out = foldDrawings(prev, out);      // (a list drawing: into that drawing)
  // 3) bone hand slot shapes edited, deleted, or a shape added to such a hand
  const dOf = (g: Geom) => (g.type === "path" ? g.d : null);
  // Phase 0.7: only while the character itself did not move - a turn, the Turntable preview, a pose drag or playback redraws the hand
  // every frame, which is NOT an edit (owner 2026-12-20: the hands blew up after a turntable - every frame's redraw was added up)
  const ownerRig = (sc: Scene, id: Id) => { for (let n: SceneNode | undefined = sc.nodes[id], k = 0; n && k < 999; n = n.parent ? sc.nodes[n.parent] : undefined, k++) { const r = rigOf(n); if (r) return r; } return undefined; };
  for (const pid in prev.nodes) {
    const pp = prev.nodes[pid]; if (pp.kind !== "group") continue;
    const slots = pp.children.filter((q) => isSpriteSlot(prev.nodes[q]) && !slotItem(prev.nodes[q])); if (!slots.length) continue;
    const r0 = ownerRig(prev, pid), r1 = ownerRig(next, pid); if (r0 !== r1) continue;      // the character changed (turned / posed): the hand was redrawn, not edited
    const pn = out.nodes[pid]; if (!pn || pn.kind !== "group") continue;
    const ed: Record<number, SprEd> = { ...((pn.extra as { sprEd?: Record<number, SprEd> } | undefined)?.sprEd ?? {}) }; let ch = false;
    for (const sid of slots) {
      const b = prev.nodes[sid] as SceneNode & { kind: "shape" }, a = out.nodes[sid] as (SceneNode & { kind: "shape" }) | undefined, k = (b.extra as { sprSlot: number }).sprSlot;
      if (!b.visible) continue;
      if (!a) { ed[k] = { ...ed[k], del: 1 }; ch = true; continue; }
      if (a === b || a.kind !== "shape") continue;
      const e: SprEd = { ...ed[k] };
      if (JSON.stringify(a.fill) !== JSON.stringify(b.fill)) e.fill = a.fill;
      if (JSON.stringify(a.stroke) !== JSON.stringify(b.stroke)) e.stroke = a.stroke;
      const da = dOf(a.geom), db = dOf(b.geom);
      if (da !== null && db !== null && da !== db) { const na = numsOfD(da), nb = numsOfD(db); if (na.length === nb.length && !e.d) e.dd = na.map((v, i) => v - nb[i] + (e.dd?.[i] ?? 0)); else { e.d = da; delete e.dd; } }
      if (JSON.stringify(e) !== JSON.stringify(ed[k] ?? {})) { ed[k] = e; ch = true; }
    }
    const nodes = { ...out.nodes }; let any = false;
    if (ch) { nodes[pid] = { ...pn, extra: { ...((pn.extra as object) ?? {}), sprEd: ed } as never }; any = true; }
    for (const q of (pn as SceneNode & { children: Id[] }).children) if (!pp.children.includes(q) && nodes[q] && !isSpriteSlot(nodes[q])) { nodes[q] = { ...nodes[q], extra: { ...((nodes[q].extra as object) ?? {}), sprKeep: 1 } as never }; any = true; }
    if (any) out = { ...out, nodes };
  }
  return out;
}
export type { Aff };

// Phase 0.7: files saved by the 0.5 / 0.6 builds after a turn can hold false hand "edits" (every frame's redraw added up: outline points
// moved by tens of units). On open they are dropped; a real edit (a recolour, a delete, a small reshape) stays.
export const FALSE_EDIT = 25;
export function dropFalseHandEdits(s: Scene): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id in s.nodes) {
    const n = s.nodes[id], ed = (n.extra as { sprEd?: Record<number, SprEd> } | undefined)?.sprEd; if (!ed) continue;
    let ch = false; const out: Record<number, SprEd> = {};
    for (const [k, e] of Object.entries(ed)) { if (e.dd && e.dd.some((v) => Math.abs(v) > FALSE_EDIT)) { const { dd: _d, ...rest } = e; void _d; ch = true; if (Object.keys(rest).length) out[+k] = rest; } else out[+k] = e; }
    if (!ch) continue;
    nodes ??= { ...s.nodes }; const ex = { ...(n.extra as object) } as { sprEd?: Record<number, SprEd> }; if (Object.keys(out).length) ex.sprEd = out; else delete ex.sprEd; nodes[id] = { ...n, extra: ex as never };
  }
  return nodes ? { ...s, nodes } : s;
}
