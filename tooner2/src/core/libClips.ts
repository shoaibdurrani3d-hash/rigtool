// Phase 0.6 (owner 2026-12-20 "animations and pose added as Cartoon Animator, with a single motion layer and advanced motion blending
// options with every part"): library animations and poses go onto the character's ONE Motion layer as clips (anim.mclips, played live by
// core/motionClips.ts) instead of keys on 30+ rows. A clip is made ONCE from the library item on the character as it is at its start
// (one pass, speed 1: Loops / Speed / Reverse / fades / weight / mask stay live settings), with explicit fades (ex) and the turn blend
// the shortest way round (rb "arc"). Body-part masks: presets by the standard bone slots (core/boneMap.ts), resolved to the character's
// own bones (extra bones follow the mapped bone above them) and its parts ("@<part node>": fingers, sprites, hands facing).
import type { Id, Scene } from "./types";
import { poseNode, type Key } from "./anim";
import { rigOf, type Rig } from "./rig";
import { boneMap } from "./boneMap";
import { applyLibAnim, applyLibPose, type Behaviour, type Group, GROUPS, type LibAnim, type MyPose, type SRPose } from "./motionLib";
import { ADD, MUL, mclipsOf, newMClipId, type MClip } from "./motionClips";

export type LibClipOpt = { loops?: number; speed?: number; travel?: boolean; exaggerate?: number; mirror?: boolean; beh?: Behaviour; groups?: Group[]; u?: number; hold?: number; fade?: number };

// ---- body-part masks ----
export type MaskPreset = "full" | "upper" | "lower" | "head" | "armR" | "armL" | "hands" | "legs";
export const MASK_PRESETS: [MaskPreset, string, string[], boolean][] = [      // id, label, slots, the body's place / turn ("_root")
  ["full", "Full body", [], true],
  ["upper", "Upper", ["chest", "neck", "head", "uaR", "faR", "haR", "uaL", "faL", "haL"], false],
  ["lower", "Lower", ["hips", "thR", "shR", "ftR", "toeR", "thL", "shL", "ftL", "toeL"], true],
  ["head", "Head", ["neck", "head"], false],
  ["armR", "R arm", ["uaR", "faR", "haR"], false],
  ["armL", "L arm", ["uaL", "faL", "haL"], false],
  ["hands", "Hands", ["haR", "haL"], false],
  ["legs", "Legs", ["thR", "shR", "ftR", "toeR", "thL", "shL", "ftL", "toeL"], false],
];
// the standard slot of every bone of the rig (a bone between mapped ones takes the slot of the mapped bone above it)
export function slotsOf(r: Rig): Map<string, string> {
  const m = boneMap(r), by = new Map<string, string>(), out = new Map<string, string>();
  for (const [k, id] of Object.entries(m)) if (id) by.set(id, k);
  const bones = new Map(r.bones.map((b) => [b.id, b]));
  for (const b of r.bones) { let q: typeof b | undefined = b, d = 0; while (q && !by.has(q.id) && d++ < 64) q = q.parent ? bones.get(q.parent) : undefined; if (q && by.has(q.id)) out.set(b.id, by.get(q.id)!); }
  return out;
}
// a mask from standard slots (weight 1), with the parts that ride those bones; root = the body's place / turn / hip offset too
export function maskOf(r: Rig, slots: string[], root: boolean): Record<string, number> | undefined {
  if (!slots.length && root) return undefined;      // the whole body
  const want = new Set(slots), so = slotsOf(r), mask: Record<string, number> = {};
  for (const b of r.bones) if (want.has(so.get(b.id) ?? "")) mask[b.id] = 1;
  for (const p of r.parts) if (mask[p.bone]) mask["@" + p.node] = 1;
  if (root) mask._root = 1;
  return mask;
}
export const presetMask = (r: Rig, id: MaskPreset) => { const p = MASK_PRESETS.find((q) => q[0] === id)!; return maskOf(r, p[2], p[3]); };
// which preset a mask is (null = custom)
export function presetOfMask(r: Rig, mask: Record<string, number> | undefined): MaskPreset | null {
  if (!mask) return "full";
  for (const [id] of MASK_PRESETS) { const m = presetMask(r, id); if (!m) continue; const ka = Object.keys(m).filter((k) => m[k] > 0).sort(), kb = Object.keys(mask).filter((k) => mask[k] > 0).sort(); if (ka.length === kb.length && ka.every((k, i) => k === kb[i]) && kb.every((k) => mask[k] === 1)) return id; }
  return null;
}
// library body groups (Pose panel buttons) -> a mask
export function maskOfGroups(r: Rig, groups: Group[] | undefined): Record<string, number> | undefined {
  if (!groups || groups.length >= 6) return undefined;
  const slots = groups.flatMap((g) => GROUPS[g]).concat(groups.includes("feet") ? ["toeR", "toeL"] : []);
  return maskOf(r, slots, groups.includes("body"));
}
// every bone, part and the body's place (= the whole body, written out)
export function allMask(r: Rig): Record<string, number> { const m: Record<string, number> = { _root: 1 }; for (const b of r.bones) m[b.id] = 1; for (const p of r.parts) m["@" + p.node] = 1; return m; }
// the bones a part moves: its own bone and the bones under it that no other part is bound to (an arm skin bends over the forearm)
export function partBones(r: Rig, node: Id): string[] {
  const pt = r.parts.find((p) => p.node === node); if (!pt) return [];
  const owned = new Set(r.parts.map((p) => p.bone)), out = [pt.bone], walk = (id: string) => { for (const b of r.bones) if (b.parent === id && !owned.has(b.id)) { out.push(b.id); walk(b.id); } };
  walk(pt.bone); return out;
}
// one part (a rig part node) in / out of a mask: its bone, the bones under it that no other part has, and the part itself
export function toggleMaskPart(r: Rig, mask: Record<string, number> | undefined, node: Id, on: boolean): Record<string, number> | undefined {
  const m: Record<string, number> = { ...(mask ?? allMask(r)) };
  const part = r.parts.find((p) => p.node === node); if (!part) return mask;
  for (const b of partBones(r, node)) { if (on) m[b] = 1; else delete m[b]; }
  if (on) m["@" + node] = 1; else delete m["@" + node];
  return m;
}

