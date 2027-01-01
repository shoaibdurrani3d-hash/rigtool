// 🎭 Acting track (character plan C4: "a row of poses / gestures with timing; anticipation, overshoot, settle; head leads and limbs
// follow; holds get a moving-hold drift"). A beat = a pose held for some frames and a way of getting there. Beats are pose clips on the
// character's ONE Motion layer (core/libClips.ts libPoseClip), so everything of a motion clip still works on them: drag, mask, weight,
// break, Alt + drag another pose onto one. What a beat adds:
//  - act = how it gets there (MClip.act): its blend runs on an acting curve that may pass the pose (overshoot) or go back first (wind-up);
//    only bone turns go past, the place and the turn of the body never do;
//  - follow = the parts start one after the other (MClip.moff): body and head first, upper arms, forearms, hands last;
//  - drift = a moving hold: while it holds, chest, head and arms keep moving a tiny bit (keys inside the clip), so it never freezes.
import { rigOf } from "./rig";
import { libPoseClip, slotsOf, type LibClipOpt } from "./libClips";
import { byTime, mclipsOf, mend, putMClips, type MClip } from "./motionClips";
import type { MyPose, SRPose } from "./motionLib";
import type { Key } from "./anim";
import type { Id, Scene } from "./types";

import type { ActStyle } from "./actCurve";
export type { ActStyle } from "./actCurve";
export const ACT_STYLES: [ActStyle, string, string, number][] = [      // id, name, what it is, frames it takes by itself
  ["smooth", "Smooth", "Slow out of the old pose, slow into the new one. For calm acting", 10],
  ["snap", "Snap", "There in a few frames, then it sits. For a quick look, a point, a surprise", 4],
  ["windup", "Wind-up", "A little the other way first, then fast into the pose. For a throw, a jump, a big decision", 12],
  ["overshoot", "Overshoot", "Past the pose and back into it. For energy: a cheer, a salute, a stop", 10],
  ["bounce", "Bounce", "Past it, back under it, then it settles. Cartoon and rubber", 14],
  ["heavy", "Heavy", "Starts slowly, arrives with weight and sinks in a little. For a tired or a big character", 16],
];
export const ACT_FRAMES = Object.fromEntries(ACT_STYLES.map((q) => [q[0], q[3]])) as Record<ActStyle, number>;
export { actCurve } from "./actCurve";
export interface BeatOpt { style: ActStyle; move?: number; hold?: number; follow?: boolean; drift?: boolean; exaggerate?: number; mirror?: boolean }
export const BEAT_DEF: Required<Pick<BeatOpt, "hold" | "follow" | "drift">> = { hold: 18, follow: true, drift: true };
// the parts start one after the other (frames later), by their standard slot
const LAG: Record<string, number> = { hips: 0, chest: 0, neck: 1, head: 1, uaR: 1, uaL: 1, faR: 2, faL: 2, haR: 3, haL: 3, thR: 0, thL: 0, shR: 1, shL: 1, ftR: 1, ftL: 1, toeR: 2, toeL: 2 };
// the moving hold: how many degrees a part drifts on while it holds
const DRIFT: Record<string, number> = { chest: 0.9, neck: -0.6, head: -1.1, uaR: 1.4, uaL: -1.2, faR: 1.8, faL: -1.6, haR: 2.2, haL: -2 };
export const isBeat = (c: MClip) => c.src.kind === "lib2d" && !!c.src.pose && !!c.act;
export const beatsOf = (s: Scene, char: Id): MClip[] => byTime(mclipsOf(s, char).filter(isBeat));
/** where the next beat starts: after the last clip of the character's Motion layer that is not a layer on top, never before the playhead given */
export const nextBeatAt = (s: Scene, char: Id, from = 0): number => Math.max(from, ...mclipsOf(s, char).filter((c) => !c.mask && c.mode !== "add").map(mend), 0);
/** a beat as a pose clip: it starts at `at`, gets there in `move` frames and holds */
export function beatClip(s: Scene, char: Id, pose: SRPose | MyPose, o: BeatOpt, at: number): MClip | null {
  const r = rigOf(s.nodes[char]); if (!r) return null; const move = Math.max(1, Math.round(o.move ?? ACT_FRAMES[o.style])), hold = Math.max(1, Math.round(o.hold ?? BEAT_DEF.hold));
  const lo: LibClipOpt = { hold: move + hold, exaggerate: o.exaggerate, mirror: o.mirror, fade: move }, c = libPoseClip(s, char, pose, lo, at); if (!c) return null;
  return dress({ ...c, act: o.style, blendIn: move, curve: "linear" }, r, o.follow ?? BEAT_DEF.follow, o.drift ?? BEAT_DEF.drift);
}
// follow-through and the moving hold put on a beat (again, after its length or its settings changed)
function dress(c: MClip, r: NonNullable<ReturnType<typeof rigOf>>, follow: boolean, drift: boolean): MClip {
  const slot = slotsOf(r), move = c.blendIn ?? 0, len = c.len, keys: Record<string, Key[]> = {}, moff: Record<string, number> = {};
  if (follow) for (const b of r.bones) { const l = LAG[slot.get(b.id) ?? ""] ?? 0; if (l) moff[b.id] = Math.min(l, Math.max(0, Math.floor(move / 3))); }
  for (const [p, ks] of Object.entries(c.keys)) { const v0 = ks[0]; keys[p] = [{ ...v0, f: 0 }]; const m = /^rig\.r\.(.+)$/.exec(p), d = drift && m ? DRIFT[slot.get(m[1]) ?? ""] ?? 0 : 0;
    if (d && len - move >= 8 && typeof v0.v === "number") keys[p] = [{ f: 0, v: v0.v, i: "auto", o: "auto" }, { f: move, v: v0.v, i: "auto", o: "auto" }, { f: Math.round(move + (len - move) * 0.55), v: v0.v + d, i: "auto", o: "auto" }, { f: len, v: v0.v + d * 0.5, i: "auto", o: "auto" }]; }
  const out: MClip = { ...c, keys, follow: follow ? 1 : undefined, drift: drift ? 1 : undefined } as MClip; if (Object.keys(moff).length) out.moff = moff; else delete out.moff; return out;
}
/** a beat changed: its style, how long it takes (move), how long it holds, follow, drift. The beats after it move along, so the row stays a row */
export function setBeat(s: Scene, id: string, p: Partial<BeatOpt>): Scene {
  const all = mclipsOf(s), c = all.find((q) => q.id === id), r = c && rigOf(s.nodes[c.char]); if (!c || !r || !isBeat(c)) return s;
  const move0 = c.blendIn ?? 1, hold0 = Math.max(1, c.len - move0), move = Math.max(1, Math.round(p.move ?? (p.style && p.style !== c.act && move0 === ACT_FRAMES[c.act!] ? ACT_FRAMES[p.style] : move0))), hold = Math.max(1, Math.round(p.hold ?? hold0)), len = move + hold, d = len - c.len, end0 = mend(c);
  const n = dress({ ...c, act: p.style ?? c.act, blendIn: move, len, full: len, lo: { ...(c.lo ?? {}), hold: len } }, r, p.follow ?? !!(c as MClip & { follow?: 1 }).follow, p.drift ?? !!(c as MClip & { drift?: 1 }).drift);
  return putMClips(s, all.map((q) => (q.id === id ? n : d && q.char === c.char && q.at >= end0 && !q.mask && q.mode !== "add" ? { ...q, at: q.at + d } : q)));
}
/** a beat taken out: the beats after it close the gap */
export function removeBeat(s: Scene, id: string): Scene {
  const all = mclipsOf(s), c = all.find((q) => q.id === id); if (!c) return s; const d = mend(c) - c.at, e = mend(c);
  return putMClips(s, all.filter((q) => q.id !== id).map((q) => (q.char === c.char && q.at >= e && isBeat(q) ? { ...q, at: q.at - d } : q)));
}
