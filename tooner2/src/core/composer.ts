// 🧩 Composer (owner 2026-12-24: "continue with cartoon animator"): a character is put together from DRAWN parts, the way Cartoon
// Animator's Actor Composer does it - pick a head, a body, arms, hands, legs or feet from any other character and it replaces the part
// here. Nothing is generated: the part's own drawings (every view, its layers, sprites, 360 points, bends) come over as they are.
//   - A part hangs on a bone. Its drawing is kept in the BONE's space, so it sits on the same joint here in every view; it is sized by
//     the bone's length (an arm: the whole arm, shoulder to wrist).
//   - The skeleton, poses, library motions, keys and the 360 turn stay: they work on bones, not on drawings.
//   - The part takes the replaced part's place in the layer order of every view.
import { headSpot } from "./bodyMaker/scene";
import { deleteNodes, subtree, uid } from "./doc";
import { affApply, affInv, affMul, affOf, geomBox, worldAff, type Aff } from "./geom";
import { decomposeT } from "./head360";
import { geomToPaths } from "./paths";
import { boneMap } from "./boneMap";
import { noSlots, packCharacter, placeCharacter, shapesOf, type SavedChar } from "./myChars";
import { defaultExp, ensureFx, expList, featureLayer, FEATS, type Exp, type FFeat } from "./faceSetup";
import { drawnHead, drawnP, markLids, withOpenMouth } from "./faceDraw";
import type { FaceParams } from "./faceCreator";
import { makeVolume } from "./headVolMake";
import { engine } from "./faceCreator";
import { faceToLayers, fillFace, irisId, turnOnChar } from "./faceCreator/toScene";
import { ensure360 } from "./head360Edit";
import { applyRigs, bindPart, fitPart, partBind, restAt, rigHeight, rigOf, setRig, SLOTS, turnMode, type Rig, type RigPart, type Slot } from "./rig";
import { setOff } from "./views";
import { keepExps } from "./faceExpr";
import type { Sprite, SpriteItem, SpriteSet } from "./sprites";
import type { Id, Scene, SceneNode, ShapeNode } from "./types";

export type PartSlot = "head" | "body" | "arms" | "hands" | "legs" | "feet";
export const PART_SLOTS: { id: PartSlot; icon: string; label: string }[] = [
  { id: "head", icon: "🙂", label: "Head & hair" }, { id: "body", icon: "👕", label: "Body" }, { id: "arms", icon: "💪", label: "Arms" },
  { id: "hands", icon: "✋", label: "Hands" }, { id: "legs", icon: "👖", label: "Legs & hips" }, { id: "feet", icon: "👟", label: "Feet" },
];
const STD_SLOT: Record<string, PartSlot> = { hips: "legs", chest: "body", neck: "body", head: "head", uaR: "arms", faR: "arms", uaL: "arms", faL: "arms", haR: "hands", haL: "hands", thR: "legs", shR: "legs", thL: "legs", shL: "legs", ftR: "feet", ftL: "feet", toeR: "feet", toeL: "feet" };
const CHAIN: Partial<Record<string, string[]>> = { uaR: ["uaR", "faR"], uaL: ["uaL", "faL"], thR: ["thR", "shR"], thL: ["thL", "shL"], chest: ["chest"], hips: ["hips"] };
type G = SceneNode & { kind: "group"; children: Id[] };
const kidsOf = (s: Scene, id: Id): Id[] => (s.nodes[id]?.kind === "group" ? (s.nodes[id] as G).children : []);

// bone id -> its standard joint (uaR, thL...): the two characters' skeletons are matched by it
const stdOf = (r: Rig): Map<string, string> => new Map(Object.entries(boneMap(r)).filter(([, b]) => b).map(([std, b]) => [b, std]));
/** The parts of a character that belong to a slot (its rig parts, in drawing order). */
export function slotParts(s: Scene, charId: Id, slot: PartSlot): RigPart[] {
  const r = rigOf(s.nodes[charId]); if (!r) return []; const m = stdOf(r), order = kidsOf(s, charId);
  return r.parts.filter((p) => s.nodes[p.node] && STD_SLOT[m.get(p.bone) ?? ""] === slot).sort((a, b) => order.indexOf(a.node) - order.indexOf(b.node));
}
export const slotsOf = (s: Scene, charId: Id): PartSlot[] => PART_SLOTS.map((q) => q.id).filter((q) => slotParts(s, charId, q).length > 0);

/** Standing still, front view, no keys playing: the drawings as they were made (what a part is copied from). */
export const atRest = (s: Scene, charId: Id): Scene => applyRigs(setRig(s, charId, (r) => ({ ...r, view: 0, pitch: 0, pose: {}, sd: undefined, fw: {}, z: {}, vo: {}, root: undefined, pins: undefined, hx: 0, hy: 0, fv: {}, m3: undefined })));

const chainLen = (r: Rig, back: Record<string, string>, std: string): number => {
  let L = 0; for (const q of CHAIN[std] ?? [std]) { const b = r.bones.find((x) => x.id === back[q]); if (b) L += Math.max(...SLOTS.map((v) => restAt(b, v).len)); }
  return L;
};
// a part's own data in the rig, keyed by the part's (or a layer's) id
const ID_KEYS = ["a360", "sprite", "flip", "shape", "bh", "hf"] as const;

const mS0 = (r: Rig, p: RigPart) => stdOf(r).get(p.bone);

