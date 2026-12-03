// Props: objects held in a hand (or carried by any bone) - phase C3. A prop is a PART of the character bound to the bone, so it
// follows the hand in every pose, every view (mirror included) and every library animation, and goes in front of / behind the body
// with that arm. Ready-made props are drawn here (cup, phone, sword...); any object of yours can be attached too. Its grip (offset,
// turn, size) can be adjusted; it can be detached again (back to a plain object where it is).
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, uid } from "./doc";
import { affApply, affInv, affMul, worldAff, type Aff } from "./geom";
import { bindPart, boneTip, poseBones, restAt, rigHeight, rigOf, setRig, viewRig, viewSide, withPins } from "./rig";

export interface PropInfo { kind: string; base?: Aff; grip?: { x: number; y: number; rot: number; s: number } }
export const propOf = (n: SceneNode | undefined): PropInfo | null => ((n?.extra as { prop?: PropInfo } | undefined)?.prop ?? null);
type Piece = { name: string; d: string; fill: string | null; stroke?: string; w?: number };
// drawings in units of the character's height (H = 1): the grip at (0, 0), up = -y
export const PROP_KINDS: { id: string; label: string; icon: string; pieces: Piece[] }[] = [
  { id: "cup", label: "Cup", icon: "☕", pieces: [{ name: "Cup", d: "M -0.022 -0.03 L 0.022 -0.03 L 0.018 0.03 L -0.018 0.03 Z", fill: "#f4efe6", stroke: "#1c1c24", w: 0.006 }, { name: "Coffee", d: "M -0.02 -0.024 L 0.02 -0.024 L 0.019 -0.014 L -0.019 -0.014 Z", fill: "#6b4226" }, { name: "Handle", d: "M 0.021 -0.018 C 0.04 -0.018 0.04 0.012 0.019 0.012", fill: null, stroke: "#1c1c24", w: 0.006 }] },
  { id: "phone", label: "Phone", icon: "📱", pieces: [{ name: "Phone", d: "M -0.016 -0.032 L 0.016 -0.032 L 0.016 0.032 L -0.016 0.032 Z", fill: "#23232b", stroke: "#111", w: 0.004 }, { name: "Screen", d: "M -0.012 -0.026 L 0.012 -0.026 L 0.012 0.024 L -0.012 0.024 Z", fill: "#7fc4ff" }] },
  { id: "sword", label: "Sword", icon: "⚔", pieces: [{ name: "Blade", d: "M -0.008 -0.04 L 0.008 -0.04 L 0.006 -0.36 L 0 -0.38 L -0.006 -0.36 Z", fill: "#dfe6ee", stroke: "#555c66", w: 0.004 }, { name: "Guard", d: "M -0.04 -0.04 L 0.04 -0.04 L 0.04 -0.028 L -0.04 -0.028 Z", fill: "#c9a227", stroke: "#6b5413", w: 0.003 }, { name: "Hilt", d: "M -0.007 -0.028 L 0.007 -0.028 L 0.007 0.035 L -0.007 0.035 Z", fill: "#5a3a22" }] },
  { id: "broom", label: "Broom", icon: "🧹", pieces: [{ name: "Stick", d: "M -0.006 -0.28 L 0.006 -0.28 L 0.006 0.2 L -0.006 0.2 Z", fill: "#b07a45", stroke: "#5a3a22", w: 0.003 }, { name: "Bristles", d: "M -0.012 0.2 L 0.012 0.2 L 0.06 0.33 L -0.06 0.33 Z", fill: "#e3c46a", stroke: "#8a6d22", w: 0.004 }] },
  { id: "book", label: "Book", icon: "📖", pieces: [{ name: "Book", d: "M -0.045 -0.03 L 0.045 -0.03 L 0.045 0.03 L -0.045 0.03 Z", fill: "#c0392b", stroke: "#5c1a12", w: 0.005 }, { name: "Pages", d: "M -0.04 -0.024 L 0.04 -0.024 L 0.04 -0.018 L -0.04 -0.018 Z", fill: "#fff8e8" }] },
  { id: "umbrella", label: "Umbrella", icon: "☂", pieces: [{ name: "Stick", d: "M -0.004 -0.3 L 0.004 -0.3 L 0.004 0.03 C 0.004 0.05 -0.02 0.05 -0.02 0.035", fill: null, stroke: "#23232b", w: 0.008 }, { name: "Canopy", d: "M -0.17 -0.27 C -0.15 -0.42 0.15 -0.42 0.17 -0.27 C 0.12 -0.3 0.06 -0.3 0 -0.27 C -0.06 -0.3 -0.12 -0.3 -0.17 -0.27 Z", fill: "#3a7bd5", stroke: "#1c3d6b", w: 0.005 }] },
  { id: "ball", label: "Ball", icon: "⚽", pieces: [{ name: "Ball", d: "M -0.04 -0.04 C -0.04 -0.094 0.04 -0.094 0.04 -0.04 C 0.04 0.014 -0.04 0.014 -0.04 -0.04 Z", fill: "#ffffff", stroke: "#1c1c24", w: 0.005 }, { name: "Patch", d: "M -0.012 -0.05 L 0.012 -0.05 L 0.018 -0.032 L 0 -0.02 L -0.018 -0.032 Z", fill: "#1c1c24" }] },
  { id: "flag", label: "Flag", icon: "🚩", pieces: [{ name: "Pole", d: "M -0.004 -0.36 L 0.004 -0.36 L 0.004 0.06 L -0.004 0.06 Z", fill: "#8a8f99" }, { name: "Flag", d: "M 0.004 -0.36 L 0.15 -0.33 L 0.004 -0.26 Z", fill: "#e74c3c", stroke: "#8e2a20", w: 0.004 }] },
  { id: "mic", label: "Microphone", icon: "🎤", pieces: [{ name: "Handle", d: "M -0.008 -0.02 L 0.008 -0.02 L 0.005 0.05 L -0.005 0.05 Z", fill: "#23232b" }, { name: "Head", d: "M -0.016 -0.035 C -0.016 -0.06 0.016 -0.06 0.016 -0.035 C 0.016 -0.012 -0.016 -0.012 -0.016 -0.035 Z", fill: "#9aa3b5", stroke: "#23232b", w: 0.004 }] },
  { id: "lantern", label: "Lantern", icon: "🏮", pieces: [{ name: "Ring", d: "M -0.012 0 C -0.012 -0.016 0.012 -0.016 0.012 0", fill: null, stroke: "#23232b", w: 0.004 }, { name: "Lantern", d: "M -0.025 0.01 L 0.025 0.01 L 0.03 0.08 L -0.03 0.08 Z", fill: "#ffd36b", stroke: "#6b4e12", w: 0.005 }] },
  { id: "bag", label: "Bag", icon: "👜", pieces: [{ name: "Strap", d: "M -0.02 0.02 C -0.02 -0.012 0.02 -0.012 0.02 0.02", fill: null, stroke: "#4a2f1b", w: 0.006 }, { name: "Bag", d: "M -0.05 0.02 L 0.05 0.02 L 0.055 0.1 L -0.055 0.1 Z", fill: "#8e5a34", stroke: "#4a2f1b", w: 0.005 }] },
  { id: "torch", label: "Torch", icon: "🔦", pieces: [{ name: "Torch", d: "M -0.01 -0.05 L 0.01 -0.05 L 0.01 0.04 L -0.01 0.04 Z", fill: "#3d4660" }, { name: "Light", d: "M -0.016 -0.05 L 0.016 -0.05 L 0.06 -0.2 L -0.06 -0.2 Z", fill: "#fff3b0aa" }] },
];
const scaleD = (d: string, k: number) => d.replace(/-?\d*\.?\d+(e-?\d+)?/g, (m) => String(Math.round(parseFloat(m) * k * 1000) / 1000));
// where the hand holds (character space as drawn: the middle of the hand bone)
function gripAt(s: Scene, charId: Id, bone: string): [number, number] | null {
  const r = rigOf(s.nodes[charId]); if (!r) return null; const { a, mirror } = viewSide(r.view), vr = viewRig(r), m = poseBones(withPins(vr, a), a).get(bone); const b = vr.bones.find((q) => q.id === bone); if (!m || !b) return null;
  const [x, y] = boneTip(m, restAt(b, a).len * 0.55); return [mirror ? -x : x, y];
}
// put a ready-made prop in a hand (or on any bone)
export function addProp(s: Scene, charId: Id, kind: string, bone: string): { scene: Scene; id: Id | null } {
  const K = PROP_KINDS.find((q) => q.id === kind), ch = s.nodes[charId], r = rigOf(ch); if (!K || !ch || !r) return { scene: s, id: null };
  const g = gripAt(s, charId, bone); if (!g) return { scene: s, id: null };
  const H = rigHeight(r), gid = uid("prop");
  const G: SceneNode = { id: gid, kind: "group", name: K.label, parent: charId, visible: true, locked: false, opacity: 1, depth: 1, t: { x: g[0], y: g[1], rot: 0, sx: 1, sy: 1 }, children: [], extra: { prop: { kind } } as never };
  const shapes: ShapeNode[] = K.pieces.map((pc) => ({ id: uid("pp"), kind: "shape", name: pc.name, parent: gid, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: scaleD(pc.d, H) } as Geom, fill: pc.fill ? { type: "solid", color: pc.fill } : null, stroke: pc.stroke ? { color: pc.stroke, width: (pc.w ?? 0.004) * H } : null }));
  let out = addNodes(s, [G], charId); out = addNodes(out, shapes, gid);
  out = bindPart(out, charId, gid, bone);
  return { scene: rememberBase(out, charId, gid), id: gid };
}
const rememberBase = (s: Scene, charId: Id, pid: Id): Scene => {
  const r = rigOf(s.nodes[charId])!, p = r.parts.find((q) => q.node === pid), n = s.nodes[pid]; if (!p || !n) return s;
  return { ...s, nodes: { ...s.nodes, [pid]: { ...n, extra: { ...(n.extra as object), prop: { ...(propOf(n) ?? { kind: "custom" }), base: p.bind, grip: { x: 0, y: 0, rot: 0, s: 1 } } } as never } } };
};
// attach one of your objects (anywhere in the scene) to a bone, where it is now
export function attachObject(s: Scene, charId: Id, objId: Id, bone: string): Scene {
  const ch = s.nodes[charId], n = s.nodes[objId]; if (!ch || !n || objId === charId || !rigOf(ch)) return s;
  const W = worldAff(s, n, false), Gi = affInv(worldAff(s, ch, false)), L = affMul(Gi, W);
  const sx = Math.hypot(L[0], L[1]), rot = (Math.atan2(L[1], L[0]) * 180) / Math.PI, sy = sx > 1e-9 ? (L[0] * L[3] - L[1] * L[2]) / sx : 1;
  const nodes = { ...s.nodes }, op = n.parent;
  if (op && nodes[op]?.kind === "group") nodes[op] = { ...nodes[op], children: (nodes[op] as { children: Id[] }).children.filter((c) => c !== objId) } as SceneNode;
  nodes[objId] = { ...n, parent: charId, t: { x: L[4], y: L[5], rot, sx, sy }, extra: { ...(n.extra as object), prop: { kind: "custom" } } as never };
  nodes[charId] = { ...ch, children: [...(ch as { children: Id[] }).children, objId] } as SceneNode;
  let out: Scene = { ...s, nodes, root: s.root.filter((q) => q !== objId) };
  out = bindPart(out, charId, objId, bone);
  return rememberBase(out, charId, objId);
}
// take a prop off: a plain object again, where it is now (top level)
export function detachProp(s: Scene, charId: Id, pid: Id): Scene {
  const ch = s.nodes[charId], n = s.nodes[pid], r = rigOf(ch); if (!ch || !n || !r) return s;
  const W = worldAff(s, n, false), sx = Math.hypot(W[0], W[1]), rot = (Math.atan2(W[1], W[0]) * 180) / Math.PI, sy = sx > 1e-9 ? (W[0] * W[3] - W[1] * W[2]) / sx : 1;
  const { prop: _p, ...extra } = (n.extra ?? {}) as { prop?: unknown };
  const nodes = { ...s.nodes, [pid]: { ...n, parent: null, t: { x: W[4], y: W[5], rot, sx, sy }, extra: extra as never }, [charId]: { ...ch, children: (ch as { children: Id[] }).children.filter((c) => c !== pid), extra: { ...(ch.extra as object), rig: { ...r, parts: r.parts.filter((q) => q.node !== pid) } } as never } as SceneNode };
  return { ...s, nodes, root: [...s.root, pid] };
}
// move the prop to another bone (the other hand...), held the same way
export function moveProp(s: Scene, charId: Id, pid: Id, bone: string): Scene {
  const r = rigOf(s.nodes[charId]), p = r?.parts.find((q) => q.node === pid); if (!r || !p) return s;
  const parts = r.parts.map((q) => (q.node === pid ? { ...q, bone } : q));
  return setRig(s, charId, (q) => ({ ...q, parts }));
}
// adjust the grip: offset (character units), turn (deg), size, on top of how it was attached
export function setGrip(s: Scene, charId: Id, pid: Id, grip: { x: number; y: number; rot: number; s: number }): Scene {
  const n = s.nodes[pid], info = propOf(n), r = rigOf(s.nodes[charId]); if (!n || !info?.base || !r) return s;
  const c = Math.cos((grip.rot * Math.PI) / 180) * grip.s, sn = Math.sin((grip.rot * Math.PI) / 180) * grip.s, adj: Aff = [c, sn, -sn, c, grip.x, grip.y];
  const bind = affMul(info.base, adj), parts = r.parts.map((q) => (q.node === pid ? { ...q, bind } : q));
  const s2 = { ...s, nodes: { ...s.nodes, [pid]: { ...n, extra: { ...(n.extra as object), prop: { ...info, grip } } as never } } };
  return setRig(s2, charId, (q) => ({ ...q, parts }));
}
export const propsOfChar = (s: Scene, charId: Id): { id: Id; name: string; bone: string; info: PropInfo }[] => {
  const r = rigOf(s.nodes[charId]); if (!r) return [];
  return r.parts.filter((p) => propOf(s.nodes[p.node])).map((p) => ({ id: p.node, name: s.nodes[p.node].name, bone: p.bone, info: propOf(s.nodes[p.node])! }));
};
void affApply;
