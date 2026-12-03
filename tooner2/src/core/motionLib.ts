// The pose + animation library (phase C3), imported from Tooner Studio's StickRig library: 665 poses, 164 animations
// (src/data/stickrigLib.json, made by scripts/import-stickrig.cjs). A StickRig pose is drawn either from the FRONT ("f") or the SIDE
// ("s", facing right): b = whole body around the hips, s = spine, h = neck, a = [arm R upper, R lower, L upper, L lower], l = legs the
// same, f = feet; angles clockwise +, measured from straight down (spine / neck from straight up). A person rig (twoAngles) stores a
// front pose as its bones' SIDE TO SIDE angles and a side pose as their FORWARD / BACK angles - so each pose also reads right from
// the other views (a side walk is a walk toward the camera from the front). The hips' side value is the on-screen tilt of the whole body.
// Every pose stands on the ground (its lowest point at the feet line) unless it says not to (ng); lift raises it, x moves it.
import type { Id, Scene } from "./types";
import { boneTip, poseBones, restAt, rigOf, setRig, twoAngles, viewSide, type Bone, type Rig } from "./rig";
import { setKey } from "./anim";

export interface SRPose { v?: "s" | "f"; b?: number; s?: number; h?: number; a?: number[]; l?: number[]; f?: number[]; fe?: string; x?: number; lift?: number; sq?: number[]; ng?: boolean; e?: number; o?: number }
export interface LibPose extends SRPose { id: string; n: string; cat: string }
export interface LibAnim { id: string; n: string; cat: string; len: number; loop: boolean; travel?: { steps: number; key: number; factor?: number }; keys: [number, SRPose][] }
export interface MotionLib { poses: LibPose[]; anims: LibAnim[] }

// the person bones a library pose drives (ids of bipedBones)
const LIMBS: [string, string, string | null, number, number, number | null][] = [      // upper, lower, end, index in a / l (upper, lower), foot index in f
  ["uaR", "faR", null, 0, 1, null], ["uaL", "faL", null, 2, 3, null],
];
const LEGS: [string, string, string, number, number, number][] = [["thR", "shR", "ftR", 0, 1, 0], ["thL", "shL", "ftL", 2, 3, 1]];
export const LIB_BONES = ["hips", "chest", "neck", "head", "uaR", "faR", "haR", "uaL", "faL", "haL", "thR", "shR", "ftR", "thL", "shL", "ftL"];
export const canUseLibrary = (r: Rig | null): boolean => !!r && LIB_BONES.every((id) => r.bones.some((b) => b.id === id));
const legLen = (r: Rig) => { const th = r.bones.find((b) => b.id === "thR"), sh = r.bones.find((b) => b.id === "shR"); return th && sh ? restAt(th, 0).len + restAt(sh, 0).len : 150; };

