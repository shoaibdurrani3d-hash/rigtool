// P3 step 2 (Cartoon Animator's Duplicate Layer + Mask Editor + Remove Background; owner-approved mockup p3_mock): layers of a bone
// character are made from the picture itself. Duplicate Layer (a bone selected) = a copy of its layer's picture becomes a new layer
// "<Bone>_Layer" that owns that bone and the bones below it (same layer). Each picture layer may carry a mask (extra.lmask: the full
// original picture + a mask PNG where white = hidden): the layer shows src minus the mask. Remove Background = the layer's visible part
// is hidden in the layer it was made from ("from"), so the limb is cut out of the body.
import type { GroupNode, Id, Scene, ShapeNode, Texture } from "./types";
import { affApply, affInv, affMul, affOf, type Aff } from "./geom";
import { uid } from "./doc";
import { fbDef, isBoneChar, rideOf, type FBone, type FPin } from "./freeBones";
import { charMod } from "./boneChar";
import { canvas, toDataURL } from "./charMask";

export interface LMask { src: string; mask?: string; from?: Id; feather?: number }
export const lmaskOf = (n: unknown): LMask | null => ((n as { extra?: { lmask?: LMask } } | undefined)?.extra?.lmask) ?? null;
// a picture layer: a rect shape filled with one image (the texture it shows now) + its original picture
export function layerPicture(s: Scene, id: Id | null | undefined): { n: ShapeNode; src: Texture & { kind: "image" }; k: number; ox: number; oy: number } | null {
  const n = id ? s.nodes[id] : undefined; if (!n || n.kind !== "shape" || n.fill?.type !== "texture" || n.geom.type !== "rect" || n.fill.angle) return null;
  const lm = lmaskOf(n), src = s.textures?.[lm?.src ?? n.fill.tex]; if (!src || src.kind !== "image") return null;
  return { n, src, k: n.fill.scale / Math.max(1, src.w), ox: n.fill.ox, oy: n.fill.oy };
}
const writeBP = (s: Scene, charId: Id, bones: FBone[], pins?: FPin[]): Scene => { const m = charMod(s, charId); if (!m) return s; return { ...s, mods: (s.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, bones: JSON.stringify(bones), ...(pins ? { pins: JSON.stringify(pins) } : {}) } } : q)) }; };
// a lone picture with bones -> a bone character that KEEPS its id (its bones, keys, selection stay on it) with one layer "Root" (CTA)
export function toCharGroup(s: Scene, id: Id): { scene: Scene; root: Id } {
  const n = s.nodes[id]; if (!n || n.kind === "group") return { scene: s, root: id };
  const root = uid("s"), child = { ...n, id: root, name: "Root", parent: id, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } } as ShapeNode;
  const g: GroupNode = { id, kind: "group", name: n.name, parent: n.parent, visible: n.visible, locked: n.locked, opacity: n.opacity, depth: n.depth, t: { ...n.t }, children: [root], extra: { bchar: true } };
  let out: Scene = { ...s, nodes: { ...s.nodes, [id]: g, [root]: child } };
  const m = charMod(out, id); if (m) { const def = fbDef(m.p); out = writeBP(out, id, def.bones.map((b) => (b.l ? b : { ...b, l: root })), def.pins.map((q) => (q[2] || q[3] ? q : ([q[0], q[1], "", root] as FPin)))); }
  return { scene: out, root };
}
// Duplicate Layer: the bone's layer copied (a picture: the full original picture, no mask) as "<Bone>_Layer" in front of it; the bone and
// the bones below it in that layer move to the copy
export function duplicateLayer(s: Scene, charId: Id, boneId: string): { scene: Scene; layer: Id } | null {
  const g = s.nodes[charId], m = charMod(s, charId); if (!g || g.kind !== "group" || !isBoneChar(g) || !m) return null;
  const def = fbDef(m.p), b = def.bones.find((q) => q.id === boneId); if (!b?.l || !s.nodes[b.l]) return null;
  const L = s.nodes[b.l], pic = layerPicture(s, L.id); if (!pic) return null;      // picture layers (CTA works on images)
  const id = uid("s"), copy = { ...(L as ShapeNode), id, name: b.n + "_Layer", fill: { ...(L as ShapeNode).fill!, tex: pic.src.id } as ShapeNode["fill"], extra: { ...(L.extra ?? {}), lmask: { src: pic.src.id, from: L.id } as LMask } } as ShapeNode;
  const kids = [...g.children], at = kids.indexOf(L.id); kids.splice(at + 1, 0, id);
  const move = new Set([b.id]); let grew = true; while (grew) { grew = false; for (const q of def.bones) if (!move.has(q.id) && q.par && move.has(q.par) && q.l === b.l) { move.add(q.id); grew = true; } }
  let out: Scene = { ...s, nodes: { ...s.nodes, [id]: copy, [charId]: { ...g, children: kids } } };
  out = writeBP(out, charId, def.bones.map((q) => (move.has(q.id) ? { ...q, l: id } : q)));      // pins that follow a moved bone go with it (their layer is their bone's)
  return { scene: out, layer: id };
}
// the layer a picture layer was made from (Remove Background cuts into it): its "from", else the character's first picture layer (Root)
export function parentLayerOf(s: Scene, id: Id): Id | null {
  const lm = lmaskOf(s.nodes[id]); if (lm?.from && s.nodes[lm.from]) return lm.from;
  const par = s.nodes[id]?.parent, g = par ? s.nodes[par] : undefined; if (!g || g.kind !== "group") return null;
  return g.children.find((c) => c !== id && layerPicture(s, c)) ?? null;
}
type Cv = OffscreenCanvas;
const feathered = (m: Cv, f: number): Cv => { if (!f) return m; const c = canvas(m.width, m.height), x = c.getContext("2d")!; x.filter = `blur(${f}px)`; x.drawImage(m, 0, 0); return c; };
// the layer shows its picture minus the mask (white = hidden): new textures for the shown picture and the mask
export async function bakeLayer(s: Scene, id: Id, src: Cv, mask: Cv, feather = 0): Promise<Scene> {
  const pic = layerPicture(s, id); if (!pic) return s; const n = pic.n, lm = lmaskOf(n);
  const empty = !mask.getContext("2d")!.getImageData(0, 0, mask.width, mask.height).data.some((v, i) => (i & 3) === 3 && v > 0);
  const textures = { ...(s.textures ?? {}) };
  for (const t of [n.fill?.type === "texture" ? n.fill.tex : null, lm?.mask]) if (t && t !== pic.src.id) delete textures[t];      // the old shown picture / mask
  if (empty) return { ...s, textures, nodes: { ...s.nodes, [id]: { ...n, fill: { ...n.fill!, tex: pic.src.id } as ShapeNode["fill"], extra: { ...n.extra, lmask: { ...(lm ?? { src: pic.src.id }), src: pic.src.id, mask: undefined, feather } } } } };
  const out = canvas(src.width, src.height), x = out.getContext("2d")!; x.drawImage(src, 0, 0); x.globalCompositeOperation = "destination-out"; x.drawImage(feathered(mask, feather), 0, 0);
  const shown: Texture = { id: uid("lm"), name: n.name + " (masked)", kind: "image", data: await toDataURL(out), w: src.width, h: src.height }, mt: Texture = { id: uid("lk"), name: n.name + " mask", kind: "image", data: await toDataURL(mask), w: src.width, h: src.height };
  textures[shown.id] = shown; textures[mt.id] = mt;
  return { ...s, textures, nodes: { ...s.nodes, [id]: { ...n, fill: { ...n.fill!, tex: shown.id } as ShapeNode["fill"], extra: { ...n.extra, lmask: { ...(lm ?? { src: pic.src.id }), src: pic.src.id, mask: mt.id, feather } } } } };
}
// Remove Background: what this layer shows (its picture minus its mask) is hidden in the parent's mask; both pictures are the same image
// at the same place (Duplicate Layer), so their pixels line up
export function cutFromParent(parentMask: Cv, src: Cv, childMask: Cv): Cv {
  const W = src.width, H = src.height, vis = canvas(W, H), x = vis.getContext("2d")!; x.drawImage(src, 0, 0); x.globalCompositeOperation = "destination-out"; x.drawImage(childMask, 0, 0);
  const pm = canvas(W, H), px = pm.getContext("2d")!; px.drawImage(parentMask, 0, 0);
  const d = x.getImageData(0, 0, W, H), o = px.getImageData(0, 0, W, H); for (let i = 3; i < d.data.length; i += 4) if (d.data[i] > 24) { o.data[i - 3] = o.data[i - 2] = o.data[i - 1] = 255; o.data[i] = Math.max(o.data[i], d.data[i]); }
  px.putImageData(o, 0, 0); return pm;
}

