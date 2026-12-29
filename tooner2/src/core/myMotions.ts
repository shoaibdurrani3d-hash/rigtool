// 3D-9 ★ My 3D motions (owner 2026-12-16: "Build 3D-9", mockup docs/mockups/mockups-3d9.html sheet 1; Cartoon Animator: Collect Clip ->
// save as a Perform in the Custom library -> drop it on another character, retargeted to its limb lengths).
// A saved motion = one motion clip's values (fixes, trims, loops and speed baked in, one pass) written WITHOUT the character's own ids:
// a bone is "@<slot>" (the 3D-L bone mapping: hips, thL, haR...) or "#<bone name>" when it has no slot; a part (hand, sprite, layer) is
// "<bone ref>/<n>" (the n-th part on that bone) or "~<layer name>". Applying it to any character = a motion clip on that character:
// bone turns copied as they are (angles fit any size); the hips / root motion, the move along the ground and the keyed lock points
// scaled by the leg length ratio (hand locks by the arm length ratio); head / face / hand / layer keys go to the parts of the same slot
// or name, a part the character does not have is skipped (and named in a note).
import type { Id, Scene } from "./types";
import { getProp, poseNode, valueAt, type Key } from "./anim";
import { restAt, rigOf, type Rig } from "./rig";
import { boneMap, STD_NAME } from "./boneMap";
import { legOf, type M3Opts } from "./motion3d";
import { ADD, MUL, mclipsOf, newMClipId, type MClip } from "./motionClips";

export interface MInc { body: boolean; head: boolean; hands: boolean; layers: boolean; cam: boolean }
export const MINC_ALL: MInc = { body: true, head: true, hands: true, layers: true, cam: true };
export interface MyMotion {
  v: 1; len: number; speed?: number; loop?: number;
  leg: number; arm: number;      // the character it was saved from: leg (thigh + shin) and arm (upper arm + forearm) rest lengths
  keys: Record<string, Key[]>; pre?: Record<string, number>;      // generic props (see above), frames from 0
  inc: MInc; from: string; proj?: number; o?: M3Opts;      // what was kept; the character's name; the clip's projection (and its projection keys in o.pk)
}
export const armOf = (r: Rig) => { const m = boneMap(r), ua = r.bones.find((b) => b.id === (m.uaR ?? m.uaL)), fa = r.bones.find((b) => b.id === (m.faR ?? m.faL)); return ua ? restAt(ua, 90).len + (fa ? restAt(fa, 90).len : 0) : 100; };