/** Puts the slot's parts of character `from` (in scene `src`) on character `to`. The part keeps its drawings; bones, motion and keys stay. */
export function swapParts(s0: Scene, to: Id, src0: Scene, from: Id, slot: PartSlot, opt: { skin?: boolean } = {}): Scene {
  const r0 = rigOf(s0.nodes[to]); if (!r0 || !rigOf(src0.nodes[from])) return s0;
  const made = slot === "head" ? faceOf(src0, from) : null; if (made) return putFace(s0, to, made);      // a Face Creator face is made again from its sliders, for this body
  const src1 = atRest(src0, from), src = { ...src1, nodes: noSlots(src1.nodes) }, rs = rigOf(src.nodes[from])!, take = slotParts(src, from, slot); if (!take.length) return s0;
  // legs drawn without a hips piece (they go up under a long top) leave this character's own hips where they are, in the new trousers' colour
  const stdT = stdOf(r0), hasHips = take.some((p) => mS0(rs, p) === "hips"), old = slotParts(s0, to, slot).filter((p) => hasHips || stdT.get(p.bone) !== "hips"), keptHips = slot === "legs" && !hasHips ? slotParts(s0, to, slot).filter((p) => stdT.get(p.bone) === "hips") : [];
  const oldIds = old.map((p) => p.node), mS = stdOf(rs), bS = boneMap(rs) as Record<string, string>, bT = boneMap(r0) as Record<string, string>;
  const usable = take.filter((p) => bT[mS.get(p.bone)!]); if (!usable.length) return s0;
  // ---- the copies: new ids; every reference between the part's own layers follows (masks, sprites, 360 points)
  const map = new Map<Id, Id>(); for (const p of usable) for (const q of subtree(src, p.node, [])) map.set(q, uid(src.nodes[q].kind === "group" ? "g" : "s"));
  const re = (v: unknown): unknown => typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(re) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, q]) => [map.get(k) ?? k, re(q)])) : v;
  const copy = <T,>(v: T): T => re(JSON.parse(JSON.stringify(v))) as T;
  const nodes: Record<Id, SceneNode> = {}; for (const q of map.keys()) { const n = copy(src.nodes[q]); nodes[n.id] = n; }
  for (const p of usable) nodes[map.get(p.node)!].parent = to;
  // ---- on this skeleton's bone: the same joint, sized by the bones
  // (head, hands and feet by the whole body's height - their bones are only stubs, drawn differently in every character; a body by the
  // spine, hips to neck: characters split it differently between the two bones)
  const up = (r: Rig, back: Record<string, string>) => chainLen(r, back, "chest") + chainLen(r, back, "hips");
  const sizeOf = (std: string): number => { if (slot === "head" || slot === "hands" || slot === "feet") { const a = rigHeight(rs), b = rigHeight(r0); return a > 1e-6 && b > 1e-6 ? b / a : 1; }
    if (slot === "body") { const a = up(rs, bS), b = up(r0, bT); return a > 1e-6 && b > 1e-6 ? b / a : 1; }
    const a = chainLen(rs, bS, std), b = chainLen(r0, bT, std); return a > 1e-6 && b > 1e-6 ? b / a : 1; };
  const parts: RigPart[] = usable.map((p) => {
    const std = mS.get(p.bone)!, k = sizeOf(std), K: Aff = [k, 0, 0, k, 0, 0], { fit: _f, adj, ...rest } = copy(p);
    void _f; const skin = rest.skin ? { ...rest.skin, bones: rest.skin.bones.map((b) => bT[mS.get(b) ?? ""]).filter((b): b is string => !!b) } : undefined;
    const zones = skin?.zones ? Object.fromEntries(Object.entries(skin.zones).map(([b, z]) => [bT[mS.get(b) ?? ""] ?? b, z])) : undefined;
    return { ...rest, bone: bT[std], bind: affMul(K, partBind(rs, p)), ...(adj ? { adj } : {}), ...(skin ? { skin: { ...skin, ...(zones ? { zones } : {}) } } : {}) };
  });
  // ---- which new part stands for which old one (same bone, in order): it takes that one's layer place and keys
  // (the same name first - head to head, hair_back to hair_back; else the biggest of each bone)
  const twin = new Map<Id, Id>(), done = new Set<Id>(), big = (s: Scene | null, id: Id) => { let a = 0; for (const q of s ? subtree(s, id, []) : []) { const n = s!.nodes[q]; if (n.kind === "shape") a = Math.max(a, area(n)); } return a; };
  for (const p of parts) { const o = old.find((q) => q.bone === p.bone && !twin.has(q.node) && s0.nodes[q.node].name.toLowerCase() === nodes[p.node].name.toLowerCase()); if (o) { twin.set(o.node, p.node); done.add(p.node); } }
  for (const b of new Set(parts.map((p) => p.bone))) { const mine = parts.filter((p) => p.bone === b), its = old.filter((q) => q.bone === b); if (!its.length || mine.some((p) => done.has(p.node))) continue;
    const at = { nodes } as unknown as Scene; mine.sort((x, y) => big(at, y.node) - big(at, x.node)); its.sort((x, y) => big(s0, y.node) - big(s0, x.node)); twin.set(its[0].node, mine[0].node); }
  // the counterpart of a part of the source character on this one (for a part that has no old one here: it goes next to its neighbour)
  const there = (id: Id): Id | null => { if (map.has(id)) return map.get(id)!; const p = rs.parts.find((q) => q.node === id), b = p && bT[mS.get(p.bone) ?? ""]; return (b && r0.parts.find((q) => q.bone === b && !oldIds.includes(q.node))?.node) || null; };
  const place = (list: Id[], srcList: Id[]): Id[] => {
    const out = list.map((q) => twin.get(q) ?? q).filter((q) => !oldIds.includes(q)), mine = srcList.filter((q) => map.has(q));
    for (const q of mine) { const n = map.get(q)!; if (out.includes(n)) continue;
      const i = srcList.indexOf(q); let at = 0;
      for (let k = i - 1; k >= 0; k--) { const t = there(srcList[k]), j = t ? out.indexOf(t) : -1; if (j >= 0) { at = j + 1; break; } }
      out.splice(at, 0, n); }
    return out;
  };
  const kids = place(kidsOf(s0, to), kidsOf(src, from));
  let sc = deleteNodes(s0, oldIds);
  const gone = new Set<Id>(); for (const q of oldIds) subtree(s0, q, []).forEach((x) => gone.add(x));
  sc = { ...sc, nodes: { ...sc.nodes, ...nodes, [to]: { ...(sc.nodes[to] as G), children: kids } } };
  const merge = <T,>(a?: Record<string, T>, b?: Record<string, T>) => (b ? { ...b, ...(a ?? {}) } : a);
  sc = { ...sc, textures: merge(s0.textures, src0.textures), lib: merge(s0.lib, src0.lib), fonts: merge(s0.fonts, src0.fonts) };
  // ---- the rig: the new parts, their order in every view, their own settings
  sc = setRig(sc, to, (r) => {
    const q: Rig = { ...r, parts: [...r.parts.filter((p) => !gone.has(p.node)), ...parts] };
    const slots = SLOTS.filter((v) => r.order?.[v] || rs.order?.[v]);
    if (slots.length) q.order = Object.fromEntries(slots.map((v) => [v, place(r.order?.[v] ?? kidsOf(s0, to), rs.order?.[v] ?? kidsOf(src, from))])) as Partial<Record<Slot, Id[]>>;
    for (const k of ID_KEYS) { const mine = Object.entries((r[k] ?? {}) as Record<Id, unknown>).filter(([id]) => !gone.has(id)), its = Object.entries((rs[k] ?? {}) as Record<Id, unknown>).filter(([id]) => map.has(id)).map(([id, v]) => [map.get(id)!, copy(v)] as [Id, unknown]), all = [...mine, ...its];
      (q as unknown as Record<string, unknown>)[k] = all.length ? Object.fromEntries(all) : undefined; }
    const clip: Partial<Record<Slot, Record<Id, import("./rig").ViewClip>>> = {};
    for (const v of SLOTS) { const m: Record<Id, import("./rig").ViewClip> = {}; for (const [id, c] of Object.entries(r.clip?.[v] ?? {})) if (!gone.has(id) && !gone.has(c.by)) m[id] = c;
      for (const [id, c] of Object.entries(rs.clip?.[v] ?? {})) if (map.has(id) && map.has(c.by)) m[map.get(id)!] = copy(c); if (Object.keys(m).length) clip[v] = m; }
    q.clip = Object.keys(clip).length ? clip : undefined;
    if (r.vt || rs.vt) { const vt: NonNullable<Rig["vt"]> = {}; for (const [k, o] of Object.entries(r.vt ?? {})) for (const [id, v] of Object.entries(o)) if (!gone.has(id)) (vt[k] ??= {})[id] = v; for (const [k, o] of Object.entries(rs.vt ?? {})) for (const [id, v] of Object.entries(o)) if (map.has(id)) (vt[k] ??= {})[map.get(id)!] = { ...v }; q.vt = Object.keys(vt).length ? vt : undefined; }
    if (q.a3ed && gone.has(q.a3ed.part)) q.a3ed = undefined;
    if (slot === "head") { q.h360 = rs.h360 && map.has(rs.h360.frame) ? copy(rs.h360) : undefined; q.fx = rs.fx && map.has(rs.fx.frame) ? copy(rs.fx) : undefined; q.fv = q.fx ? r.fv : undefined; }
    if (rs.headViews && slot === "head") q.headViews = true;
    return q;
  });
  // ---- keys that name the part (fingers, sprites, flips): on to the new one
  const tr = sc.anim?.tracks[to];
  if (tr && twin.size) { const out: typeof tr = {}; for (const [k, v] of Object.entries(tr)) { let kk = k; for (const [a, b] of twin) kk = kk.split(a).join(b); out[kk] = v; } sc = { ...sc, anim: { ...sc.anim!, tracks: { ...sc.anim!.tracks, [to]: out } } }; }
  if (opt.skin !== false) { const a = skinOf(src, from), b = skinOf(s0, to); if (a && b) for (const p of parts) sc = tintSkin(sc, to, p.node, a, b); }
  if (keptHips.length) { const leg = biggest(parts.flatMap((p) => shapesIn(sc, p.node))); if (leg) for (const h of keptHips) { const was = biggest(shapesIn(sc, h.node)); if (was) sc = recolorPart(sc, to, h.node, (c) => (c.toLowerCase() === was ? leg : c)); } }
  return applyRigs(sc);
}

