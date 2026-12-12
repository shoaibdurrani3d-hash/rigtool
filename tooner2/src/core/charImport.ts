// B1 (owner's Cartoon Animator round, 2026-12-05): bring your own character art in and make it move.
// - importCharacterSvg: an SVG whose named groups are body parts (head, arm_l, hand_r, leg_l, tail...) becomes a rigged character in one
//   step (the chosen template; parts bound by name, else to the nearest bone). Parts that cover two bones of a limb ("arm_l", "leg_r",
//   "sleeve", "pants") bend with their joints (smooth binding, drawn as a GPU mesh - A1).
// - partsReport: each part -> its bone(s), and whether its name said which (the binding check list).
// - setPartOrder: the parts' draw order for one view (or all views), back to front.
import type { Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, uid } from "./doc";
import { normalizePath, svgToParts } from "../gen/svg";
import { autoBindPart, bindPart, nameHint, nearestSlot, poseBones, rigOf, setPartSkin, setRig, sideOfName, skinNeighbours, SLOTS, viewRig, viewSide, withPins, type Rig, type Slot } from "./rig";
import { attachObject } from "./props";
import { featureOf } from "./headLayers";
import { affApply, affInv, geomBox, worldAff } from "./geom";

// the bones a limb part bends with: the upper + lower bone of its arm / leg (same side); others: its bone's neighbours
export function limbPair(r: Rig, bone: string): string[] | null {
  const b = r.bones.find((q) => q.id === bone); if (!b) return null;
  const pair: Record<string, [string, string]> = { upperArm: ["upperArm", "forearm"], forearm: ["upperArm", "forearm"], thigh: ["thigh", "shin"], shin: ["thigh", "shin"] };
  const pr = pair[b.role]; if (!pr) return null;
  const ids = pr.map((role) => r.bones.find((q) => q.role === role && q.side === b.side)?.id);
  return ids.every(Boolean) ? (ids as string[]) : null;
}
// a part name that means "the whole limb" (two bones): arm_l, leg-r, sleeve, pants... - not upper arm / forearm / thigh / shin / hand / foot
export const wholeLimbName = (nm: string) => /arm|leg|sleeve|pant|trouser/i.test(nm) && !/upper|fore|lower|thigh|shin|calf|hand|foot|shoe|boot/i.test(nm);

// switch bending on for every part whose name says it is a whole limb (returns the parts switched on)
export function autoBend(s: Scene, charId: Id): { scene: Scene; bent: Id[] } {
  const r = rigOf(s.nodes[charId]); if (!r) return { scene: s, bent: [] };
  let out = s; const bent: Id[] = [];
  for (const p of r.parts) {
    const n = s.nodes[p.node]; if (!n || p.skin || !wholeLimbName(n.name)) continue;
    const bones = limbPair(r, p.bone); if (!bones) continue;
    out = setPartSkin(out, charId, p.node, true, 0.5, bones); bent.push(p.node);
  }
  return { scene: out, bent };
}