// ---- which group a prop belongs to (the Save checkboxes) ----
const BONE = /^rig\.(r|f|z|v|mx|my|ls|bs)\.(.+)$/, PART = /^rig\.(hf|p|s|x)\.(.+)$/, FC = /^rig\.fc\.(.+?)\.((?:thumb|index|middle|ring|pinky)(?:\.[123])?|spread|tu)$/, PIN = /^rig\.pin\.([^.]+)\.(x|y|r)$/;
const HEAD = (p: string) => p === "rig.hx" || p === "rig.hy" || p === "rig.lip" || /^rig\.(e|k|d)\./.test(p);
export type MGroup = keyof MInc;
export function groupOf(r: Rig, p: string): MGroup {
  if (HEAD(p)) return "head";
  if (FC.test(p) || /^rig\.hf\./.test(p)) return "hands";
  const pm = PART.exec(p); if (pm) { const bone = r.parts.find((q) => q.node === pm[2])?.bone, b = r.bones.find((q) => q.id === bone); return pm[1] === "p" && b?.role === "hand" ? "hands" : "layers"; }
  if (p === "rig.lock" || p === "rig.lay" || PIN.test(p)) return "layers";
  if (p === "rig.m3cam") return "cam";
  return "body";
}
// ---- generic refs ----
function refs(r: Rig, s: Scene, charId: Id) {
  const m = boneMap(r), slotOf = new Map(Object.entries(m).map(([k, v]) => [v, k]));
  const bone = (id: string): string | null => { const sl = slotOf.get(id); if (sl) return "@" + sl; const b = r.bones.find((q) => q.id === id); return b ? "#" + b.name : null; };
  const part = (node: string): string | null => { const p = r.parts.find((q) => q.node === node); if (p) { const br = bone(p.bone); if (br) return br + "/" + r.parts.filter((q) => q.bone === p.bone).indexOf(p); }
    const n = s.nodes[node]; return n && (s.nodes[charId] as { children?: Id[] })?.children?.includes(node) ? "~" + n.name : null; };
  return { bone, part };
}
function resolver(r: Rig, s: Scene, charId: Id) {
  const m = boneMap(r), kids = ((s.nodes[charId] as { children?: Id[] })?.children ?? []);
  const bone = (ref: string): string | null => ref.startsWith("@") ? m[ref.slice(1)] ?? null : ref.startsWith("#") ? r.bones.find((b) => b.name === ref.slice(1))?.id ?? null : null;
  const part = (ref: string): string | null => { if (ref.startsWith("~")) return kids.find((k) => s.nodes[k]?.name === ref.slice(1)) ?? null; const [br, n] = ref.split("/"), b = bone(br); if (!b) return null; const on = r.parts.filter((q) => q.bone === b); return (on[+n] ?? on[0])?.node ?? null; };
  const label = (ref: string) => { const b = ref.split("/")[0]; return b.startsWith("@") ? STD_NAME[b.slice(1)] ?? b.slice(1) : b.slice(1); };
  return { bone, part, label };
}
// a prop of this character -> the generic one (null = not kept)
export function toGeneric(r: Rig, s: Scene, charId: Id, p: string): string | null {
  const R = refs(r, s, charId); let mm: RegExpExecArray | null;
  if ((mm = BONE.exec(p))) { const b = R.bone(mm[2]); return b ? `rig.${mm[1]}.${b}` : null; }
  if ((mm = FC.exec(p))) { const q = R.part(mm[1]); return q ? `rig.fc.${q}.${mm[2]}` : null; }
  if ((mm = PART.exec(p))) { const q = R.part(mm[2]); return q ? `rig.${mm[1]}.${q}` : null; }
  if ((mm = PIN.exec(p))) { const b = R.bone(mm[1]); return b ? `rig.pin.${b}.${mm[2]}` : null; }
  return p;
}
// a generic prop -> this character's (or why not)
export function fromGeneric(r: Rig, s: Scene, charId: Id, g: string): { p: string | null; miss?: string } {
  const R = resolver(r, s, charId); let mm: RegExpExecArray | null;
  if ((mm = /^rig\.(r|f|z|v|mx|my|ls|bs)\.([@#].+)$/.exec(g))) { const b = R.bone(mm[2]); return b ? { p: `rig.${mm[1]}.${b}` } : { p: null, miss: R.label(mm[2]) }; }
  if ((mm = /^rig\.fc\.([@#~].+?)\.((?:thumb|index|middle|ring|pinky)(?:\.[123])?|spread|tu)$/.exec(g))) { const q = R.part(mm[1]); return q && r.bh?.[q] ? { p: `rig.fc.${q}.${mm[2]}` } : { p: null, miss: "bone hand on " + R.label(mm[1]) }; }
  if ((mm = /^rig\.(hf|p|s|x)\.([@#~].+)$/.exec(g))) { const q = R.part(mm[2]); return q ? { p: `rig.${mm[1]}.${q}` } : { p: null, miss: R.label(mm[2]) }; }
  if ((mm = /^rig\.pin\.([@#].+)\.(x|y|r)$/.exec(g))) { const b = R.bone(mm[1]); return b ? { p: `rig.pin.${b}.${mm[2]}` } : { p: null, miss: R.label(mm[1]) }; }
  if (HEAD(g) && !r.fx && !r.h360) return { p: null, miss: "head turn / face" };
  return { p: g };
}
// the string values that hold ids: the locks ("ftL,ftR": end bones) and the layer keys (part ids)
function mapStr(p: string, v: string, bone: (x: string) => string | null, part: (x: string) => string | null): string {
  if (p === "rig.lock") return v.split(",").filter(Boolean).map((e) => bone(e)).filter(Boolean).join(",");
  if (p === "rig.lay") return v.split(";").filter(Boolean).map((e) => { const [a, op] = e.split("|"); const ids = (a ?? "").split("+").map((x) => part(x)).filter(Boolean) as string[]; if (!ids.length) return ""; const o2 = op?.replace(/^(above|below)=(.+)$/, (_s, k, x) => `${k}=${part(x) ?? x}`); return ids.join("+") + "|" + o2; }).filter(Boolean).join(";");
  return v;
}
// keys within [a, b] of a clip's own frames, shifted to start at 0 (values at both ends kept)
function window(ks: Key[], a: number, b: number): Key[] {
  const out: Key[] = [], at = (f: number) => valueAt(ks, f);
  const va = at(a); if (va !== undefined) out.push({ ...(ks.find((k) => k.f === a) ?? ks[0]), f: 0, v: va });
  for (const k of ks) if (k.f > a && k.f < b) out.push({ ...k, f: k.f - a });
  const vb = at(b); if (vb !== undefined && b > a) out.push({ ...(ks.find((k) => k.f === b) ?? ks[ks.length - 1]), f: b - a, v: vb });
  return out;
}

// ---- save: a clip (already collected when it has fixes / joins) -> a motion ----
export function motionFromClip(s: Scene, c: MClip, inc: MInc = MINC_ALL): { m: MyMotion; skipped: string[] } {
  const r = rigOf(s.nodes[c.char])!, R = refs(r, s, c.char), keys: Record<string, Key[]> = {}, pre: Record<string, number> = {}, skipped: string[] = [];
  for (const [p, ks] of Object.entries(c.keys)) {
    if (!inc[groupOf(r, p)]) continue;
    const g = toGeneric(r, s, c.char, p); if (!g) { skipped.push(p); continue; }
    keys[g] = window(ks, c.off, c.off + c.len).map((k) => (typeof k.v === "string" ? { ...k, v: mapStr(p, k.v, R.bone, R.part) } : k));
    if (c.pre?.[p] !== undefined) pre[g] = c.pre[p];
  }
  const o = c.o ? { ...c.o, ...(inc.cam ? {} : { pk: undefined }) } : undefined;
  return { m: { v: 1, len: Math.max(1, c.len), speed: c.speed, loop: c.loop, leg: legOf(r), arm: armOf(r), keys, pre, inc, from: s.nodes[c.char]?.name ?? "", proj: c.o?.proj, o }, skipped };
}
// ---- apply: a motion -> a clip on this character at frame `at`, retargeted ----
export function clipFromMotion(s: Scene, charId: Id, mm: MyMotion, ref: { id: string; name: string }, at: number): { clip: MClip | null; skipped: string[]; kLeg: number; kArm: number } {
  const node = s.nodes[charId], r = node ? rigOf(node) : null; if (!node || !r) return { clip: null, skipped: [], kLeg: 1, kArm: 1 };
  const kLeg = legOf(r) / Math.max(1e-6, mm.leg || legOf(r)), kArm = armOf(r) / Math.max(1e-6, mm.arm || armOf(r)), R = resolver(r, s, charId), miss = new Set<string>(), keys: Record<string, Key[]> = {}, pre: Record<string, number> = {};
  const n = poseNode(s, node, at), handEnd = (id: string) => r.bones.find((b) => b.id === id)?.role === "hand";
  for (const [g, ks] of Object.entries(mm.keys)) {
    const { p, miss: why } = fromGeneric(r, s, charId, g); if (!p) { if (why) miss.add(why); continue; }
    let k = 1; const pin = PIN.exec(p);
    if (p === "rig.root.x" || p === "rig.root.y" || p === "rig.root.z" || ADD.has(p) || /^rig\.m[xy]\./.test(p)) k = kLeg;
    else if (pin && pin[2] !== "r") k = handEnd(pin[1]) ? kArm : kLeg;
    keys[p] = ks.map((q) => (typeof q.v === "string" ? { ...q, v: mapStr(p, q.v, (x) => R.bone(x), (x) => R.part(x)) } : { ...q, v: q.v * k }));
    if (!ADD.has(p) && !MUL.has(p)) { const v = getProp(n, p); if (typeof v === "number") pre[p] = v; }
  }
  if (!keys["t.x"]) keys["t.x"] = [{ f: 0, v: 0, i: "linear", o: "linear" }];
  const len = Math.max(1, mm.len), t = n.t;
  const clip: MClip = { id: newMClipId(), char: charId, name: ref.name, at: Math.max(0, Math.round(at)), off: 0, len, full: len, speed: mm.speed, loop: mm.loop, keys, pre, t0: { x: t.x, y: t.y, sx: t.sx, sy: t.sy }, src: { kind: "my", id: ref.id, name: ref.name }, o: mm.o ? { ...mm.o } : undefined, curve: "smooth", align: mclipsOf(s, charId).some((q) => q.at < at) ? "feet" : "off" };
  return { clip, skipped: [...miss], kLeg, kArm };
}
// a short "what it has" line for the library tile
export function motionInfo(mm: MyMotion): string {
  const ks = Object.keys(mm.keys), has = (f: (p: string) => boolean) => ks.some(f);
  return [`${mm.len} f`, has((p) => HEAD(p)) ? "head" : "", has((p) => p.startsWith("rig.fc.")) ? "fingers" : has((p) => /^rig\.(hf|p)\./.test(p)) ? "hands" : "", has((p) => p === "rig.lay" || p === "rig.lock") ? "layers" : "", mm.o?.pk?.length ? "turns" : ""].filter(Boolean).join(" · ");
}