// ---- made once on the character as it is at frame `at` (its own keys, from frame 0) ----
function scratchAt(s: Scene, charId: Id, at: number): Scene {
  const node = s.nodes[charId], n = poseNode(s, node, at), A = s.anim ?? { fps: 24, frames: 120, tracks: {} };
  return { ...s, nodes: { ...s.nodes, [charId]: n }, anim: { ...A, tracks: { ...A.tracks, [charId]: {} }, mclips: [] } as typeof s.anim };
}
function toClip(s: Scene, scratch: Scene, made: Scene, charId: Id, name: string, at: number, len: number, extra: Partial<MClip>): MClip | null {
  const n = scratch.nodes[charId], t = n.t, T = made.anim?.tracks[charId] ?? {}, keys: Record<string, Key[]> = {}, pre: Record<string, number> = {};
  for (const [p, ks] of Object.entries(T)) {
    const base = p === "t.x" ? t.x : p === "t.y" ? t.y : p === "t.sx" ? t.sx : p === "t.sy" ? t.sy : 0;
    keys[p] = ks.map((k) => ({ ...k, v: ADD.has(p) ? Number(k.v) - base : MUL.has(p) ? Number(k.v) / (Math.abs(base) > 1e-9 ? base : 1) : k.v }));
  }
  if (!Object.keys(keys).length) return null;
  for (const p of Object.keys(keys)) { if (ADD.has(p) || MUL.has(p)) continue; const r = rigOf(n), m = /^rig\.(r|f)\.(.+)$/.exec(p); const v = m && r ? (m[1] === "r" ? r.pose[m[2]] ?? 0 : r.fw?.[m[2]] ?? 0) : p === "rig.root.x" ? r?.root?.x ?? 0 : p === "rig.root.y" ? r?.root?.y ?? 0 : undefined; if (typeof v === "number") pre[p] = v; }
  if (!keys["t.x"]) keys["t.x"] = [{ f: 0, v: 0, i: "linear", o: "linear" }];
  const others = mclipsOf(s, charId).length > 0;
  return { id: newMClipId(), char: charId, name, at: Math.max(0, Math.round(at)), off: 0, len: Math.max(1, len), full: Math.max(1, len), keys, pre, t0: { x: t.x, y: t.y, sx: t.sx, sy: t.sy }, ex: 1, rb: "arc", blendIn: others ? 6 : undefined, align: "off", ...extra } as MClip;
}
// a library animation as one clip (a looping one: one pass baked, Loops = how many play)
export function libAnimClip(s: Scene, charId: Id, a: LibAnim, opt: LibClipOpt, at: number): MClip | null {
  const r = rigOf(s.nodes[charId]); if (!r) return null;
  const sc = scratchAt(s, charId, at), made = applyLibAnim(sc, charId, a, { start: 0, loops: 1, speed: 1, travel: opt.travel, beh: opt.beh, exaggerate: opt.exaggerate, mirror: opt.mirror });
  const len = Math.max(1, made.end), loops = a.loop ? Math.max(1, Math.round(opt.loops ?? 2)) : 1;
  return toClip(s, sc, made.scene, charId, a.n, at, len, { src: { kind: "lib2d", id: a.id, name: a.n }, loop: loops, speed: Math.max(0.1, opt.speed ?? 1), mask: maskOfGroups(r, opt.groups), lo: { loops, speed: opt.speed, travel: opt.travel, exaggerate: opt.exaggerate, mirror: opt.mirror }, ...(opt.fade !== undefined ? { blendIn: opt.fade || undefined } : {}) });
}
// a library / own pose as a hold clip (hold frames long; Blend % = its weight)
export function libPoseClip(s: Scene, charId: Id, p: SRPose | MyPose, opt: LibClipOpt, at: number): MClip | null {
  const r = rigOf(s.nodes[charId]); if (!r) return null;
  const sc = scratchAt(s, charId, at), made = applyLibPose(sc, charId, p, { u: 1, key: true, frame: 0, exaggerate: opt.exaggerate, mirror: opt.mirror }), hold = Math.max(1, Math.round(opt.hold ?? 24));
  const name = (p as { n?: string }).n ?? "Pose";
  return toClip(s, sc, made, charId, name, at, hold, { src: { kind: "lib2d", id: (p as { id: string }).id, pose: 1, name }, loop: 1, speed: 1, mask: maskOfGroups(r, opt.groups), weight: opt.u !== undefined && opt.u < 1 ? opt.u : undefined, lo: { exaggerate: opt.exaggerate, mirror: opt.mirror, hold, u: opt.u }, ...(opt.fade !== undefined ? { blendIn: opt.fade || undefined } : {}) });
}
// a library clip made again with new settings (Mirror, Exaggerate), keeping its place on the layer and its blend settings
export function remakeLibClip(s: Scene, c: MClip, item: LibAnim | SRPose | MyPose, lo: LibClipOpt): MClip | null {
  if (c.src.kind !== "lib2d") return null;
  const n = c.src.pose ? libPoseClip(s, c.char, item as SRPose, { ...c.lo, ...lo, hold: c.len }, c.at) : libAnimClip(s, c.char, item as LibAnim, { ...c.lo, ...lo, loops: c.loop }, c.at);
  if (!n) return null;
  const { keys, pre, t0, full, len, lo: nlo } = n;
  return { ...c, keys, pre, t0, full, len: Math.min(c.len, len) || len, lo: { ...c.lo, ...nlo } };
}