// the SVG -> one group per named part (the outermost named <g> that is not the whole drawing; loose shapes are parts of their own),
// scaled to `height` units, standing with its feet at (x, y). Returns the new top-level group ids (not rigged yet)
export function svgPartGroups(s: Scene, text: string, x: number, y: number, height: number): { scene: Scene; ids: Id[]; warnings: string[] } {
  const r = svgToParts(text), n = r.parts.length; if (!n) return { scene: s, ids: [], warnings: ["No shapes in the SVG"] };
  const members = new Map<number, number>(); r.chains.forEach((ch) => ch.forEach((g) => members.set(g, (members.get(g) ?? 0) + 1)));
  const keyOf = (i: number): string => { const g = r.chains[i].find((q) => r.groupNames[q] && (members.get(q) ?? 0) < n); return g !== undefined ? "g" + g : "p" + i; };
  const nameOf = (k: string, i: number) => (k[0] === "g" ? r.groupNames[Number(k.slice(1))] : r.parts[i].name);
  const B = r.box, k = height / Math.max(1e-6, B.y1 - B.y0), M: [number, number, number, number, number, number] = [k, 0, 0, k, x - ((B.x0 + B.x1) / 2) * k, y - B.y1 * k];
  const order: string[] = [], shapes = new Map<string, { name: string; list: ShapeNode[] }>(), sidx: Id[] = [];
  r.parts.forEach((p, i) => {
    const key = keyOf(i); if (!shapes.has(key)) { shapes.set(key, { name: nameOf(key, i), list: [] }); order.push(key); }
    const sh: ShapeNode = { id: uid("s"), kind: "shape", name: p.name, parent: null, visible: true, locked: false, opacity: p.opacity, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
      geom: { type: "path", d: normalizePath(p.d, M) }, fill: p.fill, stroke: p.stroke ? { ...p.stroke, width: p.stroke.width * k } : null };
    shapes.get(key)!.list.push(sh); sidx[i] = sh.id;
  });
  const add: SceneNode[] = [], ids: Id[] = [];
  // F1 (face layers): named groups INSIDE a part that are face features (Face, Eye L, Brow R, Mouth, Hair back...) stay groups of their own
  // in it (the head's layers in the Layer Manager), and named groups inside those stay its elements (F2b sprites); other inner groups are
  // flattened as before
  const sub = new Map<Id, string>(), el = new Map<Id, string>();      // shape id -> its inner feature group's key / its element group's key
  r.parts.forEach((_, i) => { const key = keyOf(i); if (key[0] !== "g") return; const ch = r.chains[i], at = ch.indexOf(Number(key.slice(1)));
    const headPart = featureOf(r.groupNames[Number(key.slice(1))] ?? "") === "face";      // the head: every named group in it is a layer (blush, freckles...)
    const g = ch.slice(at + 1).find((q) => r.groupNames[q] && (headPart || featureOf(r.groupNames[q]))); if (g === undefined) return; sub.set(sidx[i], "g" + g);
    const e = ch.slice(ch.indexOf(g) + 1).find((q) => r.groupNames[q]); if (e !== undefined) el.set(sidx[i], "g" + e); });      // F2b: a named group inside a feature = one of its elements (sprites: nose_front / nose_side)
  const grp = (id: Id, name: string, parent: Id | null, children: Id[]) => ({ id, kind: "group", name, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children } as SceneNode);
  for (const key of order) {
    const { name, list } = shapes.get(key)!;
    if (list.length === 1 && key[0] === "p") { add.push({ ...list[0], name }); ids.push(list[0].id); continue; }
    const gid = uid("g"); ids.push(gid);
    const kids: Id[] = [], inner = new Map<string, SceneNode & { children: Id[] }>();
    for (const q of list) {
      const sk = sub.get(q.id); if (!sk) { kids.push(q.id); add.push({ ...q, parent: gid }); continue; }
      let g = inner.get(sk); if (!g) { g = grp(uid("g"), r.groupNames[Number(sk.slice(1))], gid, []) as SceneNode & { children: Id[] }; inner.set(sk, g); kids.push(g.id); add.push(g); }
      const ek = el.get(q.id); if (!ek) { g.children.push(q.id); add.push({ ...q, parent: g.id }); continue; }
      let e = inner.get(sk + ">" + ek); if (!e) { e = grp(uid("g"), r.groupNames[Number(ek.slice(1))], g.id, []) as SceneNode & { children: Id[] }; inner.set(sk + ">" + ek, e); g.children.push(e.id); add.push(e); }
      e.children.push(q.id); add.push({ ...q, parent: e.id });
    }
    add.push(grp(gid, name, null, kids));
  }
  // addNodes puts nodes at the top level: only the parts go through it, their shapes go straight in with their group as parent
  let out = addNodes(s, add.filter((q) => !q.parent)); const nodes = { ...out.nodes }; for (const q of add) if (q.parent) nodes[q.id] = q;
  out = { ...out, nodes };
  return { scene: out, ids, warnings: r.warnings };
}

