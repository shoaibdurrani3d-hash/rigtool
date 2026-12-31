// E8 Puppet Stage: pads (keys of the keyboard) that act on the scene at a frame - a face, "as it is now" (face / hands / pose), a motion clip,
// showing an object, a camera shot, a sound. Pressing one writes ordinary keys / clips at that frame, so a performance is edited like anything
// else. A pad stays (until another one changes the same thing), works while it is held, or switches on and off.
import { applyPose, autoKey, getProp, readVal, setProp, valueAt, type Key } from "./anim";
import { audioOf, newClipId } from "./audio";
import { camNow, goShot, shotCam } from "./camera";
import { ownList, ownVals } from "./faceExpr";
import { sliders, TEMPLATE_STYLES, templateVals } from "./faceKeys";
import { mclipsOf, mdur, mend, newMClipId, putMClips, type MClip } from "./motionClips";
import { settleClips } from "./motionClipOps";
import { rigKeyProps, rigOf } from "./rig";
import type { CamShot, Id, Scene } from "./types";
import type { OAnim } from "./objAnims";
import { endOn, idleFrom, isIdle, playOn } from "./padMotion";

export type PadMode = "stay" | "hold" | "switch";
export interface Pad { id: string; key: string; n: string; icon: string; mode: PadMode; ease: number; char?: Id; k?: number;
  expr?: string; vals?: Record<string, number>; what?: Look; clip?: MClip; loop?: boolean; idle?: 1; speed?: number; still?: 1;      // idle = it plays under everything from the start of a take; still = Move in Place
  obj?: Id; oa?: OAnim; turn?: 1; flip?: "x" | "y"; op?: number;      // an object: a motion of its own (turn = the next press plays it backward), mirrored, faded to op
  show?: Id; shot?: Omit<CamShot, "id" | "name">; sfx?: string }
export type Look = "face" | "hands" | "pose";
export const KEYROW = "1234567890QWERTYUIOPASDFGHJKLZXCVBNM";
export const padsOf = (s: Scene): Pad[] => (s.pads as Pad[] | undefined) ?? [];
export const putPads = (s: Scene, l: Pad[]): Scene => { if (l.length) return { ...s, pads: l }; const { pads: _o, ...rest } = s; void _o; return rest as Scene; };
export const freeKey = (s: Scene): string => { const used = new Set(padsOf(s).map((q) => q.key)); return [...KEYROW].find((q) => !used.has(q)) ?? ""; };
let seq = 0;
export function addPad(s: Scene, p: Omit<Pad, "id" | "key"> & { key?: string }): Scene { return putPads(s, [...padsOf(s), { ...p, id: "pad" + Date.now().toString(36) + (seq++).toString(36), key: p.key ?? freeKey(s) }]); }
export function setPad(s: Scene, id: string, p: Partial<Pad> | null): Scene { return putPads(s, padsOf(s).flatMap((q) => (q.id !== id ? [q] : p ? [{ ...q, ...p }] : []))); }      // (several pads may sit on one key: they all act, as in Cartoon Animator)

// ---------------- what a character shows now ----------------
const handParts = (s: Scene, char: Id): Id[] => { const r = rigOf(s.nodes[char]); if (!r) return []; const b = new Set(r.bones.filter((q) => q.role === "hand").map((q) => q.id)); return r.parts.filter((p) => b.has(p.bone)).map((p) => p.node); };
export function lookProps(s: Scene, char: Id, what: Look): string[] {
  const n = s.nodes[char], r = rigOf(n); if (!r) return []; const all = rigKeyProps(r, n), H = handParts(s, char), end = (p: string) => p.slice(p.lastIndexOf(".") + 1), hand = (p: string) => H.some((q) => p.includes("." + q));
  if (what === "face") return [...new Set([...sliders(s, char).map((q) => q.prop), ...all.filter((p) => p === "rig.hx" || p === "rig.hy")])];
  if (what === "hands") return all.filter((p) => /^rig\.(p|x|hf|fc|h|ha)\./.test(p) && hand(p));
  const hb = new Set(r.bones.filter((q) => q.role === "head").map((q) => q.id)); return all.filter((p) => (/^rig\.[rfo]\./.test(p) && !hb.has(end(p))) || p === "rig.root.x" || p === "rig.root.y");
}
const num = (s: Scene, char: Id, p: string): number => { const v = getProp(s.nodes[char], p); return typeof v === "number" ? v : 0; };
export const lookNow = (s: Scene, char: Id, what: Look): Record<string, number> => Object.fromEntries(lookProps(s, char, what).map((p) => [p, Math.round(num(s, char, p) * 1e4) / 1e4]));