// ---------------- P3 step 3: Add Image to a bone (CTA: select the bone, ＋ Add Image, Keep Parent Transform) ----------------
// the new layer "<Bone>_Layer" goes to the TOP of the list (in front) and takes the bone + the bones below it in its layer (CTA's
// LArm_Layer holds LArm, LForearm, LHand). keep = Keep Parent Transform: the image fills the bone's layer's picture box (a PNG saved on
// the parent's canvas lands in place); off = at its own size (the parent's pixel scale), centred on the bone's joint.
const tOfAff = (m: Aff) => { const sx = Math.hypot(m[0], m[1]) || 1e-9; return { x: m[4], y: m[5], rot: (Math.atan2(m[1], m[0]) * 180) / Math.PI, sx, sy: (m[0] * m[3] - m[1] * m[2]) / sx }; };
function takeBones(s: Scene, charId: Id, boneId: string, layer: Id): Scene {
  const m = charMod(s, charId); if (!m) return s; const def = fbDef(m.p), b = def.bones.find((q) => q.id === boneId); if (!b) return s;
  const move = new Set([b.id]); let grew = true; while (grew) { grew = false; for (const q of def.bones) if (!move.has(q.id) && q.par && move.has(q.par) && q.l === b.l) { move.add(q.id); grew = true; } }
  return writeBP(s, charId, def.bones.map((q) => (move.has(q.id) ? { ...q, l: layer } : q)));
}
// crop = where the (trimmed) picture sat in the file it came from (owner 2026-12-10: the layer's box hugs the picture, not the empty canvas
// round it) - with Keep Parent Transform it still lands exactly where it was drawn
export interface Crop { x: number; y: number; W: number; H: number }
export function addImageToBone(s: Scene, charId: Id, boneId: string, tex: Texture & { kind: "image" }, keep: boolean, crop?: Crop): { scene: Scene; layer: Id } | null {
  let out = s; if (!isBoneChar(out.nodes[charId])) { if (!out.nodes[charId] || out.nodes[charId].kind === "group") return null; out = toCharGroup(out, charId).scene; }
  const m = charMod(out, charId), g = out.nodes[charId] as GroupNode; if (!m) return null; const b = fbDef(m.p).bones.find((q) => q.id === boneId); if (!b) return null;
  const par = b.l ? layerPicture(out, b.l) : null, id = uid("s");
  let geom: ShapeNode["geom"], t: ShapeNode["t"], fill: ShapeNode["fill"];
  const cr = crop ?? { x: 0, y: 0, W: tex.w, H: tex.h };
  if (keep && par) { const k = (par.n.fill as { scale: number }).scale / Math.max(1, cr.W), w = tex.w * k, h = tex.h * k, c = affApply(affOf(par.n.t), par.ox + cr.x * k + w / 2, par.oy + cr.y * k + h / 2);      // the parent's canvas = the file's canvas
    geom = { type: "rect", w, h }; t = { ...par.n.t, x: c[0], y: c[1] }; fill = { type: "texture", tex: tex.id, scale: w, angle: 0, ox: -w / 2, oy: -h / 2, bg: null, tint: "#ffffff", tintAmount: 0 }; }
  else { const k = par ? par.k : 1, w = tex.w * k, h = tex.h * k; geom = { type: "rect", w, h }; t = { x: b.h[0], y: b.h[1], rot: 0, sx: 1, sy: 1 }; fill = { type: "texture", tex: tex.id, scale: w, angle: 0, ox: -w / 2, oy: -h / 2, bg: null, tint: "#ffffff", tintAmount: 0 }; }
  const n = { id, kind: "shape", name: b.n + "_Layer", parent: charId, visible: true, locked: false, opacity: 1, depth: g.depth, t, geom, fill, stroke: null, extra: { lmask: { src: tex.id } } } as unknown as ShapeNode;
  out = { ...out, textures: { ...(out.textures ?? {}), [tex.id]: tex }, nodes: { ...out.nodes, [id]: n, [charId]: { ...(out.nodes[charId] as GroupNode), children: [...(out.nodes[charId] as GroupNode).children, id] } } };
  return { scene: takeBones(out, charId, boneId, id), layer: id };
}
// a scene object (a drawing, a picture, a group) onto a bone: it joins the character as that bone's layer, staying exactly where it is
export function objectToBone(s: Scene, charId: Id, boneId: string, objId: Id, world: (s: Scene, id: Id) => Aff): { scene: Scene; layer: Id } | null {
  let out = s; const o = out.nodes[objId]; if (!o || objId === charId) return null;
  for (let q = out.nodes[charId]; q; q = q.parent ? out.nodes[q.parent] : undefined!) if (q.id === objId) return null;      // not the character itself / one holding it
  if (!isBoneChar(out.nodes[charId])) { if (!out.nodes[charId] || out.nodes[charId].kind === "group") return null; out = toCharGroup(out, charId).scene; }
  const local = affMul(affInv(world(out, charId)), world(out, objId)), nodes = { ...out.nodes }, oldPar = o.parent;
  if (oldPar && nodes[oldPar]?.kind === "group") nodes[oldPar] = { ...(nodes[oldPar] as GroupNode), children: (nodes[oldPar] as GroupNode).children.filter((c) => c !== objId) };
  nodes[objId] = { ...o, parent: charId, t: tOfAff(local) }; nodes[charId] = { ...(nodes[charId] as GroupNode), children: [...(nodes[charId] as GroupNode).children.filter((c) => c !== objId), objId] };
  out = { ...out, nodes, root: oldPar ? out.root : out.root.filter((r) => r !== objId) };
  const m = charMod(out, charId); if (!m) return null;      // the prop rides the bone; the bone stays in its layer (it moved into the prop: the hand then stood still while the arm moved)
  out = { ...out, mods: (out.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, ride: JSON.stringify({ ...rideOf(q.p), [objId]: boneId }) } } : q)) };
  return { scene: out, layer: objId };
}
// P3 Launch (Layer Manager 🖼): the picture came back from an outside app (saved there) - it replaces what the layer shows. Same size =
// the same box; another size = the same pixel size, the picture's middle stays put (Photoshop's Canvas Size keeps the middle). What was
// edited is what the layer showed (its mask included), so the new picture is the layer's picture now (no mask left on it).
export function replaceLayerPicture(s: Scene, id: Id, tex: Texture & { kind: "image" }): Scene {
  const n = s.nodes[id]; if (!n || n.kind !== "shape" || n.fill?.type !== "texture" || n.geom.type !== "rect") return s;
  const f = n.fill, old = s.textures?.[f.tex], ow = Math.max(1, old?.w ?? tex.w), oh = Math.max(1, old?.h ?? tex.h), k = f.scale / ow;      // scene units per pixel
  const cx = f.ox + f.scale / 2, cy = f.oy + (f.scale * oh) / ow / 2, w = tex.w * k, h = tex.h * k, sx = w / (ow * k), sy = h / (oh * k), g = n.geom;
  const lm = lmaskOf(n), textures = { ...(s.textures ?? {}), [tex.id]: tex };
  const used = new Set<string>(); for (const q of Object.values(s.nodes)) { if (q.id === id) continue; if (q.kind === "shape" && q.fill?.type === "texture") used.add(q.fill.tex); const l = lmaskOf(q); if (l) { used.add(l.src); if (l.mask) used.add(l.mask); } }
  for (const t of [f.tex, lm?.src, lm?.mask]) if (t && t !== tex.id && !used.has(t)) delete textures[t];      // the old picture / mask (undo still has them)
  const node = { ...n, geom: { ...g, w: g.w * sx, h: g.h * sy }, fill: { ...f, tex: tex.id, scale: w, ox: cx - w / 2, oy: cy - h / 2 }, extra: { ...(n.extra ?? {}), lmask: { ...(lm?.from ? { from: lm.from } : {}), src: tex.id } } } as ShapeNode;
  return { ...s, textures, nodes: { ...s.nodes, [id]: node } };
}