// ---- faces: made in the Face Creator (owner 2026-12-24: "when we have face generator why ... keep using faces of different charactor") ----
const FC_NAME = "head";
/** Its head was put on by the Composer (sized for this body): the Face Creator's ✔ Put on uses putFace for it too. */
export const hasPutFace = (s: Scene, charId: Id): boolean => slotParts(s, charId, "head").some((p) => !!(s.nodes[p.node].extra as { cmpFace?: unknown } | undefined)?.cmpFace);
/** The face on this character, if it was made in the Face Creator. */
export const faceOf = (s: Scene, charId: Id): FaceParams | null => { const h = slotParts(s, charId, "head").map((p) => s.nodes[p.node]).find((n) => (n.extra as { faceCreator?: unknown } | undefined)?.faceCreator); return h ? (h.extra as unknown as { faceCreator: FaceParams }).faceCreator : null; };
// where the face goes on this character (its own space, front view): the face made here before, else the old head's face without its hair, else the head bone
function faceSpot(s: Scene, charId: Id): { x: number; chin: number; w: number } {
  const r = rigOf(s.nodes[charId])!, inv = affInv(worldAff(s, s.nodes[charId], false)), heads = slotParts(s, charId, "head").map((p) => p.node);
  const kept = heads.map((q) => (s.nodes[q].extra as { cmpFace?: { x: number; chin: number; w: number } } | undefined)?.cmpFace).find(Boolean); if (kept) return kept;
  if (!heads.length) { const b = headSpot(s, charId); if (b) return b; }      // a body of the Body Creator: its neck says where the chin goes
  let best: { x0: number; y0: number; x1: number; y1: number } | null = null, a = 0;
  for (const h of heads) for (const q of subtree(s, h, [])) { const n = s.nodes[q]; if (n.kind !== "shape" || n.geom.type === "text" || !n.visible || !(n.parent && (/^(face|skin)$/i.test(s.nodes[n.parent].name) || /^(face|skin)/i.test(n.name)))) continue;
    const b = geomBox(n.geom), M = affMul(inv, worldAff(s, n, false)), P = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => affApply(M, x, y)), X = P.map((p) => p[0]), Y = P.map((p) => p[1]), box = { x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }, A = (box.x1 - box.x0) * (box.y1 - box.y0); if (A > a) { a = A; best = box; } }
  if (isStick(s, charId)) { const b = heads.length ? heads.flatMap((h) => shapesIn(s, h).filter((n) => n.visible).map((n) => { const g = geomBox(n.geom), M = affMul(inv, worldAff(s, n, false)), p = affApply(M, g.x0, g.y0), q = affApply(M, g.x1, g.y1); return { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) }; })).sort((p, q) => (q.x1 - q.x0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.y1 - p.y0))[0] : undefined; if (b) return { x: (b.x0 + b.x1) / 2, chin: b.y1 + (b.y1 - b.y0) * 0.06, w: (b.x1 - b.x0) * 0.95 }; }      // the stick head's circle
  if (best) return { x: (best.x0 + best.x1) / 2, chin: best.y1, w: best.x1 - best.x0 };
  const hb = r.bones.find((b) => b.role === "head"), H = rigHeight(r), t = hb ? restAt(hb, 0) : { x: 0, y: -H * 0.85, len: H * 0.15 }; return { x: t.x, chin: t.y, w: t.len * 0.8 };
}
// the back of the head (seen from 3/4 back and back): the Face Creator draws a front, so the skull, the ears and the hair's own outline
// (cap + long hair, one shape, no fringe) are put together from its layers; a hat and horns come along
const NO_BACK = new Set(["ponytail", "pigtails", "bun", "man bun", "double buns", "side braid"]);      // (their tails and buns are pieces of their own)
function backOfHead(s: Scene, hid: Id, bid: Id, P: FaceParams, vol = false): Record<Id, SceneNode> {
  const out: Record<Id, SceneNode> = {}, layer = (n: string) => kidsOf(s, hid).find((q) => s.nodes[q].name === n), kids: Id[] = [], T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  const put = (name: string, d: string, fill: string | null, stroke: ShapeNode["stroke"]) => { const id = uid("s"); out[id] = { id, kind: "shape", name, parent: bid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, geom: { type: "path", d }, fill: fill ? { type: "solid", color: fill } : null, stroke } as ShapeNode; kids.push(id); };
  const copy = (id: Id) => { const map = new Map(subtree(s, id, []).map((q) => [q, uid("s")])), re = (v: unknown): unknown => typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(re) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, q]) => [k, re(q)])) : v; for (const [a, b] of map) out[b] = { ...(re(JSON.parse(JSON.stringify(s.nodes[a]))) as SceneNode), ...(a === id ? { parent: bid } : {}) }; kids.push(map.get(id)!); };
  const face = layer("Face"), skin = face && kidsOf(s, face).map((q) => s.nodes[q]).find((n): n is ShapeNode => n.kind === "shape" && n.name === "Skin"); if (!skin) return out;
  const b = geomBox(skin.geom), W = b.x1 - b.x0, H = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, f = (v: number) => +v.toFixed(2), col = (q: ShapeNode["fill"], d: string) => (q?.type === "solid" ? q.color.slice(0, 7) : q && "stops" in q ? q.stops[Math.floor(q.stops.length / 2)].color.slice(0, 7) : d);
  const fl = shapesIn(s, face!).filter((n) => n.stroke && !(n.extra as { isMask?: boolean } | undefined)?.isMask && n.stroke.width < W * 0.08).sort((x, y) => y.stroke!.width - x.stroke!.width)[0]?.stroke, lw = ((0.4 + Number(P.outline ?? 0.45) * 2.6) * W) / (200 * (Number(P.faceW) || 1)),      // the Face Creator's own outline width (its face is 200 wide)
    own = (k: string, d: string) => (typeof P[k] === "string" && rgb(P[k]) ? (P[k] as string).slice(0, 7) : d), sk = own("skin", col(skin.fill, "#eebd97")), line = P.lineCol === "black" ? "#1a1418" : fl?.color?.slice(0, 7) ?? skin.stroke?.color ?? hex(rgb(sk)!.map((v) => v * 0.55));
  // a skull `r` wider than the face, from its top down to `to` (part of the face's height), closed with a soft round
  const skull = (r: number, to: number, round: number) => { const x0 = b.x0 - r, x1 = b.x1 + r, y0 = b.y0 - r, my = b.y0 + H * 0.42, y1 = b.y0 + H * to, k = 0.5523, hw = (x1 - x0) / 2, bw = hw * 0.72;
    return `M ${f(cx)} ${f(y0)} C ${f(cx + hw * k)} ${f(y0)} ${f(x1)} ${f(my - (my - y0) * k)} ${f(x1)} ${f(my)} C ${f(x1)} ${f(my + (y1 - my) * 0.6)} ${f(cx + bw + hw * 0.12)} ${f(y1)} ${f(cx + bw)} ${f(y1)} Q ${f(cx)} ${f(y1 + H * round)} ${f(cx - bw)} ${f(y1)} C ${f(cx - bw - hw * 0.12)} ${f(y1)} ${f(x0)} ${f(my + (y1 - my) * 0.6)} ${f(x0)} ${f(my)} C ${f(x0)} ${f(my - (my - y0) * k)} ${f(cx - hw * k)} ${f(y0)} ${f(cx)} ${f(y0)} Z`; };
  for (const n of ["Ear L", "Ear R"]) { const e = layer(n); if (e) copy(e); }
  put("Back of head", skull(0, 0.9, 0.06), sk, { color: line, width: lw });
  const solid = (id: Id | undefined) => (id ? shapesIn(s, id).filter((n) => n.fill?.type === "solid" && !(n.extra as { isMask?: boolean } | undefined)?.isMask && n.geom.type === "path") : []);
  const front = solid(layer("Hair front")), back = solid(layer("Hair back"));
  if (front.length || back.length) {
    const top = Math.max(0, ...front.map(area)), main = front.filter((n) => area(n) > top * 0.3), bt = Math.max(0, ...back.map(area)), long = vol && NO_BACK.has(String(P.hairStyle)) ? [] : back.filter((n) => area(n) > bt * 0.5).slice(0, 1);
    const hc = own("hairCol", "#4a3022"), dark = P.lineCol === "black" ? line : hex(rgb(hc)!.map((v) => v * 0.55)), ds = [skull(W * 0.03, 0.74, 0.05), ...[...main, ...long].map((n) => (n.geom as { d: string }).d)];
    for (const d of ds) put("Hair outline", d, dark, { color: dark, width: lw * 2 });
    for (const d of ds) put("Hair", d, hc, null);
    const low = Math.max(b.y0 + H * 0.66, ...long.map((n) => geomBox(n.geom).y1 - H * 0.12));      // a few strands from the crown down
    for (const [u, e] of [[-0.3, 0.86], [-0.1, 1], [0.12, 0.97], [0.32, 0.84]]) { const x = cx + W * u, y0 = b.y0 + H * 0.16, y1 = y0 + (low - y0) * e; put("Strand", `M ${f(cx + W * u * 0.35)} ${f(y0)} C ${f(cx + W * u * 0.9)} ${f(y0 + (y1 - y0) * 0.25)} ${f(x + W * u * 0.18)} ${f(y0 + (y1 - y0) * 0.6)} ${f(x)} ${f(y1)}`, null, { color: hex(rgb(hc)!.map((v) => v * 0.78)), width: lw * 0.9 }); }
  }
  for (const n of ["Hat", "Horns"]) { const e = layer(n); if (e) copy(e); }
  out[bid] = { id: bid, kind: "group", name: "head_back", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { ...s.nodes[hid].t }, children: kids } as SceneNode;
  return out;
}
// the head from the side and from 3/4 back (owner 2026-12-30: "the face is also just looking at front"): drawn from the same settings
// (faceCreator/parts/side.ts), with the front's own eye, brow, mouth and ear put in their place there; `twin` = what follows what
function sideOfHead(s: Scene, hid: Id, id: Id, P: FaceParams, width: number, view: "side" | "back34", neck?: { w: number; top: number; line: number; col: string } | null): { nodes: Record<Id, SceneNode>; twin: Record<Id, [Id, number]>; textures: Scene["textures"] } {
  const E = engine(), [wide, mid] = faceWide(P), k = width / wide, L = faceToLayers(P, id, width, 0, { view, ...(neck ? { neck: [neck.w / k, neck.top / k + mid] as [number, number], neckW: neck.line / k, neckCol: neck.col } : {}) }), at = view === "side" ? E.sideSpots(P) : E.back34Spots(P), nodes = L.nodes, twin: Record<Id, [Id, number]> = {};
  const named = (n: string) => L.kids.find((q) => nodes[q].name === n), face = named("Face"), skin = face && kidsOf({ nodes } as Scene, face).find((q) => nodes[q].name === "Skin");
  // one of the front's layers, copied (the same pieces inside, so its expressions fit), narrowed and moved to `x`
  const take = (name: string, spot: { x: number; sx: number }, cut: boolean): Id[] => kidsOf(s, hid).filter((q) => s.nodes[q].name === name).map((q) => {
    const map = new Map(subtree(s, q, []).map((a) => [a, uid("s")])), re = (v: unknown): unknown => typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(re) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([a, b]) => [map.get(a) ?? a, re(b)])) : v;
    const b = boxOf(s, q); for (const [a, c] of map) { const n = re(JSON.parse(JSON.stringify(s.nodes[a]))) as SceneNode, ex = { ...((n.extra as object) ?? {}) } as Record<string, unknown>; delete ex.vclip; if (a === q) { n.parent = id; delete ex.mask; if (cut && skin) ex.mask = { id: skin, mode: "alpha", invert: false }; const cx = (b.x0 + b.x1) / 2; n.t = decomposeT(affMul([spot.sx, 0, 0, 1, spot.x * k - cx * spot.sx, 0], affOf(n.t))); }
      n.extra = (Object.keys(ex).length ? ex : undefined) as never; nodes[c] = n; if (view === "side") twin[a] = [c, spot.sx]; }
    return map.get(q)!; });
  const put = new Map<string, Id[]>(), after = (n: string, ids: Id[]) => put.set(n, [...(put.get(n) ?? []), ...ids]);
  if (view === "side") { after("Nose", [...take("Mouth", at.mouth, true), ...take("Eye L", at.eye, true), ...take("Iris L", at.eye, true), ...take("Brow L", at.brow, true)]); }
  if (!at.ear.hide) after("Hair front", take("Ear L", at.ear, false));
  const order = ["Hair back", "Face", "Hair fall", "Marks", "Nose", "Beard", "Moustache", ...(view === "back34" ? ["Hair strands", "Hair front"] : ["Hair front", "Hair strands"]), "Hair tail", "Glasses", "Hat", "Horns"], kids: Id[] = [];
  for (const n of [...order, ...L.names.filter((q) => !order.includes(q))]) { for (const q of L.kids) if (nodes[q].name === n) kids.push(q); kids.push(...(put.get(n) ?? [])); }
  nodes[id] = { id, kind: "group", name: view === "side" ? "head_side" : "head_back34", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { ...s.nodes[hid].t }, children: kids } as SceneNode;
  return { nodes, twin, textures: Object.fromEntries(L.textures.map((t) => [t.id, t])) };
}
// the front face's width and its middle's height in the Face Creator's own units; a layer's box in the head's space
const faceWide = (P: FaceParams): [number, number] => { const D = (engine().render(P, { id: "fw" }).G as { dense: [number, number][] }).dense, X = D.map((q) => q[0]), Y = D.map((q) => q[1]); return [Math.max(...X) - Math.min(...X), (Math.max(...Y) + Math.min(...Y)) / 2]; };
// the body's own neck, seen from the front, in the head's space: half its width, its top, its line (null: none drawn)
function neckOf(s: Scene, charId: Id, hid: Id): { w: number; top: number; line: number; col: string } | null {
  const p = kidsOf(s, charId).find((q) => /^neck/i.test(s.nodes[q].name)); if (!p) return null; const H = s.nodes[hid].t, b = boxOf(s, p), n = shapesIn(s, p).find((q) => q.stroke) ?? null; if (!Number.isFinite(b.x0)) return null;
  const up = shapesIn(s, p).filter((q) => q.fill).flatMap((q) => { const W = affMul(affInv(worldAff(s, s.nodes[charId], false)), worldAff(s, q, false)); return geomToPaths(q.geom).flatMap((t) => t.nodes.map((v) => affApply(W, v.x, v.y))); }).filter((v) => v[1] < b.y0 + (b.y1 - b.y0) * 0.5).map((v) => v[0]);      // (its upper half: a neck widens into the shoulders)
  return { w: up.length > 1 ? (Math.max(...up) - Math.min(...up)) / 2 : (b.x1 - b.x0) / 2, top: b.y0 - H.y, line: n?.stroke?.width ?? 0.8, col: n?.stroke?.color ?? "#1a1418" };
}
const boxOf = (s: Scene, id: Id) => { const inv = affInv(worldAff(s, s.nodes[s.nodes[id].parent!], false)); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const n of shapesIn(s, id)) { if ((n.extra as { isMask?: boolean } | undefined)?.isMask || n.fill?.type === "solid" && /00$/.test(n.fill.color) && n.fill.color.length > 7) continue; const b = geomBox(n.geom), M = affMul(inv, worldAff(s, n, false)); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const q = affApply(M, x, y); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } } return { x0, x1, y0, y1 }; };
/** The head's side and 3/4 back drawings, put beside its front and back (each shows round its own angle, half way to the next). */
function addSideHeads(s0: Scene, charId: Id, hid: Id, P: FaceParams, width: number, hb: string, size: number): Scene {
  let sc = s0; const sid = uid("fcside"), kid = uid("fcb34"), nk = neckOf(sc, charId, hid), A = sideOfHead(sc, hid, sid, P, width, "side", nk), B = sideOfHead(sc, hid, kid, P, width, "back34", nk);
  const ins = (l: Id[]) => l.flatMap((q) => (q === hid ? [hid, sid, kid] : [q]));
  sc = { ...sc, textures: { ...(sc.textures ?? {}), ...A.textures, ...B.textures }, nodes: { ...sc.nodes, ...A.nodes, ...B.nodes, [sid]: { ...A.nodes[sid], parent: charId }, [kid]: { ...B.nodes[kid], parent: charId }, [charId]: { ...(sc.nodes[charId] as G), children: ins(kidsOf(sc, charId)) } } };
  sc = setRig(sc, charId, (r) => { let vt = r.vt; const V = ["0:0", "45:0", "90:0", "135:0", "180:0"], heads = slotParts(sc, charId, "head").map((p) => p.node), back = heads.find((q) => sc.nodes[q].name === "head_back"), show = (q: Id, on: string[]) => { for (const v of V) vt = setOff(vt, v, q, { h: on.includes(v) ? 0.001 : 1 }); };
    for (const q of heads) if (q !== back && q !== sid && q !== kid) show(q, ["0:0", "45:0"]); if (back) show(back, ["180:0"]); show(sid, ["90:0"]); show(kid, ["135:0"]);
    return { ...r, vt, fx: r.fx && { ...r.fx, twin: A.twin }, order: r.order && (Object.fromEntries(Object.entries(r.order).map(([v, l]) => [v, ins(l!)])) as Rig["order"]) }; });
  for (const q of [sid, kid]) { sc = bindPart(sc, charId, q, hb); if (size !== 1) sc = fitPart(sc, charId, q, { x: 0, y: 0, r: 0, s: size }); }
  return sc;
}
/** The head as a volume (core/headVol.ts): one part that turns smoothly all the way round, in place of a front, a side and two backs. */
function volumeHead(s0: Scene, charId: Id, hid: Id, P: FaceParams, width: number): Scene | null {
  const heads = slotParts(s0, charId, "head").map((p) => p.node), nm = (n: string) => heads.find((q) => s0.nodes[q].name === n), bid = nm("head_back"), hairB = nm("hair_back"), old = [nm("head_side"), nm("head_back34"), bid].filter((q): q is Id => !!q);
  const r = makeVolume(s0, P, width, { hid, bid, hairB, neck: neckOf(s0, charId, hid) }); if (!r) return null; let sc = r.scene; if (hairB && !sc.nodes[hairB]) old.push(hairB); sc = deleteNodes(sc, old.filter((q) => sc.nodes[q])); const gone = new Set(old), mine = new Set([...old, hid, ...(hairB ? [hairB] : [])]), keep = (l: Id[]) => l.filter((q) => !gone.has(q));
  sc = { ...sc, nodes: { ...sc.nodes, [charId]: { ...(sc.nodes[charId] as G), children: keep(kidsOf(sc, charId)) } } };
  return setRig(sc, charId, (q) => ({ ...q, parts: q.parts.filter((p) => !gone.has(p.node)), order: q.order && (Object.fromEntries(Object.entries(q.order).map(([v, l]) => [v, keep(l!)])) as Rig["order"]), vt: q.vt && Object.fromEntries(Object.entries(q.vt).map(([v, o]) => [v, Object.fromEntries(Object.entries(o).filter(([id]) => !mine.has(id)))])), fx: q.fx && { ...q.fx, twin: undefined }, h360: { layout: "full", frame: hid, pts: {}, vol: r.vol } }));
}
/** A character made before its head was a volume (a front only, or a front, a side and two backs): it gets one, its pose, view and keys
 *  stay. Not when its face has 360 points of your own: those rule. `only` = just this one. */
