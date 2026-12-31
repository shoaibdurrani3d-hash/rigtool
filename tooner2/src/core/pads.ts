// E8 Puppet Stage: pads (keys of the keyboard) that act on the scene at a frame - a face, "as it is now" (face / hands / pose), a motion clip,
// showing an object, a camera shot, a sound. Pressing one writes ordinary keys / clips at that frame, so a performance is edited like anything
// else. A pad stays (until another one changes the same thing), works while it is held, or switches on and off.
import { autoKey, getProp, readVal, setProp, valueAt, type Key } from "./anim";
import { audioOf, newClipId } from "./audio";
import { goShot } from "./camera";
import { ownList, ownVals } from "./faceExpr";
import { sliders, TEMPLATE_STYLES, templateVals } from "./faceKeys";
import { mclipsOf, mdur, mend, newMClipId, putMClips, type MClip } from "./motionClips";
import { settleClips } from "./motionClipOps";
import { rigKeyProps, rigOf } from "./rig";
import type { CamShot, Id, Scene } from "./types";

export type PadMode = "stay" | "hold" | "switch";
export interface Pad { id: string; key: string; n: string; icon: string; mode: PadMode; ease: number; char?: Id; k?: number;
  expr?: string; vals?: Record<string, number>; what?: Look; clip?: MClip; loop?: boolean; show?: Id; shot?: Omit<CamShot, "id" | "name">; sfx?: string }