// one row of the binding check: the part, its bone, the bones it bends with, whether its name said where it goes
export interface PartRow { id: Id; name: string; bone: string; boneName: string; bends: string[]; byName: boolean }
export function partsReport(s: Scene, charId: Id): PartRow[] {
  const r = rigOf(s.nodes[charId]); if (!r) return [];
  const bn = (id: string) => r.bones.find((b) => b.id === id)?.name ?? id;
  return r.parts.filter((p) => s.nodes[p.node]?.parent === charId).map((p) => {
    const n = s.nodes[p.node]!;
    return { id: p.node, name: n.name, bone: p.bone, boneName: bn(p.bone), bends: p.skin ? [...new Set([p.bone, ...p.skin.bones])].map(bn) : [], byName: nameHint(n.name) || !!(n.extra as { prop?: unknown } | undefined)?.prop };
  });
}

// the parts of a character in draw order for its current view (back to front)
export function partOrder(s: Scene, charId: Id): Id[] { const ch = s.nodes[charId]; return ch && ch.kind === "group" ? [...ch.children] : []; }
export const currentSlot = (r: Rig): Slot => nearestSlot(viewSide(r.view).a);
// set the order (back to front) for the current view, or for every view
export function setPartOrder(s: Scene, charId: Id, ids: Id[], allViews = false): Scene {
  return setRig(s, charId, (r) => { const o = { ...(r.order ?? {}) }; for (const sl of allViews ? SLOTS : [currentSlot(r)]) o[sl] = [...ids]; return { ...r, order: o }; });
}
// move `moving` (kept in their order) so they sit just before `before` (null = at the front)
export function moveInOrder(order: Id[], moving: Id[], before: Id | null): Id[] {
  const mv = order.filter((q) => moving.includes(q)), rest = order.filter((q) => !moving.includes(q)), at = before === null ? rest.length : Math.max(0, rest.indexOf(before));
  return [...rest.slice(0, at < 0 ? rest.length : at), ...mv, ...rest.slice(at < 0 ? rest.length : at)];
}

// Attach (tool A / the parts list): a part of this character -> another bone (the art stays where it is; a bending part keeps bending,
// with the new limb's bones); anything else (a loose object, a part of another character) is pulled into the character on that bone.
// An object with its own animation (keys, modifiers, wind sway) goes in through a holder group, so its own motion keeps playing.
export function attachTo(s: Scene, charId: Id, nodeId: Id, bone: string): Scene {
  const ch = s.nodes[charId], r = rigOf(ch), n = s.nodes[nodeId]; if (!ch || !r || !n || nodeId === charId || !r.bones.some((b) => b.id === bone)) return s;
  if (n.parent === charId) {
    let out = bindPart(s, charId, nodeId, bone);
    const p = rigOf(out.nodes[charId])!.parts.find((q) => q.node === nodeId);
    if (p?.skin && !p.skin.bones.includes(bone)) out = setPartSkin(out, charId, nodeId, true, p.skin.soft, limbPair(r, bone) ?? skinNeighbours(r, bone));
    return out;
  }
  let src = s, id = nodeId;
  const own = (q: Id) => !!s.anim?.tracks[q] || (s.mods ?? []).some((m) => m.on && m.targets.includes(q)) || !!(s.nodes[q] as ShapeNode).motion?.length;
  if (own(nodeId)) {      // a holder group where the object is now; the object inside it keeps its own transform keys
    const hid = uid("g"), op = n.parent, W = worldAff(s, n, false), Pi = op ? affInv(worldAff(s, s.nodes[op], false)) : null, at = Pi ? affApply(Pi, W[4], W[5]) : [W[4], W[5]];
    const holder = { id: hid, kind: "group", name: n.name, parent: op, visible: true, locked: false, opacity: 1, depth: n.depth, t: { x: at[0], y: at[1], rot: 0, sx: 1, sy: 1 }, children: [nodeId] } as SceneNode;
    const nodes = { ...s.nodes, [hid]: holder, [nodeId]: { ...n, parent: hid, t: { ...n.t, x: n.t.x - at[0], y: n.t.y - at[1] } } };
    if (op && nodes[op]?.kind === "group") nodes[op] = { ...nodes[op], children: (nodes[op] as { children: Id[] }).children.map((c) => (c === nodeId ? hid : c)) } as SceneNode;
    // keyed positions of the object are relative to the holder now
    const tr = s.anim?.tracks[nodeId], sh = (k: string, d: number) => (tr?.[k] ? { [k]: tr[k].map((q) => ({ ...q, v: Number(q.v) - d })) } : {});
    const anim = tr && s.anim ? { ...s.anim, tracks: { ...s.anim.tracks, [nodeId]: { ...tr, ...sh("t.x", at[0]), ...sh("t.y", at[1]) } } } : s.anim;
    src = { ...s, nodes, anim, root: s.root.map((q) => (q === nodeId ? hid : q)) }; id = hid;
  }
  return attachObject(src, charId, id, bone);
}

