// 🎒 Items: any art on any bone of a character (owner 2026-12-31: "add some new art on any body part, it has to be controlled by the bone,
// like a rifle on back, a water pot in hand"). An item is a part of the character with one or more PLACES (core/itemPose.ts Hold): the back,
// a hand, the head, a hip, any bone. rig.it.<item> says which place it is at (keyed: from this frame on; -1 = put away), so a rifle comes
// off the back into the hand at a frame. By hand it is moved, turned and sized round its grip (rig.t.<item>, keyed), its drawing is replaced
// like any part's (rig.p.<item>), a dangling one swings (core/partSpring.ts). The older "props in hands" (core/props.ts) still work.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, subtree, uid } from "./doc";
import { affApply, affInv, affMul, affOf, geomBox, worldAff, type Aff } from "./geom";
import { ITEM_ART, type ItemArt } from "./itemArt";
import { det, upOf, type Hold } from "./itemPose";
import { boneAngle, decompose, drawnRig, poseBones, restAt, rigHeight, rigOf, setRig, viewRig, viewSide, withPins, type Bone, type Rig, type RigPart, type Role } from "./rig";
import { isSpriteSlot } from "./sprites";

export { ITEM_ART };
export type PlaceId = "handR" | "handL" | "back" | "chest" | "head" | "hipR" | "hipL" | "arm" | string;      // "bone:<id>" = any bone
export const PLACES: { id: PlaceId; n: string; icon: string }[] = [{ id: "handR", n: "Right hand", icon: "✋" }, { id: "handL", n: "Left hand", icon: "🤚" }, { id: "back", n: "Back", icon: "🎒" }, { id: "chest", n: "Chest", icon: "👕" }, { id: "head", n: "Head", icon: "🎩" }, { id: "hipR", n: "Right hip", icon: "👖" }, { id: "hipL", n: "Left hip", icon: "👖" }];
const byRole = (r: Rig, role: Role, side?: "L" | "R"): Bone | undefined => r.bones.find((b) => b.role === role && (!side || b.side === side));
const trunk = (r: Rig) => byRole(r, "chest") ?? byRole(r, "spine") ?? byRole(r, "root") ?? r.bones[0], hips = (r: Rig) => byRole(r, "root") ?? trunk(r);
/** the bone of a place (null = this character has none) */
export function placeBone(r: Rig, p: PlaceId): Bone | null { if (p.startsWith("bone:")) return r.bones.find((b) => b.id === p.slice(5)) ?? null; return (p === "handR" ? byRole(r, "hand", "R") : p === "handL" ? byRole(r, "hand", "L") : p === "head" ? byRole(r, "head") : p === "hipR" || p === "hipL" ? hips(r) : trunk(r)) ?? null; }
export const placesOf = (r: Rig) => PLACES.filter((q) => placeBone(r, q.id) && (q.id !== "chest" && q.id !== "back" && !q.id.startsWith("hip") ? true : r.template === undefined || r.template === "biped" || !!byRole(r, "chest")));
export const placeName = (r: Rig, h: Hold): string => h.n ?? r.bones.find((b) => b.id === h.bone)?.name ?? "bone";