export function sideHeadsToo(s0: Scene, only?: Id): Scene {
  let out = s0; for (const id of only ? [only] : Object.keys(s0.nodes)) { const r = rigOf(s0.nodes[id]), hb = r && boneMap(r).head; if (!r || !hb || r.headViews || r.h360?.vol || r.h360?.fix) continue; const heads = slotParts(s0, id, "head"), nm = (n: string) => heads.find((p) => s0.nodes[p.node].name === n), h = nm(FC_NAME), P = h && (s0.nodes[h.node].extra as { faceCreator?: FaceParams } | undefined)?.faceCreator, old = nm("head_back"); if (!h || !P || !old || ownTurn(P)) continue;
    const ex = s0.nodes[h.node].extra as { cmpFace?: { w: number }; fcW?: number }, w = ex.cmpFace?.w ?? ex.fcW; if (!w) continue;
    try { let sc = atRest(out, id); const back = backOfHead(sc, h.node, old.node, P, true); if (back[old.node]) { const kids = kidsOf({ ...sc, nodes: back } as Scene, old.node); for (const c of kids) back[c] = { ...back[c], parent: old.node }; const gone = new Set(kidsOf(sc, old.node)); sc = deleteNodes(sc, [...gone]); sc = { ...sc, nodes: { ...sc.nodes, ...back, [old.node]: { ...(sc.nodes[old.node] as G), children: kids } } }; }
      const v = volumeHead(sc, id, h.node, P, w); if (v) out = applyRigs(setRig(v, id, (q) => ({ ...q, view: r.view, pitch: r.pitch, pose: r.pose, fw: r.fw, z: r.z, vo: r.vo, root: r.root, pins: r.pins, m3: r.m3, hx: r.hx, hy: r.hy, fv: r.fv, lip: r.lip }))); } catch (e) { console.warn("a head as a volume", e); } }
  return out;
}
/** Characters made before the expressions were drawn (core/faceDraw.ts): their mouth gets its open drawing, every expression nobody changed is
 *  drawn from now on; expressions you made yourself stay. Round eyes get their lids: that face is put on again (its keys stay). */