// ---- Character Editor (owner 2026-12-05, TOONER2_FEATURE_PLAN.md section 8) ----
// take a part off its bone (it stays where it is, no longer follows any bone; a bending part stops bending first)
export function detachPart(s: Scene, charId: Id, partId: Id): Scene {
  const r = rigOf(s.nodes[charId]); if (!r || !r.parts.some((q) => q.node === partId)) return s;
  const out = r.parts.find((q) => q.node === partId)?.skin ? setPartSkin(s, charId, partId, false) : s;
  return setRig(out, charId, (q) => ({ ...q, parts: q.parts.filter((p) => p.node !== partId) }));
}
export function detachAll(s: Scene, charId: Id): Scene {
  const r = rigOf(s.nodes[charId]); if (!r) return s; let out = s;
  for (const p of r.parts) if (out.nodes[p.node]?.parent === charId) out = detachPart(out, charId, p.node);
  return out;
}
// dropped on a joint: bound to the upper bone, bending over both (an arm on the elbow, a leg on the knee, a tail on any joint)
export function attachAtJoint(s: Scene, charId: Id, partId: Id, upper: string, lower: string, soft = 0.5): Scene {
  return setPartSkin(bindPart(s, charId, partId, upper), charId, partId, true, soft, [upper, lower]);
}
// "Auto-attach by names" (only when pressed): every part not attached yet whose name says where it goes; whole limbs bend
export function autoAttachByNames(s: Scene, charId: Id): { scene: Scene; done: Id[] } {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || ch.kind !== "group" || !r) return { scene: s, done: [] };
  let out = s; const done: Id[] = [], swap = namesByPicture(s, charId);
  for (const c of ch.children) {
    const n = s.nodes[c]; if (!n || r.parts.some((p) => p.node === c) || !nameHint(n.name)) continue;
    const bone = autoBindPart(rigOf(out.nodes[charId])!, n.name, n.t.x, n.t.y, swap); if (!bone) continue;
    out = bindPart(out, charId, c, bone); done.push(c);
  }
  return { scene: autoBend(out, charId).scene, done };
}
// is this part attached (follows a bone)?
export const isAttached = (s: Scene, charId: Id, partId: Id) => !!rigOf(s.nodes[charId])?.parts.some((p) => p.node === partId);