const rot = (d: number): Aff => { const a = (d * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; }, T = (x: number, y: number): Aff => [1, 0, 0, 1, x, y], S = (k: number, m = 1): Aff => [k * m, 0, 0, k, 0, 0], restM = (b: Bone, a = 0): Aff => { const q = restAt(b, a); return affMul(T(q.x, q.y), rot(q.ang)); };
type Box = { x0: number; y0: number; x1: number; y1: number };
/** the item's own box (its shapes, in its space) */
export function itemBox(s: Scene, id: Id): Box | null { const b: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, walk = (q: Id, L: Aff) => { const n = s.nodes[q]; if (!n) return; if (n.kind === "group") { n.children.forEach((c) => { const m = s.nodes[c]; if (m) walk(c, affMul(L, affOf(m.t))); }); return; } if (n.kind !== "shape" || isSpriteSlot(n)) return; const g = geomBox(n.geom), w = (n.stroke?.width ?? 0) / 2; for (const [x, y] of [[g.x0 - w, g.y0 - w], [g.x1 + w, g.y1 + w], [g.x0 - w, g.y1 + w], [g.x1 + w, g.y0 - w]]) { const [X, Y] = affApply(L, x, y); b.x0 = Math.min(b.x0, X); b.x1 = Math.max(b.x1, X); b.y0 = Math.min(b.y0, Y); b.y1 = Math.max(b.y1, Y); } }; walk(id, [1, 0, 0, 1, 0, 0]); return b.x1 > b.x0 ? b : null; }
/** long things (a rifle, a spear) turn round the body by their direction */
const longAx = (b: Box): number | undefined => { const w = b.x1 - b.x0, h = b.y1 - b.y0; return h > 2.1 * w ? 90 : w > 2.1 * h ? 0 : undefined; };
interface How { grip: [number, number]; hand: number; back: number; level: number; size: number }
const howOf = (s: Scene, id: Id, r: Rig): How => {
  const info = infoOf(s.nodes[id]), b = itemBox(s, id) ?? { x0: -50, y0: -50, x1: 50, y1: 50 }, A = info?.art ? ITEM_ART.find((q) => q.id === info.art) : undefined; if (A) return { grip: [0, 0], hand: A.hand, back: A.back, level: A.level ?? 0, size: rigHeight(r) / 1000 };
  const w = b.x1 - b.x0, h = b.y1 - b.y0, ax = longAx(b); return { grip: ax === undefined ? [(b.x0 + b.x1) / 2, b.y0 + h * 0.12] : ax === 90 ? [(b.x0 + b.x1) / 2, b.y0 + h * 0.62] : [b.x0 + w * 0.38, (b.y0 + b.y1) / 2], hand: ax === undefined ? 0 : ax === 90 ? 195 : 105, back: ax === undefined ? 0 : ax === 90 ? -32 : 58, level: ax === undefined ? 1 : 0, size: (rigHeight(r) * (ax === undefined ? 0.2 : 0.46)) / Math.max(w, h, 1) };
};
export interface ItemInfo { kind: string; art?: string; k?: number; shot?: [number, number] }      // shot = seen only from .. to % of a clicked Motion Pilot motion (a muzzle flash)
export const infoOf = (n: SceneNode | undefined): ItemInfo | null => ((n?.extra as { prop?: ItemInfo } | undefined)?.prop ?? null);
/** how an item sits at a ready place of the front view */
export function placeHold(s: Scene, char: Id, item: Id, place: PlaceId): Hold | null {
  const r = rigOf(s.nodes[char]), b = r ? placeBone(r, place) : null; if (!r || !b) return null; const w = howOf(s, item, r), H = rigHeight(r), box = itemBox(s, item) ?? { x0: -50, y0: -50, x1: 50, y1: 50 }, mid: [number, number] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], R0 = restM(b), k = w.size, ax = longAx(box);
  const make = (at: [number, number], deg: number, g: [number, number], m = 1): Aff => affMul(affInv(R0), affMul(T(at[0], at[1]), affMul(affMul(rot(deg), S(k, m)), T(-g[0], -g[1])))), q0 = restAt(b, 0), tip = (u: number): [number, number] => affApply(R0, q0.len * u, 0) as [number, number], N = PLACES.find((q) => q.id === place)?.n;
  if (b.role === "hand") { const m = b.side === "L" ? -1 : 1, bind = make(tip(0.6), m * w.hand, w.grip, m); return { bone: b.id, n: N ?? b.name, bind, g: w.grip, ...(w.level ? { level: w.level, up: upOf(affMul(R0, bind)) } : {}) }; }
  const cx = restAt(trunk(r), 0).x, chest = trunk(r), cy = restAt(chest, 0), neck = byRole(r, "neck") ?? byRole(r, "head"), top = neck ? restAt(neck, 0).y : cy.y - H * 0.2, hipY = restAt(hips(r), 0).y;
  if (place === "back" || place === "chest") { const y = top + (hipY - top) * (ax === undefined ? 0.46 : 0.42); return { bone: b.id, n: N, bind: make([cx, y], w.back, mid), g: mid, d3: { z: (place === "back" ? -0.062 : 0.05) * H, ...(ax !== undefined ? { ax } : { thick: 0.62 }) } }; }
  if (place === "hipR" || place === "hipL") { const x = (place === "hipR" ? -1 : 1) * 0.085 * H; return { bone: b.id, n: N, bind: make([cx + x, hipY + 0.01 * H], ax === undefined ? 0 : 176, w.grip), g: w.grip, d3: { z: 0.01 * H, ...(ax !== undefined ? { ax } : { thick: 0.7 }) } }; }
  if (b.role === "head") { const hb = headBox(s, char, r), y = hb ? hb.y0 + (hb.y1 - hb.y0) * 0.21 : affApply(R0, q0.len, 0)[1], x = hb ? (hb.x0 + hb.x1) / 2 : q0.x, a0 = infoOf(s.nodes[item])?.art; const kk = hb && (a0 === "hat" || a0 === "crown") ? ((hb.x1 - hb.x0) * (a0 === "hat" ? 1.5 : 0.92)) / (box.x1 - box.x0) : k, gb: [number, number] = a0 ? [0, 0] : [mid[0], box.y1]; return { bone: b.id, n: N ?? b.name, bind: affMul(affInv(R0), affMul(T(x, y), affMul(S(kk), T(-gb[0], -gb[1])))), g: gb, d3: { z: 0, thick: 1 } }; }
  return { bone: b.id, n: b.name, bind: make(tip(0.5), 0, mid), g: mid, ...(b.side === "C" ? { d3: { z: 0.05 * H, ...(ax !== undefined ? { ax } : { thick: 0.7 }) } } : {}) };
}
function headBox(s: Scene, char: Id, r: Rig): Box | null { const L = r.parts.filter((p) => !p.holds && r.bones.find((b) => b.id === p.bone)?.role === "head"); let o: Box | null = null; for (const p of L) { if (/back|side|ponytail|beard/i.test(s.nodes[p.node]?.name ?? "")) continue; const b = itemBox(s, p.node), n = s.nodes[p.node]; if (!b || !n) continue; const hb = r.bones.find((q) => q.id === p.bone)!, M = affMul(restM(hb), p.bind), c = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => affApply(M, x, y)); const q = { x0: Math.min(...c.map((z) => z[0])), x1: Math.max(...c.map((z) => z[0])), y0: Math.min(...c.map((z) => z[1])), y1: Math.max(...c.map((z) => z[1])) }; if (!o || (q.x1 - q.x0) * (q.y1 - q.y0) > (o.x1 - o.x0) * (o.y1 - o.y0)) o = q; } void char; return o; }