export function drawnFacesToo(s0: Scene): Scene {
  let out = s0; for (const id of Object.keys(s0.nodes)) { const r = rigOf(s0.nodes[id]), fx = r?.fx, hid = fx?.frame, H = hid ? s0.nodes[hid] : undefined, P = drawnHead(H); if (!r || !fx || !hid || !P || H?.kind !== "group" || Object.values(fx.exp).some((l) => Object.values(l!).some((e) => e.draw))) continue;
    try { const own = JSON.stringify(Object.keys(fx.exp).map((f) => Object.entries(fx.exp[f as FFeat]!).filter(([e, x]) => JSON.stringify(x) !== JSON.stringify(defaultExp(s0, id, hid, f as FFeat, e, true))))) !== JSON.stringify(Object.keys(fx.exp).map(() => []));
      if (drawnP(P) !== P && !own) { const at = (H.extra as { cmpFace?: { x: number; chin: number; w: number } }).cmpFace; if (at) { out = setRig(putFace(out, id, P, at), id, (q) => ({ ...q, fv: r.fv, lip: r.lip })); continue; } }
      const w = (H.extra as { fcW: number }).fcW; let sc = withOpenMouth(out, hid, P, w); const fresh = Object.keys(sc.nodes).filter((q) => !out.nodes[q] && sc.nodes[q].kind === "shape"), exp: typeof fx.exp = {};
      for (const f of FEATS) { if (!featureLayer(sc, id, f)) continue; const was = fx.exp[f] ?? {}, m: Record<string, Exp> = {}; for (const e of expList(fx, f)) m[e] = was[e] && JSON.stringify(was[e]) !== JSON.stringify(defaultExp(s0, id, hid, f, e, true)) ? was[e] : { layers: {}, draw: 1 }; exp[f] = m; }
      sc = setRig(sc, id, (q) => ({ ...q, fx: { ...fx, exp }, ...(q.h360?.vol ? { h360: { ...q.h360, vol: { ...q.h360.vol, el: { ...q.h360.vol.el, ...Object.fromEntries(fresh.map((k) => [k, { k: "m" as const }])) } } } } : {}) })); out = applyRigs(sc); } catch (e) { console.warn("drawn expressions", e); } }
  return out;
}
/** Faces made before the iris was a layer of its own inside the eye ("Iris L / R" in the 360 turn): their iris, pupil and shine go into
 *  that group. Nothing looks different and every shape keeps its id. */