// ---- Character Editor V1 (TOONER2_FEATURE_PLAN.md section 9): several parts at once ----
// a part's middle in character space (its art's box)
export function partCentre(s: Scene, charId: Id, partId: Id): [number, number] {
  const Pi = affInv(worldAff(s, s.nodes[charId], false)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (id: Id) => { const n = s.nodes[id]; if (!n) return; if (n.kind === "group") { n.children.forEach(eat); return; } if (n.kind !== "shape") return; const b = geomBox(n.geom), W = worldAff(s, n, false); for (const [a, c] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [x, y] = affApply(Pi, ...(affApply(W, a, c) as [number, number])); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } };
  eat(partId); return x1 > x0 ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0];
}
// L / R in part names: the character's OWN sides (the rig's convention: its right arm on the picture's left, front view) or the PICTURE's
// sides (owner's charactorMain.svg: arm_L on the picture's left). Read from the art: the parts named R sit on the other side of the
// parts named L than the rig's R bones do of its L bones -> picture sides (bound swapped, so poses / motions are not mirrored)
export function namesByPicture(s: Scene, charId: Id): boolean {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || ch.kind !== "group" || !r) return false;
  const a = viewSide(r.view).a, M = poseBones(withPins(viewRig(r), a), a), avg = (xs: number[]) => (xs.length ? xs.reduce((p, q) => p + q, 0) / xs.length : NaN);
  const bx = (sd: "L" | "R") => avg(r.bones.filter((b) => b.side === sd).map((b) => M.get(b.id)![4]));
  const px = (sd: "L" | "R") => avg(ch.children.filter((c) => s.nodes[c] && sideOfName(s.nodes[c].name) === sd).map((c) => partCentre(s, charId, c)[0]));
  const db = bx("R") - bx("L"), dp = px("R") - px("L");
  return Number.isFinite(db) && Number.isFinite(dp) && Math.abs(db) > 1e-6 && Math.abs(dp) > 1e-6 && Math.sign(db) !== Math.sign(dp);
}
// attach parts: each by its name (head, arm_l...), else to the bone nearest to its middle - or all to one given bone
export function attachParts(s: Scene, charId: Id, ids: Id[], bone?: string): Scene {
  let out = s; const swap = !bone && namesByPicture(s, charId);
  for (const p of ids) {
    const r = rigOf(out.nodes[charId]), n = out.nodes[p]; if (!r || !n || n.parent !== charId) continue;
    const b = bone ?? (() => { const [cx, cy] = partCentre(out, charId, p); return autoBindPart(r, n.name, cx, cy, swap); })(); if (!b) continue;
    out = attachTo(out, charId, p, b);
    if (!bone && wholeLimbName(n.name)) { const r2 = rigOf(out.nodes[charId])!, pr = r2.parts.find((q) => q.node === p), lb = pr && !pr.skin ? limbPair(r2, pr.bone) : null; if (lb) out = setPartSkin(out, charId, p, true, 0.5, lb); }      // V4: a whole arm / leg (by its name) bends at the elbow / knee - else the hand / foot comes off when the limb bends
  }
  return out;
}
// every part not attached yet: by its name, else the nearest bone ("Attach the rest")
export function attachRest(s: Scene, charId: Id): { scene: Scene; done: Id[] } {
  const ch = s.nodes[charId]; if (!ch || ch.kind !== "group") return { scene: s, done: [] };
  const ids = ch.children.filter((c) => !isAttached(s, charId, c)); return { scene: attachParts(s, charId, ids), done: ids };
}
// bend several attached parts with their joints (their limb's bones / their bone's neighbours), or make them rigid
export function bendParts(s: Scene, charId: Id, ids: Id[], on: boolean): Scene {
  let out = s;
  for (const p of ids) {
    const r = rigOf(out.nodes[charId]), part = r?.parts.find((q) => q.node === p); if (!r || !part) continue;
    if (!on) { if (part.skin) out = setPartSkin(out, charId, p, false); continue; }
    if (!part.skin) out = setPartSkin(out, charId, p, true, 0.5, limbPair(r, part.bone) ?? skinNeighbours(r, part.bone));
  }
  return out;
}