// ---------------- making, putting on, taking off ----------------
const setNode = (s: Scene, n: SceneNode): Scene => ({ ...s, nodes: { ...s.nodes, [n.id]: n } });
/** the item becomes a part of the character, at this place */
function join(s: Scene, char: Id, item: Id, h: Hold, swing: number): Scene {
  const ch = s.nodes[char] as SceneNode & { children: Id[] }, kids = ch.children.includes(item) ? ch.children : [...ch.children, item], s1 = setNode(s, { ...ch, children: kids } as SceneNode), part: RigPart = { node: item, bone: h.bone, bind: h.bind, holds: [h], ...(swing ? { swing } : {}) };
  return setRig(s1, char, (r) => ({ ...r, parts: [...r.parts.filter((q) => q.node !== item), part], it: { ...(r.it ?? {}), [item]: 0 } }));
}
export function addItem(s: Scene, char: Id, art: string, place?: PlaceId): { scene: Scene; id: Id } | null {
  const A: ItemArt | undefined = ITEM_ART.find((q) => q.id === art), r = rigOf(s.nodes[char]); if (!A || !r) return null; const id = uid("item"), p = place ?? A.to;
  const G: SceneNode = { id, kind: "group", name: A.n, parent: char, visible: true, locked: false, opacity: 1, depth: s.nodes[char].depth || 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [], extra: { prop: { kind: "item", art } } as never };
  const L: ShapeNode[] = A.p.map((q) => ({ id: uid("ip"), kind: "shape", name: q.n, parent: id, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d } as Geom, fill: q.f ? { type: "solid", color: q.f } : null, stroke: q.w ? { color: q.s ?? "#1c1c24", width: q.w } : null }));
  let o = addNodes(addNodes(s, [G], char), L, id); const h = placeHold(o, char, id, p) ?? placeHold(o, char, id, "bone:" + r.bones[0].id); if (!h) return null; o = join(o, char, id, h, A.swing ?? 0); return { scene: o, id };
}
/** your own art (one object of the scene, a shape or a group). where = a ready place, or null = exactly where it is on the canvas now, on this bone */
export function wearObject(s: Scene, char: Id, obj: Id, place: PlaceId, here = false): { scene: Scene; id: Id } | null {
  const n0 = s.nodes[obj], ch = s.nodes[char], r = rigOf(ch); if (!n0 || !ch || !r || obj === char || subtree(s, char, []).includes(obj) || rigOf(n0)) return null; const world = worldAff(s, n0, false);
  let o: Scene = s, id = obj; const nodes = { ...s.nodes }, up = n0.parent; if (up && nodes[up]?.kind === "group") nodes[up] = { ...nodes[up], children: (nodes[up] as { children: Id[] }).children.filter((c) => c !== obj) } as SceneNode;
  const L = affMul(affInv(worldAff(s, ch, false)), world), D = ch.depth || 1;
  if (n0.kind !== "group") { id = uid("item"); nodes[obj] = { ...n0, parent: id, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } } as SceneNode; nodes[id] = { id, kind: "group", name: n0.name, parent: char, visible: true, locked: false, opacity: 1, depth: D, t: decompose(L), children: [obj], extra: { prop: { kind: "item" } } as never } as SceneNode; }
  else nodes[obj] = { ...n0, parent: char, t: decompose(L), extra: { ...(n0.extra as object), prop: { kind: "item" } } as never } as SceneNode;
  for (const q of subtree({ ...s, nodes }, id, [])) if (nodes[q].depth !== D) nodes[q] = { ...nodes[q], depth: D } as SceneNode;
  nodes[char] = { ...ch, children: [...(ch as { children: Id[] }).children, id] } as SceneNode; o = { ...s, nodes, root: s.root.filter((q) => q !== obj) };
  const h = here ? holdHere(o, char, id, place) : placeHold(o, char, id, place); if (!h) return null; return { scene: join(o, char, id, h, 0), id };
}
/** the place that keeps an item exactly where it is on the canvas now */
export function holdHere(s: Scene, char: Id, item: Id, place: PlaceId): Hold | null {
  const r = rigOf(s.nodes[char]), b = r ? placeBone(r, place) : null, base = placeHold(s, char, item, place); if (!r || !b || !base) return null; const d = drawnRig(r), { a, mirror } = viewSide(d.view), M = poseBones(withPins(viewRig(d), a), a).get(b.id); if (!M) return null; let P = affOf(s.nodes[item].t); if (mirror) P = affMul([-1, 0, 0, 1, 0, 0], P);
  if (!base.d3 || a > 60) { const bind = affMul(affInv(M), P); return { ...base, bind, d3: undefined, ...(base.level ? { up: upOf(P) } : {}) }; }
  const G = affApply(P, base.g[0], base.g[1]), c = Math.cos((a * Math.PI) / 180), sn = Math.sin((a * Math.PI) / 180), lean = boneAngle(M) - restAt(b, a).ang, L = affMul(rot(-lean), T(-M[4], -M[5])), Q = affMul(L, P), g = affApply(L, G[0], G[1]), j = restAt(b, 0), at: [number, number] = [(g[0] - base.d3.z * sn) / Math.max(0.4, c) + j.x, g[1] + j.y];
  return { ...base, bind: affMul(affInv(restM(b)), affMul(T(at[0], at[1]), [Q[0], Q[1], Q[2], Q[3], -(Q[0] * base.g[0] + Q[2] * base.g[1]), -(Q[1] * base.g[0] + Q[3] * base.g[1])])) };
}
export const itemsOf = (s: Scene, char: Id): { id: Id; name: string; holds: Hold[]; at: number; swing: number }[] => { const r = rigOf(s.nodes[char]); return (r?.parts ?? []).filter((p) => p.holds && s.nodes[p.node]).map((p) => ({ id: p.node, name: s.nodes[p.node].name, holds: p.holds!, at: Math.round(r!.it?.[p.node] ?? 0), swing: p.swing ?? 0 })); };
const editPart = (s: Scene, char: Id, item: Id, f: (p: RigPart) => RigPart): Scene => setRig(s, char, (r) => ({ ...r, parts: r.parts.map((p) => (p.node === item ? f(p) : p)) }));
/** which place it is at (-1 = put away): a key at the playhead by itself */
export const goPlace = (s: Scene, char: Id, item: Id, i: number): Scene => setRig(s, char, (r) => ({ ...r, it: { ...(r.it ?? {}), [item]: i } }));
/** to a ready place: the one it has there already, else a new one */
export function toPlace(s: Scene, char: Id, item: Id, place: PlaceId): Scene {
  const h = placeHold(s, char, item, place), p = rigOf(s.nodes[char])?.parts.find((q) => q.node === item); if (!h || !p?.holds) return s; const i = p.holds.findIndex((q) => q.bone === h.bone && q.n === h.n); if (i >= 0) return goPlace(s, char, item, i);
  return goPlace(editPart(s, char, item, (q) => ({ ...q, holds: [...q.holds!, h] })), char, item, p.holds.length);
}
/** settings of the place it is at now */
export const setHold = (s: Scene, char: Id, item: Id, i: number, f: (h: Hold) => Hold): Scene => editPart(s, char, item, (p) => { const holds = p.holds!.map((h, k) => (k === i ? f(h) : h)); return { ...p, holds, ...(i === 0 ? { bone: holds[0].bone, bind: holds[0].bind } : {}) }; });
export const setLevel = (h: Hold, r: Rig, v: number): Hold => { const b = r.bones.find((q) => q.id === h.bone); return { ...h, level: v || undefined, ...(b && v ? { up: h.up ?? upOf(affMul(restM(b), h.bind)) } : {}) }; };
export const setSwing = (s: Scene, char: Id, item: Id, v: number): Scene => editPart(s, char, item, (p) => ({ ...p, swing: v || undefined }));
/** sized / turned at this place for good (not a key): round its grip */
export const fitHold = (h: Hold, k: number, deg = 0): Hold => { const g = h.g, m: Aff = affMul(T(g[0], g[1]), affMul(affMul(rot(deg), S(k)), T(-g[0], -g[1]))); return { ...h, bind: affMul(h.bind, m), ...(h.up !== undefined ? { up: h.up + (det(h.bind) < 0 ? -deg : deg) } : {}) }; };
export function dropPlace(s: Scene, char: Id, item: Id, i: number): Scene {
  const p = rigOf(s.nodes[char])?.parts.find((q) => q.node === item); if (!p?.holds || p.holds.length < 2) return s; const f = (v: number) => (v === i ? 0 : v > i ? v - 1 : v), tr = s.anim?.tracks[char]?.["rig.it." + item];
  let o = editPart(s, char, item, (q) => { const holds = q.holds!.filter((_, k) => k !== i); return { ...q, holds, bone: holds[0].bone, bind: holds[0].bind }; }); if (tr && o.anim) o = { ...o, anim: { ...o.anim, tracks: { ...o.anim.tracks, [char]: { ...o.anim.tracks[char], ["rig.it." + item]: tr.map((k) => ({ ...k, v: f(Number(k.v)) })) } } } }; return goPlace(o, char, item, f(Math.round(rigOf(s.nodes[char])!.it?.[item] ?? 0)));
}
/** off the character: a plain object of the scene where it is now */
export function takeOff(s: Scene, char: Id, item: Id, bin = false): Scene {
  const ch = s.nodes[char] as SceneNode & { children: Id[] }, n = s.nodes[item], r = rigOf(ch); if (!n || !r) return s; const nodes = { ...s.nodes }, no = (o: Record<Id, number> | undefined) => { if (!o) return o; const { [item]: _i, ...q } = o; void _i; return q; }, pt = r.pt ? Object.fromEntries(Object.entries(r.pt).filter(([k]) => !k.startsWith(item + "."))) : undefined;
  nodes[char] = { ...ch, children: ch.children.filter((q) => q !== item), extra: { ...(ch.extra as object), rig: { ...r, parts: r.parts.filter((q) => q.node !== item), it: no(r.it), flip: no(r.flip), sprite: no(r.sprite), ...(pt ? { pt } : {}) } } as never } as SceneNode;
  if (bin) for (const q of subtree(s, item, [])) delete nodes[q]; else { const { prop: _p, vh: _v, ...ex } = (n.extra ?? {}) as Record<string, unknown>; void _p; void _v; nodes[item] = { ...n, parent: null, visible: true, t: decompose(worldAff(s, n, false)), extra: ex as never } as SceneNode; }
  let anim = s.anim; const tk = anim?.tracks[char]; if (anim && tk) { const q = Object.fromEntries(Object.entries(tk).filter(([p]) => !p.includes(item))); anim = { ...anim, tracks: { ...anim.tracks, [char]: q } }; }
  return { ...s, nodes, ...(anim ? { anim } : {}), root: bin ? s.root : [...s.root, item] };
}