export function irisLayersToo(s0: Scene): Scene {
  let nodes: Scene["nodes"] | null = null;
  for (const H of Object.values(s0.nodes)) { const x = H.extra as { faceCreator?: FaceParams; fcWhat?: string } | undefined; if (!x?.faceCreator || H.kind !== "group" || (s0.nodes[irisId(H.id, "L")] && s0.nodes[irisId(H.id, "R")])) continue;
    try { const L = faceToLayers(x.fcWhat === "features" ? x.faceCreator : drawnP(x.faceCreator), H.id, 100);
      for (const sd of ["L", "R"]) { const gid = irisId(H.id, sd), g = L.nodes[gid], N = nodes ?? s0.nodes; if (g?.kind !== "group" || N[gid]) continue; const kids = g.children.filter((c) => N[c]), up = kids.length ? N[kids[0]].parent : null, P = up ? N[up] : undefined;
        if (!kids.length || P?.kind !== "group" || kids.some((c) => N[c].parent !== up)) continue; const at = P.children.indexOf(kids[0]), rest = P.children.filter((c) => !kids.includes(c)); rest.splice(Math.min(at, rest.length), 0, gid);
        nodes ??= { ...s0.nodes }; nodes[gid] = { ...g, parent: up, children: kids } as SceneNode; nodes[up!] = { ...P, children: rest } as SceneNode; for (const c of kids) nodes[c] = { ...nodes[c], parent: gid } as SceneNode; } } catch (e) { console.warn("the iris of an older face", e); } }
  return nodes ? { ...s0, nodes } : s0;
}
/** the face has 360 points of its own (made in the Face Creator's 360 turn) */
const ownTurn = (P: FaceParams) => !!Object.keys((P.turn as { ed?: object } | undefined)?.ed ?? {}).length;
/** Puts a Face Creator face on the character as its whole head (named layers that turn in 360); the body takes the face's skin colour. */
export function putFace(s0: Scene, charId: Id, P: FaceParams, spot?: { x: number; chin: number; w: number }): Scene {
  let sc = atRest(s0, charId); const r0 = rigOf(sc.nodes[charId]); if (!r0) return s0; const hb = boneMap(r0).head; if (!hb) return s0;
  const at = spot ?? faceSpot(sc, charId), old = slotParts(sc, charId, "head"), size = old[0]?.fit?.s ?? 1, skin0 = skinOf(sc, charId), main = old.find((p) => /^head$/i.test(sc.nodes[p.node].name)) ?? old[old.length - 1], hid = uid("fchead");
  const gone = new Set(old.map((p) => p.node)), swap = (l: Id[]): Id[] => { const o = main && l.includes(main.node) ? l.map((q) => (q === main.node ? hid : q)) : [...l, hid]; return o.filter((q) => !gone.has(q)); }, kids = swap(kidsOf(sc, charId));
  sc = deleteNodes(sc, [...gone]);
  sc = { ...sc, nodes: { ...sc.nodes, [hid]: { id: hid, kind: "group", name: FC_NAME, parent: charId, visible: true, locked: false, opacity: 1, depth: 1, t: { x: at.x, y: at.chin, rot: 0, sx: 1, sy: 1 }, children: [], extra: { cmpFace: at } } as unknown as SceneNode, [charId]: { ...(sc.nodes[charId] as G), children: kids } } };
  sc = fillFace(sc, hid, drawnP(P), "head", at.w); sc = { ...sc, nodes: { ...sc.nodes, [hid]: { ...sc.nodes[hid], extra: { ...(sc.nodes[hid].extra as object), faceCreator: { ...P } } } as SceneNode } }; sc = markLids(withOpenMouth(sc, hid, P, at.w), hid, P, at.w);
  // the chin where the old one was (the layers are made round the face's middle)
  const face = kidsOf(sc, hid).find((q) => sc.nodes[q].name === "Face"), skinShape = face && kidsOf(sc, face).map((q) => sc.nodes[q]).find((n): n is ShapeNode => n.kind === "shape" && n.name === "Skin"), down = skinShape ? geomBox(skinShape.geom).y1 : at.w * 0.6;
  sc = { ...sc, nodes: { ...sc.nodes, [hid]: { ...sc.nodes[hid], t: { ...sc.nodes[hid].t, y: at.chin - down } } } };
  sc = setRig(sc, charId, (r) => ({ ...r, parts: r.parts.filter((p) => !gone.has(p.node)), order: r.order && (Object.fromEntries(Object.entries(r.order).map(([v, l]) => [v, swap(l!)])) as Rig["order"]), turn: turnMode(r), headViews: undefined, h360: undefined, fx: undefined, fv: undefined }));
  // long hair behind the body from the front; from behind the face gives way to the back of the head (drawn from the same layers)
  const bid = uid("fcback"), own360 = ownTurn(P), backs = backOfHead(sc, hid, bid, P, !own360), hairB = kidsOf(sc, hid).filter((q) => /^(Hair|Hat) back$/.test(sc.nodes[q].name)), hb2 = uid("fchair");
  const addTo = (l: Id[]): Id[] => { const o = l.flatMap((q) => (q === hid ? [hid, ...(backs[bid] ? [bid] : [])] : [q])); return hairB.length ? [hb2, ...o] : o; };
  if (hairB.length) sc = { ...sc, nodes: { ...sc.nodes, [hid]: { ...(sc.nodes[hid] as G), children: kidsOf(sc, hid).filter((q) => !hairB.includes(q)) }, ...Object.fromEntries(hairB.map((q) => [q, { ...sc.nodes[q], parent: hb2 }])), [hb2]: { id: hb2, kind: "group", name: "hair_back", parent: charId, visible: true, locked: false, opacity: 1, depth: 1, t: { ...sc.nodes[hid].t }, children: hairB } as SceneNode } };
  if (backs[bid]) sc = { ...sc, nodes: { ...sc.nodes, ...backs, [bid]: { ...backs[bid], parent: charId } } };
  sc = { ...sc, nodes: { ...sc.nodes, [charId]: { ...(sc.nodes[charId] as G), children: addTo(kidsOf(sc, charId)) } } };
  const all = [hid, ...(backs[bid] ? [bid] : []), ...(hairB.length ? [hb2] : [])];
  sc = setRig(sc, charId, (r) => { let vt = r.vt; if (vt) vt = Object.fromEntries(Object.entries(vt).map(([k, o]) => [k, Object.fromEntries(Object.entries(o).filter(([q]) => !gone.has(q)))]));
    if (backs[bid]) { for (const q of all) if (q !== bid) { vt = setOff(vt, "90:0", q, { h: 0.001 }); vt = setOff(vt, "135:0", q, { h: 1 }); vt = setOff(vt, "180:0", q, { h: 1 }); } vt = setOff(vt, "0:0", bid, { h: 1 }); vt = setOff(vt, "90:0", bid, { h: 1 }); vt = setOff(vt, "135:0", bid, { h: 0.001 }); vt = setOff(vt, "180:0", bid, { h: 0.001 }); }      // 0.001 = "set, shown": the change is half way between side and 3/4 back
    return { ...r, vt, order: r.order && (Object.fromEntries(Object.entries(r.order).map(([v, l]) => [v, addTo(l!)])) as Rig["order"]) }; });
  for (const q of all) sc = bindPart(sc, charId, q, hb);
  if (size !== 1) for (const q of all) sc = fitPart(sc, charId, q, { x: 0, y: 0, r: 0, s: size });
  sc = turnOnChar(ensure360(applyRigs(sc), charId).scene, charId, hid, P, at.w);
  if (backs[bid]) sc = setRig(sc, charId, (r) => ({ ...r, h360: r.h360 && { ...r.h360, over: 0.25 } }));      // it goes on turning past the side until the back of the head takes over (it used to fall back to the front there)
  const skin1 = typeof P.skin === "string" ? P.skin.toLowerCase() : null;
  if (skin0 && skin1) { for (const k of PART_SLOTS) if (k.id !== "head") for (const p of slotParts(sc, charId, k.id)) sc = tintSkin(sc, charId, p.node, skin0, skin1); sc = { ...sc, nodes: { ...sc.nodes, [charId]: { ...sc.nodes[charId], extra: { ...(sc.nodes[charId].extra as object), cmpSkin: skin1 } as never } } }; }
  sc = ensureFx(applyRigs(sc), charId).scene;
  const vol = own360 ? null : volumeHead(sc, charId, hid, P, at.w);      // (your own 360 points on the face: they rule, with the drawn sides)
  if (vol) sc = vol; else if (backs[bid]) sc = addSideHeads(sc, charId, hid, P, at.w, hb, size);
  // back to the pose and view it had
  const keep = rigOf(s0.nodes[charId])!; sc = setRig(sc, charId, (r) => ({ ...r, view: keep.view, pitch: keep.pitch, pose: keep.pose, fw: keep.fw, z: keep.z, vo: keep.vo, root: keep.root, pins: keep.pins, m3: keep.m3, hx: keep.hx ?? 0, hy: keep.hy ?? 0 }));
  return applyRigs(keepExps(s0, sc, charId));      // (the expressions you made go along)
}