// the bones' values for a library pose (seen values: degrees on screen in the pose's own view, relative to the rest)
function seen(r: Rig, p: SRPose): Map<string, number> {
  const side = p.v !== "f", sl = side ? 90 : 0, by = new Map(r.bones.map((b) => [b.id, b])), out = new Map<string, number>(), A = p.a ?? [0, 0, 0, 0], L = p.l ?? [0, 0, 0, 0], F = p.f ?? [0, 0];
  const rest = (id: string) => restAt(by.get(id)!, sl).ang;
  out.set("hips", p.b ?? 0); out.set("chest", p.s ?? 0); out.set("neck", p.h ?? 0); out.set("head", 0);
  for (const [u, lo, , iu, il] of LIMBS) { out.set(u, 90 + A[iu] - rest(u)); out.set(lo, A[il]); out.set(u.replace("ua", "ha"), 0); }
  for (const [u, lo, ft, iu, il, fi] of LEGS) {
    out.set(u, 90 + L[iu] - rest(u)); out.set(lo, L[il]);
    if (!side) { out.set(ft, 0); continue; }
    const chain = (p.b ?? 0) + L[iu] + L[il], fR = p.fe === "abs" || p.fe === "rel" ? F[fi] : F[fi] - chain;      // flat feet: level on the ground + the offset
    out.set(ft, fR - (rest(ft) - 0));
  }
  return out;
}
const fwSignOf = (b: Bone) => (Math.sin((restAt(b, 90).ang * Math.PI) / 180) < -0.3 ? 1 : -1);
// a library pose on a rig: its bones' angles (front pose -> side to side, side pose -> forward / back), standing on the ground
export function libPoseRig(r: Rig, p: SRPose): Rig {
  const two = twoAngles(r), side = p.v !== "f", vals = seen(r, p), by = new Map(r.bones.map((b) => [b.id, b]));
  const pose = { ...r.pose }, fw = { ...(r.fw ?? {}) };
  for (const [id, v] of vals) {
    const b = by.get(id); if (!b) continue;
    if (!two) { pose[id] = v; continue; }
    if (!side) { pose[id] = v; fw[id] = 0; }
    else if (!b.parent) { fw[id] = v * fwSignOf(b); pose[id] = 0; }      // the hips: a bow seen from the side
    else { fw[id] = v * fwSignOf(b); pose[id] = 0; }
  }
  const k = legLen(r) / 150;
  let nr: Rig = { ...r, pose, fw, pins: undefined, root: { x: (p.x ?? 0) * k, y: 0 } };
  if (!p.ng) {      // stand on the ground: the lowest point (any joint, the head's bottom) on the feet line, as in the pose's own view
    const sl = side ? 90 : 0, M = poseBones({ ...nr, root: { x: 0, y: 0 } }, sl), M0 = poseBones({ ...r, pose: {}, fw: {}, root: undefined, pins: undefined }, 0);
    const low = (MM: Map<string, ReturnType<typeof poseBones> extends Map<string, infer V> ? V : never>, rr: Rig, a: number) => { let y = -Infinity; for (const b of rr.bones) { const m = MM.get(b.id)!, t = boneTip(m, restAt(b, a).len); y = Math.max(y, m[5], t[1]); } const hd = rr.bones.find((q) => q.role === "head"); if (hd) { const m = MM.get(hd.id)!; y = Math.max(y, m[5] + restAt(hd, a).len * 0.1); } return y; };
    const ground = low(M0, r, 0), now = low(M, nr, sl);
    nr = { ...nr, root: { x: nr.root!.x, y: ground - now } };
  }
  if (p.lift) nr = { ...nr, root: { x: nr.root!.x, y: nr.root!.y - p.lift * k } };
  return nr;
}
// blend from the rig's pose toward a library pose (0 = as it is, 1 = the pose)
export function blendRig(r: Rig, to: Rig, u: number): Rig {
  if (u >= 1) return to; if (u <= 0) return r;
  const mix = (a: Record<string, number> | undefined, b: Record<string, number> | undefined) => { const o: Record<string, number> = { ...(a ?? {}) }; for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) o[k] = (a?.[k] ?? 0) + ((b?.[k] ?? 0) - (a?.[k] ?? 0)) * u; return o; };
  return { ...to, pose: mix(r.pose, to.pose), fw: mix(r.fw, to.fw), root: { x: (r.root?.x ?? 0) + ((to.root?.x ?? 0) - (r.root?.x ?? 0)) * u, y: (r.root?.y ?? 0) + ((to.root?.y ?? 0) - (r.root?.y ?? 0)) * u } };
}
// keys for every value a pose sets, at frame f
function keyRig(s: Scene, id: Id, r: Rig, f: number): Scene {
  let out = s;
  for (const b of LIB_BONES) { out = setKey(out, id, "rig.r." + b, f, r.pose[b] ?? 0); if (twoAngles(r)) out = setKey(out, id, "rig.f." + b, f, r.fw?.[b] ?? 0); }
  out = setKey(out, id, "rig.root.x", f, r.root?.x ?? 0); out = setKey(out, id, "rig.root.y", f, r.root?.y ?? 0);
  return out;
}
// apply a pose to a character (blend u), keyed at frame f when key is on
export function applyLibPose(s: Scene, charId: Id, p: SRPose, opt: { u?: number; key?: boolean; frame?: number; turn?: boolean } = {}): Scene {
  const r = rigOf(s.nodes[charId]); if (!r) return s;
  let to = libPoseRig(r, p); if (opt.turn) to = { ...to, view: p.v === "f" ? 0 : 90 };
  const nr = blendRig(r, to, opt.u ?? 1); let out = setRig(s, charId, () => nr);
  if (opt.key) out = keyRig(out, charId, rigOf(out.nodes[charId])!, opt.frame ?? 0);
  return out;
}
// how far one cycle of a walking / running animation carries the character (side view, character units)
export function cycleTravel(r: Rig, a: LibAnim): number {
  if (!a.travel) return 0;
  const kp = a.keys.find((q) => q[0] === a.travel!.key)?.[1] ?? a.keys[0][1], pr = libPoseRig(r, kp), M = poseBones({ ...pr, root: { x: 0, y: 0 } }, 90);
  const ank = (sh: string) => { const b = pr.bones.find((q) => q.id === sh)!; return boneTip(M.get(sh)!, restAt(b, 90).len)[0]; };
  return Math.abs(ank("shR") - ank("shL")) * a.travel.steps * (a.travel.factor ?? 1);
}
// put an animation on a character from frame `start`: every key of the clip (24 fps clips, scaled to the scene's fps and the speed),
// repeated `loops` times when it loops; travel = it moves forward (side views) by its stride
export function applyLibAnim(s: Scene, charId: Id, a: LibAnim, opt: { start?: number; loops?: number; speed?: number; travel?: boolean } = {}): { scene: Scene; end: number } {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || !r) return { scene: s, end: opt.start ?? 0 };
  const fps = s.anim?.fps ?? 24, k = fps / 24 / Math.max(0.1, opt.speed ?? 1), start = opt.start ?? 0, loops = a.loop ? Math.max(1, Math.round(opt.loops ?? 2)) : 1;
  let out = s; const fr = (f: number) => Math.round(start + f * k);
  for (let c = 0; c < loops; c++) for (const [f, p] of a.keys) {
    if (c < loops - 1 && f >= a.len && a.loop) continue;      // the closing key of a cycle = the next cycle's first
    out = keyRig(out, charId, libPoseRig(r, p), fr(c * a.len + f));
  }
  const end = fr(loops * a.len);
  const dir = Math.sin((viewSide(r.view).a * Math.PI) / 180) * (viewSide(r.view).mirror ? -1 : 1);
  if (opt.travel !== false && a.travel && Math.abs(dir) > 0.3 && !r.stage?.on) {
    const d = cycleTravel(r, a) * Math.abs(ch.t.sx || 1) * Math.sign(dir), x0 = ch.t.x;
    for (let c = 0; c <= loops; c++) out = setKey(out, charId, "t.x", fr(c * a.len), x0 + d * c);
  }
  if (out.anim && out.anim.frames < end) out = { ...out, anim: { ...out.anim, frames: end } };
  return { scene: setRig(out, charId, (q) => q), end };
}
