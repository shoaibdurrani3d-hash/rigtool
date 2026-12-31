// The parts of a rigged character stay its parts (owner 2026-12-31, the video with two heads): the rig places, orders and hides only the
// character's direct children. A head put into a plain group (Ctrl+G) was left behind: it stood still, always shown, while the side and back
// drawings turned with the body. So: such a part comes back out of the group, and a copy of a part (Ctrl+D, Alt+drag) hangs on the same bone.
import type { GroupNode, Id, Scene, SceneNode } from "./types";
import { affInv, affMul, affOf } from "./geom";
import { rigOf, setRig, type Rig } from "./rig";

const plain = (n: SceneNode | undefined): n is GroupNode => n?.kind === "group" && !n.gen && !n.extra;
/** the character this node is a rig part of, or null */
export function partOwner(s: Scene, id: Id): Id | null { for (let n = s.nodes[id]; n?.parent; n = s.nodes[n.parent]) { const r = rigOf(s.nodes[n.parent]); if (r) return r.parts.some((p) => p.node === id) ? n.parent : null; } return null; }
/** parts that sit in a plain group inside their character come back out (the group goes when nothing is left in it). prev = only characters whose children changed since */
export function healParts(s: Scene, prev?: Scene): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id in s.nodes) {
    const ch = s.nodes[id], r = ch.kind === "group" ? rigOf(ch) : null; if (!r || ch.kind !== "group") continue; const was = prev?.nodes[id]; if (was?.kind === "group" && was.children === ch.children) continue;
    for (const p of r.parts) {
      const N: Record<Id, SceneNode> = nodes ?? s.nodes, n = N[p.node]; if (!n || !n.parent || n.parent === id) continue;
      const up: Id[] = []; let q: Id | null = n.parent; while (q && q !== id && plain(N[q]) && !r.parts.some((x) => x.node === q)) { up.push(q); q = N[q].parent; } if (q !== id || !up.length) continue;
      nodes ??= { ...s.nodes }; const top = up[up.length - 1], C = nodes[id] as GroupNode, G = nodes[n.parent] as GroupNode, left = G.children.filter((k) => k !== p.node);
      nodes[G.id] = { ...G, children: left }; nodes[p.node] = { ...n, parent: id } as SceneNode; const at = C.children.indexOf(top); nodes[id] = { ...C, children: [...C.children.slice(0, at), p.node, ...C.children.slice(at)] } as SceneNode;      // (just behind the group: the parts keep their order)
      for (const g of up) { const e = nodes[g] as GroupNode; if (e.children.length) break; const P = nodes[e.parent!] as GroupNode; nodes[P.id] = { ...P, children: P.children.filter((k) => k !== g) } as SceneNode; delete nodes[g]; }
    }
  }
  return nodes ? { ...s, nodes } : s;
}
/** `copy` was just made from the part `of`: it hangs on the same bone, beside it, in every view */
export function bindCopy(s: Scene, of: Id, copy: Id): Scene {
  const char = partOwner(s, of), a = s.nodes[of], b = s.nodes[copy]; if (!char || !a || !b || b.parent !== char) return s;
  const D = affMul(affInv(affOf(a.t)), affOf(b.t)), ins = (l: Id[]) => l.flatMap((q) => (q === of ? [of, copy] : q === copy ? [] : [q]));
  return setRig(s, char, (r) => { const p = r.parts.find((q) => q.node === of)!, vt = r.vt && Object.fromEntries(Object.entries(r.vt).map(([k, m]) => [k, m[of] ? { ...m, [copy]: { ...m[of] } } : m]));
    return { ...r, parts: [...r.parts, { ...p, node: copy, adj: p.adj ? affMul(p.adj, D) : D }], vt, order: r.order && (Object.fromEntries(Object.entries(r.order).map(([k, l]) => [k, l && ins(l)])) as Rig["order"]) }; });
}