// ---- colours -----------------------------------------------------------------------------------------------------------------------
const rgb = (c: string): [number, number, number] | null => { const m = /^#([0-9a-f]{6})/i.exec(c); if (!m) return null; const v = parseInt(m[1], 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const hex = (v: number[]) => "#" + v.map((q) => Math.max(0, Math.min(255, Math.round(q))).toString(16).padStart(2, "0")).join("");
const hsv = ([r, g, b]: number[]): [number, number, number] => { const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; let h = 0; if (d) h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, M ? d / M : 0, M / 255]; };
const shapesIn = (s: Scene, id: Id): ShapeNode[] => subtree(s, id, []).map((q) => s.nodes[q]).filter((n): n is ShapeNode => n?.kind === "shape");
const area = (n: ShapeNode): number => { const b = geomBox(n.geom); return Math.max(0, (b.x1 - b.x0) * (b.y1 - b.y0)); };
const biggest = (list: ShapeNode[]): string | null => { const m = new Map<string, number>(); for (const n of list) if (n.fill?.type === "solid" && rgb(n.fill.color)) m.set(n.fill.color.toLowerCase(), (m.get(n.fill.color.toLowerCase()) ?? 0) + area(n)); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
const skinny = (c: string | null): c is string => { if (!c) return false; const q = rgb(c); if (!q) return false; const [h, sa, v] = hsv(q); return (h <= 45 || h >= 345) && sa > 0.08 && sa < 0.8 && v > 0.2; };
/** A stick person: lines, not a body - it takes a face, but clothes drawn for a body do not fit it. */
export const isStick = (s: Scene, charId: Id): boolean => { const p = slotParts(s, charId, "arms")[0]; return !!p && !shapesIn(s, p.node).some((n) => n.fill); };
/** The character's skin colour: its hands', else its face's. */
export function skinOf(s: Scene, charId: Id): string | null {
  const r = rigOf(s.nodes[charId]), kx = s.nodes[charId]?.extra as { partSkin?: string; cmpSkin?: string } | undefined, kept = kx?.cmpSkin ?? kx?.partSkin; if (!r) return null; if (kept) return kept;      // a saved part remembers its character's skin
  for (const p of slotParts(s, charId, "hands")) { const c = r.bh?.[p.node]?.col?.[0] ?? biggest(shapesIn(s, p.node)); if (skinny(c)) return c.toLowerCase(); }
  for (const p of slotParts(s, charId, "head")) { const f = subtree(s, p.node, []).map((q) => s.nodes[q]).find((n) => /^(face|skin|head)$/i.test(n.name) && n.id !== p.node), c = biggest(shapesIn(s, f?.id ?? p.node)); if (skinny(c)) return c.toLowerCase(); }
  return null;
}
const mapPaint = <T,>(p: T, f: (c: string) => string): T => { const q = p as unknown as { type?: string; color?: string } | null; return q && typeof q.color === "string" && (q.type === undefined || q.type === "solid") ? ({ ...q, color: f(q.color) } as unknown as T) : p; };
// the drawings a part can switch to (hands, feet, sleeves: extra.spr) take a new colour too, at every angle
const mapDrawings = (n: SceneNode, f: (q: SpriteItem) => SpriteItem): SceneNode => { const ex = n.extra as { spr?: SpriteSet } | undefined; if (!ex?.spr?.list.some((q) => "own" in q)) return n;
  const list = ex.spr.list.map((q) => { if (!("own" in q)) return q; const o = q.own as Sprite; return { ...q, own: { ...o, items: o.items.map(f), ...(o.views ? { views: Object.fromEntries(Object.entries(o.views).map(([v, L]) => [v, L!.map(f)])) } : {}) } }; });
  return { ...n, extra: { ...(n.extra as object), spr: { ...ex.spr, list } } as never }; };
/** Changes colours of a part (its fills and lines, a bone hand's colours too). */
export function recolorPart(s: Scene, charId: Id, part: Id, f: (c: string) => string): Scene {
  const nodes = { ...s.nodes }; for (const n of shapesIn(s, part)) { const fill = mapPaint(n.fill, f), stroke = mapPaint(n.stroke, f), sk = skOf(n), was = (p: unknown) => (p as { color?: string } | null)?.color;
    nodes[n.id] = { ...n, fill, stroke, ...(sk ? { extra: { ...(n.extra as object), cmpSk: { f: was(fill) === was(n.fill) ? sk.f : undefined, s: was(stroke) === was(n.stroke) ? sk.s : undefined } } as never } : {}) }; }
  if (nodes[part]) nodes[part] = mapDrawings(nodes[part], (q) => ({ ...q, fill: mapPaint(q.fill, f), stroke: mapPaint(q.stroke, f), sk: undefined }));
  const out = { ...s, nodes }, bh = rigOf(s.nodes[charId])?.bh?.[part];
  return bh?.col ? setRig(out, charId, (r) => ({ ...r, bh: { ...r.bh, [part]: { ...bh, col: bh.col!.map(f) as [string, string, string] } } })) : out;
}
// Skin: the first time a part gets another skin colour, every skin-coloured fill / line on it is noted with how much darker or lighter it is
// than the skin (extra.cmpSk); from then on the notes are painted, so any skin -> green -> grey -> back to the first one is exact, and a
// white collar next to white ghost skin never turns into skin.
type Sk = { f?: number[]; s?: number[] };
const skOf = (n: SceneNode | undefined): Sk | undefined => (n?.extra as { cmpSk?: Sk } | undefined)?.cmpSk;
function tintSkin(s: Scene, charId: Id, part: Id, a: string, b: string): Scene {
  const A = rgb(a), B = rgb(b), pn = s.nodes[part]; if (!A || !B || !pn) return s; const [ha, sa, va] = hsv(A), px = pn.extra as { cmpSkin?: 1; cmpBh?: (number[] | null)[] } | undefined, noted = !!px?.cmpSkin;
  const ratio = (c: string | undefined): number[] | undefined => { const C = c ? rgb(c) : null; if (!C) return undefined; if (c!.slice(0, 7).toLowerCase() === a) return [1, 1, 1];
    const [h, sc, v] = hsv(C), dh = Math.abs(((h - ha + 540) % 360) - 180); return dh <= 14 && Math.abs(sc - sa) < 0.22 && v / va > 0.4 && v / va < 1.12 ? C.map((q, i) => (A[i] ? q / A[i] : 1)) : undefined; };
  const lit = (r: number[]) => hex(B.map((q, i) => q * r[i])), nodes = { ...s.nodes }, bh = rigOf(s.nodes[charId])?.bh?.[part];
  for (const n of shapesIn(s, part)) { const sk = noted ? skOf(n) : { f: n.fill?.type === "solid" ? ratio(n.fill.color) : undefined, s: ratio(n.stroke?.color) }; if (!sk || (!sk.f && !sk.s)) continue;
    nodes[n.id] = { ...n, fill: sk.f && n.fill?.type === "solid" ? { ...n.fill, color: lit(sk.f) + n.fill.color.slice(7) } : n.fill, stroke: sk.s && n.stroke ? { ...n.stroke, color: lit(sk.s) + n.stroke.color.slice(7) } : n.stroke, extra: { ...(n.extra as object), cmpSk: sk } as never }; }
  const cb = bh?.col ? (noted && px?.cmpBh ? px.cmpBh : bh.col.map((c) => ratio(c) ?? null)) : undefined;
  nodes[part] = mapDrawings({ ...pn, extra: { ...(pn.extra as object), cmpSkin: 1, ...(cb ? { cmpBh: cb } : {}) } as never }, (q) => { const sk = q.sk ?? { f: q.fill?.type === "solid" ? ratio(q.fill.color) : undefined, s: ratio(q.stroke?.color) }; if (!sk.f && !sk.s) return q;
    return { ...q, sk, fill: sk.f && q.fill?.type === "solid" ? { ...q.fill, color: lit(sk.f) + q.fill.color.slice(7) } : q.fill, stroke: sk.s && q.stroke ? { ...q.stroke, color: lit(sk.s) + q.stroke.color.slice(7) } : q.stroke }; });
  const out = { ...s, nodes }; return cb && bh?.col ? setRig(out, charId, (r) => ({ ...r, bh: { ...r.bh, [part]: { ...bh, col: bh.col!.map((c, i) => (cb[i] ? lit(cb[i]!) : c)) as [string, string, string] } } })) : out;
}
/** The colours a slot shows, biggest first. */
export function slotColors(s: Scene, charId: Id, slot: PartSlot): string[] {
  const m = new Map<string, number>(), add = (c: string | undefined, a: number) => { if (c && rgb(c)) m.set(c.toLowerCase(), (m.get(c.toLowerCase()) ?? 0) + a); }, bh = rigOf(s.nodes[charId])?.bh;
  for (const p of slotParts(s, charId, slot)) { if (bh?.[p.node]?.col) { bh[p.node].col!.forEach((c, i) => add(c, 1000 - i)); continue; } for (const n of shapesIn(s, p.node)) if (n.fill?.type === "solid") add(n.fill.color, area(n)); }
  return [...m].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
/** One colour of a slot -> another, on every part of the slot; an outline drawn as a darker shade of it follows (it stays as much darker). */
export function recolorSlot(s: Scene, charId: Id, slot: PartSlot, from: string, to: string): Scene {
  let out = s; const a = from.toLowerCase(), A = rgb(a), B = rgb(to); if (!A || !B) return s; const [ha, , va] = hsv(A);
  const shade = (c: string): string => { const C = rgb(c); if (!C) return c; const [h, sa, v] = hsv(C); return sa > 0.15 && Math.abs(((h - ha + 540) % 360) - 180) <= 20 ? hex(B.map((q) => q * Math.min(1, v / (va || 1)))) : c; };
  for (const p of slotParts(s, charId, slot)) {
    const nodes = { ...out.nodes }; for (const n of shapesIn(out, p.node)) if (n.stroke && n.fill?.type === "solid" && n.fill.color.toLowerCase() === a && n.stroke.color.toLowerCase() !== a) nodes[n.id] = { ...n, stroke: { ...n.stroke, color: shade(n.stroke.color) } };
    out = recolorPart({ ...out, nodes }, charId, p.node, (c) => (c.toLowerCase() === a ? to : c));
  }
  return applyRigs(out);
}

// ---- pictures ----------------------------------------------------------------------------------------------------------------------
const esc = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
let PN = 0;
/** Drawn shapes (shapesOf) as SVG: fills, gradients, blur, masks; ids are unique, so many pictures can share a page. */
export function pathsSvg(paths: ReturnType<typeof shapesOf>["paths"]): { defs: string; body: string } {
  const defs: string[] = [], pre = "pp" + (PN++).toString(36) + "_", r = (v: number) => Math.round(v * 100) / 100, r4 = (v: number) => +v.toFixed(5); let i = 0;
  const stops = (l: { at: number; color: string }[]) => l.map((q) => `<stop offset="${r(q.at)}" stop-color="${esc(q.color)}"/>`).join("");
  const body = paths.filter((p) => { const q = (p.d.match(/-?\d+\.?\d*(?:e-?\d+)?/g) ?? []).map(Number); let a = Infinity, z = -Infinity, c = Infinity, w = -Infinity; q.forEach((v, k) => { if (k % 2) { c = Math.min(c, v); w = Math.max(w, v); } else { a = Math.min(a, v); z = Math.max(z, v); } }); return Math.max(z - a, w - c) > 0.3; }).map((p) => {      // a drawing shrunk to a point (not seen from this side) is left out
    let cl = "", fill = p.fill, fl = "";
    if (p.clip && !p.clipOut) { const id = pre + i++; defs.push(`<clipPath id="${id}"><path d="${esc(p.clip)}"/></clipPath>`); cl = ` clip-path="url(#${id})"`; }
    if (p.paint && p.W && (p.paint.type === "linear" || p.paint.type === "radial")) { const id = pre + i++, t = ` id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="matrix(${p.W.map(r4).join(" ")})"`, g = p.paint;
      defs.push(g.type === "linear" ? `<linearGradient${t} x1="${r(g.x0)}" y1="${r(g.y0)}" x2="${r(g.x1)}" y2="${r(g.y1)}">${stops(g.stops)}</linearGradient>` : `<radialGradient${t} cx="${r(g.cx)}" cy="${r(g.cy)}" r="${r(g.r)}">${stops(g.stops)}</radialGradient>`); fill = `url(#${id})`; }
    if (p.blur) { const id = pre + i++; defs.push(`<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${r(p.blur)}"/></filter>`); fl = ` filter="url(#${id})"`; }
    const q = `<path d="${esc(p.d)}" fill="${esc(fill)}"${p.ev ? ' fill-rule="evenodd"' : ""} stroke="${esc(p.stroke)}" stroke-width="${r(p.w)}" stroke-linejoin="round" stroke-linecap="round"${p.op < 1 ? ` opacity="${r(p.op)}"` : ""}${fl}/>`;
    return cl ? `<g${cl}>${q}</g>` : q; }).join("");
  return { defs: defs.join(""), body };
}
/** The character (or only some of its parts) as an SVG picture, as it stands now. */
export function partsSvg(s: Scene, charId: Id, only: Id[] | null = null, box?: { x0: number; y0: number; x1: number; y1: number }): { svg: string; box: { x0: number; y0: number; x1: number; y1: number } | null } {
  const lists = only ? only.map((q) => shapesOf(s, q)) : [shapesOf(s, charId)]; let b = box ?? null;
  if (!b) for (const l of lists) if (l.box) b = b ? { x0: Math.min(b.x0, l.box.x0), y0: Math.min(b.y0, l.box.y0), x1: Math.max(b.x1, l.box.x1), y1: Math.max(b.y1, l.box.y1) } : l.box;
  const r = (v: number) => Math.round(v * 10) / 10; if (!b) return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', box: null };
  const m = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.05;
  const { defs, body } = pathsSvg(lists.flatMap((l) => l.paths));
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(b.x0 - m)} ${r(b.y0 - m)} ${r(b.x1 - b.x0 + 2 * m)} ${r(b.y1 - b.y0 + 2 * m)}"><defs>${defs}</defs>${body}</svg>`, box: b };
}

// ---- My parts: a saved part = a saved character with only that slot's parts left (so it opens like any character and swaps the same way)
export interface SavedPart { format: "tooner2-part"; version: 1; id: string; name: string; slot: PartSlot; tab?: string; created: number; thumb: string; char: SavedChar }
export function packPart(s: Scene, charId: Id, slots: PartSlot | PartSlot[], name: string): SavedPart | null {
  const list = Array.isArray(slots) ? slots : [slots], slot = list[0], keep = new Set(list.flatMap((q) => slotParts(s, charId, q)).map((p) => p.node)); if (!keep.size) return null;
  const sk = skinOf(s, charId), rest = atRest(s, charId), thumb = partsSvg(rest, charId, kidsOf(rest, charId).filter((q) => keep.has(q))).svg;
  const drop = kidsOf(rest, charId).filter((q) => !keep.has(q)); let bare = deleteNodes(rest, drop);
  bare = setRig(bare, charId, (r) => ({ ...r, parts: r.parts.filter((p) => keep.has(p.node)), order: r.order && Object.fromEntries(Object.entries(r.order).map(([k, l]) => [k, l!.filter((q) => keep.has(q))])), ...(slot === "head" ? {} : { h360: undefined, fx: undefined, fv: undefined }) }));
  const c = packCharacter(bare, charId, name, "p" + uid("")); if (!c) return null;
  c.thumb = ""; const root = c.nodes[c.roots[0]]; root.extra = { ...root.extra, partSkin: sk } as never;
  return { format: "tooner2-part", version: 1, id: c.id, name: c.name, slot, created: Date.now(), thumb, char: c };
}
export const openPart = (p: SavedPart, empty: Scene): { scene: Scene; id: Id } => placeCharacter(empty, p.char, 0, 0);
export function parsePart(text: string): SavedPart | null { try { const p = JSON.parse(text) as SavedPart; return p?.format === "tooner2-part" && p.char?.nodes && p.char.roots?.length && PART_SLOTS.some((q) => q.id === p.slot) ? p : null; } catch { return null; } }