export type Look = "face" | "hands" | "pose";
export const KEYROW = "1234567890QWERTYUIOPASDFGHJKLZXCVBNM";
export const padsOf = (s: Scene): Pad[] => (s.pads as Pad[] | undefined) ?? [];
export const putPads = (s: Scene, l: Pad[]): Scene => { if (l.length) return { ...s, pads: l }; const { pads: _o, ...rest } = s; void _o; return rest as Scene; };
export const freeKey = (s: Scene): string => { const used = new Set(padsOf(s).map((q) => q.key)); return [...KEYROW].find((q) => !used.has(q)) ?? ""; };
let seq = 0;
export function addPad(s: Scene, p: Omit<Pad, "id" | "key"> & { key?: string }): Scene { return putPads(s, [...padsOf(s), { ...p, id: "pad" + Date.now().toString(36) + (seq++).toString(36), key: p.key ?? freeKey(s) }]); }
export function setPad(s: Scene, id: string, p: Partial<Pad> | null): Scene { return putPads(s, padsOf(s).flatMap((q) => (q.id !== id ? (p?.key && q.key === p.key ? [{ ...q, key: "" }] : [q]) : p ? [{ ...q, ...p }] : []))); }      // (a key belongs to one pad)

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
export interface Held { pad: string; f: number; back?: Record<string, number>; clip?: string; shot?: Omit<CamShot, "id" | "name">; shown?: number }
export function press(s: Scene, p: Pad, f: number): { scene: Scene; held: Held } {
  const held: Held = { pad: p.id, f }, c = p.char && s.nodes[p.char] ? p.char : undefined;
  if (p.expr && c) { const v = faceVals(s, p); held.back = Object.fromEntries(Object.keys(v).map((q) => [q, num(s, c, q)])); return { scene: easeTo(s, c, f, v, p.ease), held }; }
  if (p.vals && c) { held.back = Object.fromEntries(Object.keys(p.vals).map((q) => [q, num(s, c, q)])); return { scene: putVals(s, c, f, p.vals, p.ease, p.what), held }; }
  if (p.clip && c) { const id = newMClipId(), L = mclipsOf(s), cut = L.map((q) => (p.mode === "stay" && q.char === c && f >= q.at && f < mend(q) ? (f <= q.at ? null : { ...q, loop: ((Math.min(mend(q), f + p.ease) - q.at) * (q.speed ?? 1)) / Math.max(1e-6, q.len), tw: undefined }) : q)).filter((q): q is MClip => !!q);
    // (while held / on and off: it lies on top and fades back to the motion under it, which goes on)
    held.clip = id; const now: MClip = { ...p.clip, id, char: c, at: f, blendIn: p.ease, ex: 1, tw: undefined, ...(p.loop || p.mode !== "stay" ? { loop: 40 } : {}), ...(p.mode === "stay" ? {} : { fadeOut: 0 }) }; return { scene: settleClips(putMClips(s, [...cut, now]), c), held }; }
  if (p.show && s.nodes[p.show]) { const o = Number(getProp(s.nodes[p.show], "opacity") ?? 1); held.shown = o; return { scene: easeTo(s, p.show, f, { opacity: p.mode === "stay" ? 1 : p.mode === "switch" ? (o > 0.5 ? 0 : 1) : 1 }, 0), held }; }
  if (p.shot) { const c0 = s.camera; held.shot = { x: c0.x, y: c0.y, zoom: c0.zoom, dolly: c0.dolly ?? 0 }; return { scene: goShot(s, p.shot, f, p.ease), held }; }
  if (p.sfx) { const a = audioOf(s); return { scene: { ...s, audio: { ...a, clips: [...a.clips, { id: newClipId(), name: p.n, kind: "sfx", sfx: p.sfx, track: "sfx", at: f, vol: p.k ?? 1, fadeIn: 0, fadeOut: 0, trim: 0 }] } }, held }; }
  return { scene: s, held };
}
/** the key is let go (hold), or pressed again (switch): what it changed goes back */
export function release(s: Scene, p: Pad, f0: number, h: Held): Scene {
  const f = Math.max(h.f + 1, f0), c = p.char;
  if (h.back && c && s.nodes[c]) return p.vals ? putVals(s, c, f, h.back, p.ease, p.what) : easeTo(s, c, f, h.back, p.ease);
  if (h.clip && c) { const q = mclipsOf(s).find((z) => z.id === h.clip); if (!q || mend(q) <= f) return s; const cut = { ...q, loop: ((f - q.at) * (q.speed ?? 1)) / Math.max(1e-6, q.len), fadeOut: Math.min(p.ease, Math.max(0, f - q.at - 1)) }; return settleClips(putMClips(s, mclipsOf(s).map((z) => (z.id === q.id ? cut : z))), c); }
  if (h.shown !== undefined && p.show && s.nodes[p.show] && p.mode === "hold") return easeTo(s, p.show, f, { opacity: 0 }, 0);
  if (h.shot) return goShot(s, h.shot, f, p.ease); return s;
}
// a pose over a playing motion clip goes on top of the clip, the way a hand edit does (core/anim.ts autoKey); without a clip it eases in
function putVals(s: Scene, c: Id, f: number, vals: Record<string, number>, n: number, what?: Look): Scene {
  if (what === "face" || !mclipsOf(s, c).some((q) => f >= q.at && f < mend(q))) return easeTo(s, c, f, vals, n);
  let node = s.nodes[c]; for (const [p, v] of Object.entries(vals)) node = setProp(node, p, v); return autoKey(s, { ...s, nodes: { ...s.nodes, [c]: node } }, f);
}
export const padLen = (p: Pad): number => (p.clip ? mdur(p.clip) : p.ease);
/** the pads of a first try: faces everybody knows, on the keys 1 to 8 */
export function starter(s: Scene, char: Id): Scene { let out = s; for (const [n, icon, mode] of [["Smile", "🙂", "stay"], ["Laugh", "😆", "stay"], ["Sad", "😢", "stay"], ["Angry", "😠", "stay"], ["Surprise", "😮", "stay"], ["Scared", "😨", "stay"], ["Blink", "😑", "hold"], ["Neutral", "😐", "stay"]] as const) if (allFaces().includes(n)) out = addPad(out, { n, icon, mode, ease: n === "Blink" ? 2 : 4, char, expr: n, k: 1 }); return out; }