// ---------------- pressing and letting go ----------------
export const allFaces = (): string[] => [...new Set(Object.values(TEMPLATE_STYLES).flatMap((l) => l.map((t) => t.name)))];
const faceVals = (s: Scene, p: Pad): Record<string, number> => { const c = p.char!; if (ownList(s, c).some((q) => q.n === p.expr)) return ownVals(s, c, p.expr!, p.k ?? 1); const t = Object.values(TEMPLATE_STYLES).flat().find((q) => q.name === p.expr); return { ...Object.fromEntries(sliders(s, c).map((q) => [q.prop, 0])), ...(t ? templateVals(s, c, t, p.k ?? 1) : {}) }; };
const isSwitch = (p: string) => /^rig\.(p|x|hf)\./.test(p) || p === "opacity";
/** values that go from what is there at f to these within n frames, and stay */
export function easeTo(s: Scene, id: Id, f: number, vals: Record<string, number>, n: number): Scene {
  const A = s.anim ?? { fps: 24, frames: 120, tracks: {} }, T: Record<string, Key[]> = { ...(A.tracks[id] ?? {}) };
  for (const [p, v] of Object.entries(vals)) { const old = T[p] ?? [], e = isSwitch(p) ? 0 : Math.max(0, Math.round(n)), from = old.length ? Number(valueAt(old, f)) : Number(readVal(s, id, p) ?? 0); if (!old.length && Math.abs(from - v) < 1e-6) continue;
    const ks = old.filter((k) => k.f < f || k.f > f + e); const prev = [...ks].reverse().find((k) => k.f < f); if (!prev && f > 0) ks.push({ f: 0, v: from, i: "linear", o: "hold" });
    if (e) ks.push({ f, v: from, i: "linear", o: "ease" }, { f: f + e, v, i: "ease", o: "hold" }); else { if (prev && f > prev.f + 1 && prev.o !== "hold") ks.push({ f: f - 1, v: Number(valueAt(old, f - 1)), i: "linear", o: "hold" }); ks.push({ f, v, i: "linear", o: "hold" }); }
    T[p] = ks.sort((a, b) => a.f - b.f); }
  return { ...s, anim: { ...A, tracks: { ...A.tracks, [id]: T } } };
}
/** what a press needs to know when it is let go again */
export interface Held { pad: string; f: number; back?: Record<string, number>; clip?: string; shot?: Omit<CamShot, "id" | "name">; shown?: number; on?: { id: Id; p: string; b: number }[]; end?: number; ffd?: string }
export function press(s: Scene, p0: Pad, f: number, back = false): { scene: Scene; held: Held } {
  const p = p0.clip && (p0.speed || p0.still) ? { ...p0, clip: { ...p0.clip, speed: (p0.clip.speed ?? 1) * (p0.speed ?? 1), ...(p0.still ? { keys: { ...p0.clip.keys, "t.x": [{ f: 0, v: 0 }] } } : {}) } } : p0;
  const held: Held = { pad: p.id, f }, c = p.char && s.nodes[p.char] ? p.char : undefined;
  if (p.expr && c) { const v = faceVals(s, p); held.back = Object.fromEntries(Object.keys(v).map((q) => [q, num(s, c, q)])); return { scene: easeTo(s, c, f, v, p.ease), held }; }
  if (p.vals && c) { held.back = Object.fromEntries(Object.keys(p.vals).map((q) => [q, num(s, c, q)])); return { scene: putVals(s, c, f, p.vals, p.ease, p.what), held }; }
  if (p.clip && c) { const id = newMClipId(), L = mclipsOf(s), cut = L.map((q) => (p.mode === "stay" && !isIdle(q) && !q.tk && q.char === c && f >= q.at && f < mend(q) ? (f <= q.at ? null : { ...q, loop: ((Math.min(mend(q), f + p.ease) - q.at) * (q.speed ?? 1)) / Math.max(1e-6, q.len), tw: undefined }) : q)).filter((q): q is MClip => !!q);
    // (while held / on and off: it lies on top and fades back to the motion under it, which goes on)
    held.clip = id; const now: MClip = { ...p.clip, id, char: c, at: f, blendIn: p.ease, ex: 1, pd: 1, tw: undefined, ...(p.loop || p.mode !== "stay" ? { loop: 40 } : {}), ...(p.mode === "stay" ? (L.some((q) => q.char === c && (isIdle(q) || (q.tk && f >= q.at && f < mend(q)))) && !p.loop ? { fadeOut: Math.min(p.ease, 12) } : {}) : { fadeOut: 0 }) }; return { scene: settleClips(putMClips(s, [...cut, now]), c), held }; }
  if (p.show && s.nodes[p.show]) { const o = Number(getProp(s.nodes[p.show], "opacity") ?? 1); held.shown = o; return { scene: easeTo(s, p.show, f, { opacity: p.mode === "stay" ? 1 : p.mode === "switch" ? (o > 0.5 ? 0 : 1) : 1 }, 0), held }; }
  if (p.obj && s.nodes[p.obj]) { const id = p.obj, A = s.anim?.frames ?? 120;
    if (p.oa) { const r = playOn(s, id, p.oa, f, { loops: p.mode === "stay" && !p.loop ? 1 : Math.max(1, Math.ceil((Math.max(A, f + 240) - f) / Math.max(1, p.oa.len))), speed: p.speed, back }); held.on = r.back; held.end = r.end; held.ffd = r.ffd; return { scene: r.scene, held }; }
    const q = p.flip ? (p.flip === "x" ? "t.sx" : "t.sy") : "opacity", v = num(s, id, q); held.on = [{ id, p: q, b: v }]; held.end = Infinity;
    return { scene: p.flip ? stepTo(s, id, q, f, -v) : fadeTo(s, id, f, p.turn && back ? 1 : p.op ?? 0, p.ease), held }; }
  if (p.shot) { held.shot = camNow(s); return { scene: goShot(s, shotCam(p.shot), f, p.ease), held }; }
  if (p.sfx) { const a = audioOf(s); return { scene: { ...s, audio: { ...a, clips: [...a.clips, { id: newClipId(), name: p.n, kind: "sfx", sfx: p.sfx, track: "sfx", at: f, vol: p.k ?? 1, fadeIn: 0, fadeOut: 0, trim: 0 }] } }, held }; }
  return { scene: s, held };
}
/** the key is let go (hold), or pressed again (switch): what it changed goes back */
export function release(s: Scene, p: Pad, f0: number, h: Held): Scene {
  const f = Math.max(h.f + 1, f0), c = p.char;
  if (h.back && c && s.nodes[c]) return p.vals ? putVals(s, c, f, h.back, p.ease, p.what) : easeTo(s, c, f, h.back, p.ease);
  if (h.clip && c) { const q = mclipsOf(s).find((z) => z.id === h.clip); if (!q || mend(q) <= f) return s; const cut = { ...q, loop: ((f - q.at) * (q.speed ?? 1)) / Math.max(1e-6, q.len), fadeOut: Math.min(p.ease, Math.max(0, f - q.at - 1)) }; return settleClips(putMClips(s, mclipsOf(s).map((z) => (z.id === q.id ? cut : z))), c); }
  if (h.on && p.obj && s.nodes[p.obj]) return p.oa ? endOn(s, h.on, f, h.end ?? 0, p.ease, h.ffd) : p.flip ? stepTo(s, p.obj, h.on[0].p, f, h.on[0].b) : fadeTo(s, p.obj, f, h.on[0].b, p.ease);
  if (h.shown !== undefined && p.show && s.nodes[p.show] && p.mode === "hold") return easeTo(s, p.show, f, { opacity: 0 }, 0);
  if (h.shot) return goShot(s, shotCam(h.shot), f, p.ease); return s;
}
const line = (s: Scene, id: Id, p: string, f: number, add: Key[], upto: number, from: number): Scene => { const A = s.anim ?? { fps: 24, frames: 120, tracks: {} }, old = A.tracks[id]?.[p] ?? [], ks = old.filter((k) => k.f < f || k.f > upto); if (f > 0 && !ks.some((k) => k.f < f)) ks.push({ f: 0, v: from, i: "linear", o: "hold" }); else { const b = ks.filter((k) => k.f < f).pop(); if (b && f - b.f > 1) ks.push({ f: f - 1, v: Number(valueAt(old, f - 1)), i: "linear", o: "hold" }); } return { ...s, anim: { ...A, tracks: { ...A.tracks, [id]: { ...(A.tracks[id] ?? {}), [p]: [...ks, ...add].sort((a, b) => a.f - b.f) } } } }; };
/** a value that switches at f (mirrored) */
const stepTo = (s: Scene, id: Id, p: string, f: number, v: number): Scene => line(s, id, p, f, [{ f, v, i: "linear", o: "hold" }], f, num(s, id, p));
const fadeTo = (s: Scene, id: Id, f: number, v: number, n: number): Scene => { const now = num(s, id, "opacity"), e = Math.max(1, Math.round(n)); return line(s, id, "opacity", f, [{ f, v: now, i: "linear", o: "ease" }, { f: f + e, v, i: "ease", o: "hold" }], f + e, now); };
/** the pads marked 💤: they play under the whole take */
export const idleAll = (s: Scene, f: number, to: number): Scene => padsOf(s).filter((p) => p.idle && p.clip && p.char && s.nodes[p.char]).reduce((o, p) => idleFrom(o, p.char!, { ...p.clip!, speed: (p.clip!.speed ?? 1) * (p.speed ?? 1) }, f, to), s);
// a pose over a playing motion clip goes on top of the clip, the way a hand edit does (core/anim.ts autoKey); without a clip it eases in
function putVals(s: Scene, c: Id, f: number, vals: Record<string, number>, n: number, what?: Look): Scene {
  if (what === "face" || !mclipsOf(s, c).some((q) => f >= q.at && f < mend(q))) return easeTo(s, c, f, vals, n);
  let node = s.nodes[c]; for (const [p, v] of Object.entries(vals)) node = setProp(node, p, v); return autoKey(s, { ...s, nodes: { ...s.nodes, [c]: node } }, f);
}
/** a take's presses, on the scene the pilot leaves: op by op in their order. `was` = the ones acted on `s` already (their Held is on the op) */
export interface PadOp { p: Pad; f: number; down: boolean; back?: boolean; held?: Held }
export function replay(s: Scene, ops: PadOp[], was: PadOp[] = []): Scene {
  let o = s; const open = new Map<string, Held>(); for (const q of was) { if (q.down && q.held) open.set(q.p.id, q.held); else open.delete(q.p.id); }
  for (const q of ops) { const h = open.get(q.p.id); if (q.down) { const r = press(applyPose(o, q.f), q.p, q.f, q.back); o = r.scene; q.held = r.held; open.set(q.p.id, r.held); } else if (h) { o = release(applyPose(o, q.f), q.p, q.f, h); open.delete(q.p.id); } }
  return o;
}
export const padLen = (p: Pad): number => (p.clip ? mdur(p.clip) : p.ease);
/** the pads of a first try: faces everybody knows, on the keys 1 to 8 */
export function starter(s: Scene, char: Id): Scene { let out = s; for (const [n, icon, mode] of [["Smile", "🙂", "stay"], ["Laugh", "😆", "stay"], ["Sad", "😢", "stay"], ["Angry", "😠", "stay"], ["Surprise", "😮", "stay"], ["Scared", "😨", "stay"], ["Blink", "😑", "hold"], ["Neutral", "😐", "stay"]] as const) if (allFaces().includes(n)) out = addPad(out, { n, icon, mode, ease: n === "Blink" ? 2 : 4, char, expr: n, k: 1 }); return out; }
